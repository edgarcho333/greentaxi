import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Pool } from 'pg';
import { createDatabase, postgresPoolOptions, postgresSql, type Database } from '../server/database.js';
import { migratePassengerAddresses, migratePhoneStorage, migratePickupMemory, readPassengerProfile, readPassengerProfiles, savePassengerProfile } from '../server/passenger-profiles.js';
import { INITIAL_DRIVER_ROSTER } from '../shared/driver-rotation.js';

// Upgrade assertions compare every pre-010 field explicitly; the new contact and
// service columns are verified separately by the version-nine upgrade fixture.
const pre010BookingColumns = 'id,name,phone,seats,direction,gori_address,pickup_stop_id,pickup_stop_name,didube_name,didube_address,requested_date,requested_time,assigned_date,assigned_time,status,deleted_at,source,created_at,updated_at';
const pre019CallColumns = 'id,device_id,event_id,request_hash,phone,occurred_at,duration_seconds,created_at,deleted_at,booking_id,phase,answered_hash,legacy_hash';
const preservedMigrationColumns = (table: string) => table === 'bookings' ? pre010BookingColumns : table === 'drivers' ? 'id,name,capacity,sort_order' : table === 'call_inquiries' ? pre019CallColumns : '*';

test('PostgreSQL translation preserves literals/comments and returns only numeric table IDs', () => {
  assert.equal(postgresSql(`SELECT '?' AS literal, "?identifier", ? AS orderCount, ? as latestDate -- ?\n/* ? */`),
    `SELECT '?' AS literal, "?identifier", $1 AS "orderCount", $2 AS "latestDate" -- ?\n/* ? */`);
  assert.equal(postgresSql('SELECT $$?$$, $body$?$body$, ? /* outer /* ? */ ? */'), 'SELECT $$?$$, $body$?$body$, $1 /* outer /* ? */ ? */');
  assert.equal(postgresSql("INSERT OR IGNORE INTO users(login,name,password_hash,created_at) VALUES (?,?,?,?); -- note"),
    "INSERT INTO users(login,name,password_hash,created_at) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id; -- note");
  assert.equal(postgresSql("INSERT INTO settings(key,value) VALUES (?,?)"), 'INSERT INTO settings(key,value) VALUES ($1,$2)');
  assert.equal(postgresSql('INSERT INTO stops(name,address) VALUES (?,?) RETURNING id'), 'INSERT INTO stops(name,address) VALUES ($1,$2) RETURNING id');
});

test('PostgreSQL connection options keep certificate verification for sslmode=require', () => {
  const options = postgresPoolOptions('postgresql://test:placeholder@example.com/taxi?sslmode=require&options=-csearch_path%3Dtaxi');
  assert.equal(typeof options.ssl, 'object');
  assert.equal((options.ssl as { rejectUnauthorized: boolean }).rejectUnauthorized, true);
  assert.equal(new URL(options.connectionString!).searchParams.has('sslmode'), false);
  assert.equal(new URL(options.connectionString!).searchParams.get('options'), '-csearch_path=taxi');
  assert.throws(() => postgresPoolOptions('postgresql://test@example.com/taxi?sslmode=disable'), /verified TLS/);
  assert.throws(() => postgresPoolOptions('postgresql://test@example.com/taxi?sslmode=no-verify'), /verified TLS/);
  assert.equal(postgresPoolOptions('postgresql://test@127.0.0.1/taxi?sslmode=disable').ssl, false);
});

test('production refuses an absent DATABASE_URL', async () => {
  await assert.rejects(createDatabase({ production: true, databaseUrl: '', dbPath: ':memory:' }), /DATABASE_URL is required/);
});

async function verifySchemaAndTransactions(first: Database, second: Database = first) {
  assert.equal((await first.prepare('SELECT COUNT(*) AS count FROM schema_versions').get())?.count, 25);
  assert.equal((await first.prepare('SELECT COUNT(*) AS count FROM stops').get())?.count, 3);
  assert.equal((await first.prepare('SELECT COUNT(*) AS count FROM base_schedule').get())?.count, 2);
  const user = await first.prepare('INSERT INTO users(login,name,password_hash,created_at) VALUES (?,?,?,?)').run('adapter', 'Operator', 'test-hash', new Date().toISOString());
  assert.equal(typeof user.lastInsertRowid, 'number');
  assert.equal(user.changes, 1);
  assert.equal((await first.prepare('SELECT id FROM users WHERE id=?').get(user.lastInsertRowid))?.id, user.lastInsertRowid);
  await first.prepare('INSERT INTO settings(key,value) VALUES (?,?)').run('adapter-counter', '0');
  let entered!: () => void;
  let release!: () => void;
  const started = new Promise<void>(resolve => { entered = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  const increments = [first.transaction(async () => {
    const row = await first.prepare('SELECT value FROM settings WHERE key=?').get('adapter-counter');
    entered();
    await gate;
    await first.prepare('UPDATE settings SET value=? WHERE key=?').run(String(Number(row!.value) + 1), 'adapter-counter');
  })];
  await started;
  increments.push(second.transaction(async () => {
    const row = await second.prepare('SELECT value FROM settings WHERE key=?').get('adapter-counter');
    await second.prepare('UPDATE settings SET value=? WHERE key=?').run(String(Number(row!.value) + 1), 'adapter-counter');
  }));
  release();
  await Promise.all(increments);
  assert.equal((await first.prepare('SELECT value FROM settings WHERE key=?').get('adapter-counter'))?.value, '2');
  await assert.rejects(first.transaction(async () => {
    await first.prepare('UPDATE settings SET value=? WHERE key=?').run('invalid', 'adapter-counter');
    throw new Error('rollback marker');
  }), /rollback marker/);
  assert.equal((await first.prepare('SELECT value FROM settings WHERE key=?').get('adapter-counter'))?.value, '2');
  await first.transaction(async () => {
    await assert.rejects(first.transaction(async () => {
      await first.prepare('UPDATE settings SET value=? WHERE key=?').run('invalid-nested', 'adapter-counter');
      throw new Error('nested rollback marker');
    }), /nested rollback marker/);
    assert.equal((await first.prepare('SELECT value FROM settings WHERE key=?').get('adapter-counter'))?.value, '2');
  });
  const aliases = await first.prepare('SELECT COUNT(*) AS orderCount, MAX(created_at) AS latestDate FROM users').get();
  assert.equal(aliases?.orderCount, 1);
  assert.equal(typeof aliases?.latestDate, 'string');
  await first.prepare('INSERT INTO passenger_profiles(phone,name,gori_address,updated_at) VALUES (?,?,?,?)').run('+995555123456', 'Passenger', 'გორი', new Date().toISOString());
  assert.equal((await first.prepare('SELECT name FROM passenger_profiles WHERE phone=?').get('+995555123456'))?.name, 'Passenger');
  await assert.rejects(first.prepare('INSERT INTO passenger_profiles(phone,name,gori_address,pickup_stop_id,updated_at) VALUES (?,?,?,?,?)').run('+995555999999', 'Passenger', 'გორი', 999_999, new Date().toISOString()));
  const device = await first.prepare('INSERT INTO call_devices(name,token_hash,created_at) VALUES (?,?,?)').run('Phase test', 'phase-device-test', new Date().toISOString());
  const inquiry = await first.prepare('INSERT INTO call_inquiries(device_id,event_id,request_hash,phone,occurred_at,duration_seconds,created_at) VALUES (?,?,?,?,?,?,?)')
    .run(device.lastInsertRowid, 'phase-event', 'original-hash', '568694879', new Date().toISOString(), 12, new Date().toISOString());
  assert.deepEqual({ ...(await first.prepare('SELECT phase,answered_hash,legacy_hash FROM call_inquiries WHERE id=?').get(inquiry.lastInsertRowid)) }, { phase: 'completed', answered_hash: null, legacy_hash: 1 });
  await first.prepare('UPDATE call_inquiries SET phase=? WHERE id=?').run('answered', inquiry.lastInsertRowid);
  await assert.rejects(first.prepare('UPDATE call_inquiries SET phase=? WHERE id=?').run('invalid', inquiry.lastInsertRowid));
  assert.equal((await first.prepare('SELECT phase FROM call_inquiries WHERE id=?').get(inquiry.lastInsertRowid))?.phase, 'answered');
  await first.prepare('UPDATE call_inquiries SET legacy_hash=? WHERE id=?').run(0, inquiry.lastInsertRowid);
  await assert.rejects(first.prepare('UPDATE call_inquiries SET legacy_hash=? WHERE id=?').run(2, inquiry.lastInsertRowid));
  await assert.rejects(first.prepare('UPDATE call_inquiries SET legacy_hash=NULL WHERE id=?').run(inquiry.lastInsertRowid));
  assert.equal((await first.prepare('SELECT legacy_hash FROM call_inquiries WHERE id=?').get(inquiry.lastInsertRowid))?.legacy_hash, 0);
  const staffBooking = await insertHistoryBooking(first, '568694880', 'Eight-seat staff booking', new Date().toISOString(), 'confirmed', null, 8);
  await assert.rejects(first.prepare('UPDATE bookings SET seats=? WHERE id=?').run(9, staffBooking.lastInsertRowid));
  assert.equal((await first.prepare('SELECT seats FROM bookings WHERE id=?').get(staffBooking.lastInsertRowid))?.seats, 8);
}

test('SQLite migrations and asynchronous transactions preserve isolation and rollback', async () => {
  const database = await createDatabase({ dbPath: ':memory:', databaseUrl: '', production: false });
  try { await verifySchemaAndTransactions(database); }
  finally { await database.close(); }
});

test('SQLite migration preserves existing data and runs once', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'greentaxi-database-'));
  const dbPath = join(directory, 'existing.sqlite');
  try {
    const { DatabaseSync } = await import('node:sqlite');
    const oldDatabase = new DatabaseSync(dbPath);
    oldDatabase.exec('CREATE TABLE stops (id INTEGER PRIMARY KEY, name TEXT NOT NULL, address TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1); CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    oldDatabase.prepare('INSERT INTO stops(name,address) VALUES (?,?)').run('Existing stop', 'Existing address');
    oldDatabase.prepare('INSERT INTO settings(key,value) VALUES (?,?)').run('didubeName', 'Existing Didube');
    oldDatabase.close();
    for (let attempt = 0; attempt < 2; attempt++) {
      const database = await createDatabase({ dbPath, databaseUrl: '', production: false });
      try {
        assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM schema_versions').get())?.count, 25);
        assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM stops').get())?.count, 1);
        assert.equal((await database.prepare('SELECT value FROM settings WHERE key=?').get('didubeName'))?.value, 'Existing Didube');
      } finally { await database.close(); }
    }
  } finally { await rm(directory, { recursive: true, force: true }); }
});

for (const dialect of ['sqlite', 'postgres'] as const) {
  test(`${dialect} pickup-memory migration upgrades persisted version five without changing history or prior checksums`,
    { skip: dialect === 'postgres' && !process.env.TEST_DATABASE_URL }, async () => {
      const directory = await mkdtemp(join(tmpdir(), 'greentaxi-pickup-memory-'));
      const dbPath = join(directory, 'pre-006.sqlite');
      const schema = `pickup_upgrade_${randomUUID().replaceAll('-', '')}`;
      let administration: Pool | undefined;
      let stored: Pool | undefined;
      let sqlite: import('node:sqlite').DatabaseSync | undefined;
      let databaseUrl: string | undefined;
      const databases: Database[] = [];
      try {
        if (dialect === 'postgres') {
          administration = new Pool(postgresPoolOptions(process.env.TEST_DATABASE_URL!));
          await administration.query(`CREATE SCHEMA ${schema}`);
          const connection = new URL(process.env.TEST_DATABASE_URL!);
          connection.searchParams.set('options', `-csearch_path=${schema}`);
          databaseUrl = connection.toString();
          stored = new Pool(postgresPoolOptions(databaseUrl));
        } else {
          const { DatabaseSync } = await import('node:sqlite');
          sqlite = new DatabaseSync(dbPath);
          sqlite.exec('PRAGMA foreign_keys=ON');
        }
        const exec = async (sql: string) => { if (stored) await stored.query(sql); else sqlite!.exec(sql); };
        const run = async (sql: string, ...values: (string | number | null)[]) => {
          if (stored) await stored.query(postgresSql(sql), values); else sqlite!.prepare(sql).run(...values);
        };
        const all = async (sql: string) => {
          if (!stored) return sqlite!.prepare(sql).all().map(row => ({ ...row }));
          const result = await stored.query(sql);
          const integerFields = result.fields.filter(field => [20, 21, 23].includes(field.dataTypeID));
          return result.rows.map(row => {
            for (const field of integerFields) if (typeof row[field.name] === 'string') row[field.name] = Number(row[field.name]);
            return row;
          });
        };
        await exec('CREATE TABLE schema_versions (version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL)');
        for (const [index, migration] of ['001_initial', '002_rate_limits', '003_call_phase', '004_legacy_call_hash', '005_staff_seats'].entries()) {
          const name = `${migration}.${dialect}.sql`;
          const sql = await readFile(new URL(`../server/migrations/${name}`, import.meta.url), 'utf8');
          await exec(sql);
          await run('INSERT INTO schema_versions(version,name,checksum,applied_at) VALUES (?,?,?,?)',
            index + 1, name, createHash('sha256').update(sql).digest('hex'), '2030-01-01T00:00:00.000Z');
        }
        await run('UPDATE stops SET name=?,address=?,active=? WHERE id=?', 'Stored Tbilisi stop', 'Stored stop address', 1, 1);
        await run('INSERT INTO passenger_profiles(phone,name,gori_address,pickup_stop_id,pickup_stop_name,updated_at) VALUES (?,?,?,?,?,?)',
          '568694879', 'Stored contact', 'More recent Gori dropoff', 1, 'Stored Tbilisi stop', '2030-01-04T00:00:00.000Z');
        const bookingSql = `INSERT INTO bookings(id,name,phone,seats,direction,gori_address,pickup_stop_id,pickup_stop_name,didube_name,didube_address,
          requested_date,requested_time,assigned_date,assigned_time,status,deleted_at,source,created_at,updated_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;
        await run(bookingSql, 1, 'Stored contact', '568694879', 8, 'gori-tbilisi', 'Trusted Gori pickup', null, null,
          'Stored Didube', 'Stored destination', '2030-01-01', '08:30', '2030-01-01', '08:30', 'confirmed',
          '2030-01-02T00:00:00.000Z', 'employee', '2030-01-01T00:00:00.000Z', '2030-01-02T00:00:00.000Z');
        await run(bookingSql, 2, 'Stored contact', '568694879', 3, 'tbilisi-gori', 'More recent Gori dropoff', 1, 'Stored Tbilisi stop',
          'Stored Didube', 'Stored destination', '2030-01-02', '09:30', '2030-01-02', '09:30', 'confirmed', null,
          'android', '2030-01-02T00:00:00.000Z', '2030-01-03T00:00:00.000Z');
        await run('INSERT INTO call_devices(id,name,token_hash,created_at) VALUES (?,?,?,?)', 1, 'Synthetic persisted device', 'preserved-device-hash', '2030-01-01T00:00:00.000Z');
        await run(`INSERT INTO call_inquiries(id,device_id,event_id,request_hash,phone,occurred_at,duration_seconds,created_at,booking_id,phase,answered_hash,legacy_hash)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, 1, 1, 'stored-call', 'preserved-completed-hash', '568694879', '2030-01-01T00:00:00.000Z', 12,
          '2030-01-01T00:00:00.000Z', 2, 'completed', 'preserved-answered-hash', 0);
        await run('INSERT INTO audit_log(id,booking_id,action,details,created_at) VALUES (?,?,?,?,?)', 1, 2, 'preserved-audit', '{"preserve":true}', '2030-01-03T00:00:00.000Z');
        const versions = await all('SELECT * FROM schema_versions ORDER BY version');
        const unchangedTables = ['bookings', 'call_inquiries', 'call_devices', 'audit_log'];
        const snapshots = new Map<string, string>();
        for (const table of unchangedTables) snapshots.set(table, JSON.stringify(await all(`SELECT ${preservedMigrationColumns(table)} FROM ${table} ORDER BY id`)));
        const legacySql = 'SELECT phone,name,gori_address,pickup_stop_id,pickup_stop_name,updated_at FROM passenger_profiles ORDER BY phone';
        const legacy = JSON.stringify(await all(legacySql));
        sqlite?.close(); sqlite = undefined;
        for (let attempt = 0; attempt < 2; attempt++) {
          const database = await createDatabase({ dbPath, databaseUrl: databaseUrl ?? '', production: false });
          databases.push(database);
          assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM schema_versions').get())?.count, 25);
          assert.deepEqual((await database.prepare('SELECT * FROM schema_versions WHERE version<6 ORDER BY version').all()).map(row => ({ ...row })), versions);
          if (attempt === 0) assert.equal((await readPassengerProfile(database, '568694879'))?.goriPickupAddress, '');
          await migratePickupMemory(database);
          assert.equal((await readPassengerProfile(database, '568694879'))?.goriPickupAddress, 'Trusted Gori pickup');
          assert.equal((await readPassengerProfile(database, '568694879'))?.pickupStopId, 1);
          assert.equal(JSON.stringify(await database.prepare(legacySql).all()), legacy);
          for (const table of unchangedTables) assert.equal(JSON.stringify(await database.prepare(`SELECT ${preservedMigrationColumns(table)} FROM ${table} ORDER BY id`).all()), snapshots.get(table));
          await database.close(); databases.pop();
        }
      } finally {
        await Promise.all(databases.map(database => database.close()));
        sqlite?.close();
        await stored?.end();
        if (administration) { await administration.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await administration.end(); }
        await rm(directory, { recursive: true, force: true });
      }
    });
}

test('PostgreSQL concurrent migration and cross-instance transactions preserve isolation', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const baseUrl = process.env.TEST_DATABASE_URL!;
  const schema = `adapter_test_${randomUUID().replaceAll('-', '')}`;
  const admin = new Pool(postgresPoolOptions(baseUrl));
  const databaseUrl = new URL(baseUrl);
  databaseUrl.searchParams.set('options', `-csearch_path=${schema}`);
  const databases: Database[] = [];
  try {
    await admin.query(`CREATE SCHEMA ${schema}`);
    databases.push(...await Promise.all([
      createDatabase({ databaseUrl: databaseUrl.toString(), production: true }),
      createDatabase({ databaseUrl: databaseUrl.toString(), production: true }),
    ]));
    await verifySchemaAndTransactions(databases[0], databases[1]);
  } finally {
    await Promise.all(databases.map(database => database.close()));
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
  }
});

for (const dialect of ['sqlite', 'postgres'] as const) {
  test(`${dialect} saved-address migration upgrades persisted version six once and keeps prior checksums and trusted history intact`,
    { skip: dialect === 'postgres' && !process.env.TEST_DATABASE_URL }, async () => {
      const directory = await mkdtemp(join(tmpdir(), 'greentaxi-address-upgrade-'));
      const dbPath = join(directory, 'pre-007.sqlite');
      const schema = `addresses_upgrade_${randomUUID().replaceAll('-', '')}`;
      let administration: Pool | undefined;
      let stored: Pool | undefined;
      let sqlite: import('node:sqlite').DatabaseSync | undefined;
      let databaseUrl: string | undefined;
      let database: Database | undefined;
      try {
        if (dialect === 'postgres') {
          administration = new Pool(postgresPoolOptions(process.env.TEST_DATABASE_URL!));
          await administration.query(`CREATE SCHEMA ${schema}`);
          const connection = new URL(process.env.TEST_DATABASE_URL!);
          connection.searchParams.set('options', `-csearch_path=${schema}`);
          databaseUrl = connection.toString();
          stored = new Pool(postgresPoolOptions(databaseUrl));
        } else {
          const { DatabaseSync } = await import('node:sqlite');
          sqlite = new DatabaseSync(dbPath);
          sqlite.exec('PRAGMA foreign_keys=ON');
        }
        const exec = async (sql: string) => { if (stored) await stored.query(sql); else sqlite!.exec(sql); };
        const run = async (sql: string, ...values: (string | number | null)[]) => {
          if (stored) await stored.query(postgresSql(sql), values); else sqlite!.prepare(sql).run(...values);
        };
        const rows = async (sql: string) => {
          if (!stored) return sqlite!.prepare(sql).all().map(row => ({ ...row }));
          const result = await stored.query(sql);
          const integers = result.fields.filter(field => [20, 21, 23].includes(field.dataTypeID));
          return result.rows.map(row => {
            for (const field of integers) if (typeof row[field.name] === 'string') row[field.name] = Number(row[field.name]);
            return row;
          });
        };
        await exec('CREATE TABLE schema_versions (version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL)');
        for (const [index, migration] of ['001_initial', '002_rate_limits', '003_call_phase', '004_legacy_call_hash', '005_staff_seats', '006_gori_pickup_memory'].entries()) {
          const name = `${migration}.${dialect}.sql`;
          const sql = await readFile(new URL(`../server/migrations/${name}`, import.meta.url), 'utf8');
          await exec(sql);
          await run('INSERT INTO schema_versions(version,name,checksum,applied_at) VALUES (?,?,?,?)', index + 1, name, createHash('sha256').update(sql).digest('hex'), '2026-10-09T00:00:00.000Z');
        }
        await run('INSERT INTO passenger_profiles(phone,name,gori_address,gori_pickup_address,gori_pickup_updated_at,pickup_stop_id,pickup_stop_name,updated_at) VALUES (?,?,?,?,?,?,?,?)',
          '+995568694879', 'Legacy private name', 'Gori arrival', 'Gori house', '2026-10-09T10:00:00.000Z', 1, 'Stored fixed stop', '2026-10-09T11:00:00.000Z');
        const snapshots = new Map<string, string>();
        for (const table of ['schema_versions', 'passenger_profiles', 'bookings', 'call_inquiries', 'audit_log']) snapshots.set(table, JSON.stringify(await rows(`SELECT ${preservedMigrationColumns(table)} FROM ${table} ORDER BY 1`)));
        sqlite?.close(); sqlite = undefined;
        let addresses: string | undefined;
        for (let attempt = 0; attempt < 2; attempt++) {
          database = await createDatabase({ dbPath, databaseUrl: databaseUrl ?? '', production: false });
          if (!attempt) assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM passenger_addresses').get())?.count, 0);
          await migratePassengerAddresses(database);
          assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM schema_versions').get())?.count, 25);
          const current = JSON.stringify(await database.prepare('SELECT * FROM passenger_addresses ORDER BY phone,city,address_key').all());
          if (!attempt) addresses = current; else assert.equal(current, addresses);
          const profile = await readPassengerProfile(database, '568694879');
          assert.equal(profile?.addresses?.length, 3);
          assert.equal(profile?.goriPickupAddress, 'Gori house');
          for (const [table, snapshot] of snapshots) {
            const sql = `SELECT ${preservedMigrationColumns(table)} FROM ${table}${table === 'schema_versions' ? ' WHERE version<7' : ''} ORDER BY 1`;
            assert.equal(JSON.stringify(await database.prepare(sql).all()), snapshot);
          }
          await database.close(); database = undefined;
        }
      } finally {
        await database?.close(); sqlite?.close(); await stored?.end();
        if (administration) { await administration.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await administration.end(); }
        await rm(directory, { recursive: true, force: true });
      }
    });
}

for (const dialect of ['sqlite', 'postgres'] as const) {
  test(`${dialect} driver migration upgrades version seven without changing passengers, orders or schedules and preserves daily overrides on reopen`,
    { skip: dialect === 'postgres' && !process.env.TEST_DATABASE_URL }, async () => {
      const directory = await mkdtemp(join(tmpdir(), 'greentaxi-driver-upgrade-'));
      const dbPath = join(directory, 'pre-008.sqlite');
      const schema = `drivers_upgrade_${randomUUID().replaceAll('-', '')}`;
      let administration: Pool | undefined;
      let stored: Pool | undefined;
      let sqlite: import('node:sqlite').DatabaseSync | undefined;
      let databaseUrl: string | undefined;
      let database: Database | undefined;
      try {
        if (dialect === 'postgres') {
          administration = new Pool(postgresPoolOptions(process.env.TEST_DATABASE_URL!));
          await administration.query(`CREATE SCHEMA ${schema}`);
          const connection = new URL(process.env.TEST_DATABASE_URL!);
          connection.searchParams.set('options', `-csearch_path=${schema}`);
          databaseUrl = connection.toString();
          stored = new Pool(postgresPoolOptions(databaseUrl));
        } else {
          const { DatabaseSync } = await import('node:sqlite');
          sqlite = new DatabaseSync(dbPath);
          sqlite.exec('PRAGMA foreign_keys=ON');
        }
        const exec = async (sql: string) => { if (stored) await stored.query(sql); else sqlite!.exec(sql); };
        const run = async (sql: string, ...values: (string | number | null)[]) => {
          if (stored) await stored.query(postgresSql(sql), values); else sqlite!.prepare(sql).run(...values);
        };
        const rows = async (sql: string) => {
          if (!stored) return sqlite!.prepare(sql).all().map(row => ({ ...row }));
          const result = await stored.query(sql);
          const integers = result.fields.filter(field => [20, 21, 23].includes(field.dataTypeID));
          return result.rows.map(row => {
            for (const field of integers) if (typeof row[field.name] === 'string') row[field.name] = Number(row[field.name]);
            return row;
          });
        };
        await exec('CREATE TABLE schema_versions (version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL)');
        const previousMigrations = ['001_initial', '002_rate_limits', '003_call_phase', '004_legacy_call_hash', '005_staff_seats', '006_gori_pickup_memory', '007_passenger_addresses'];
        for (const [index, migration] of previousMigrations.entries()) {
          const name = `${migration}.${dialect}.sql`;
          const sql = await readFile(new URL(`../server/migrations/${name}`, import.meta.url), 'utf8');
          await exec(sql);
          await run('INSERT INTO schema_versions(version,name,checksum,applied_at) VALUES (?,?,?,?)',
            index + 1, name, createHash('sha256').update(sql).digest('hex'), '2026-10-09T00:00:00.000Z');
        }
        await run('INSERT INTO users(id,login,name,password_hash,created_at) VALUES (?,?,?,?,?)',
          1, 'preserved-operator', 'Stored operator', 'synthetic-private-hash', '2026-10-09T00:00:00.000Z');
        await run('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES (?,?,?)', 'synthetic-session-hash', 1, 1893456000000);
        await run('UPDATE stops SET name=?,address=?,active=? WHERE id=?', 'Stored configured stop', 'Stored stop address', 1, 1);
        await run('UPDATE settings SET value=? WHERE key=?', 'Stored Didube destination', 'didubeName');
        await run('UPDATE base_schedule SET times=? WHERE direction=?', '["06:00","08:30","09:30"]', 'gori-tbilisi');
        await run('INSERT INTO date_schedule(direction,date,times) VALUES (?,?,?)', 'gori-tbilisi', '2026-10-12', '["07:00","08:30"]');
        await run(`INSERT INTO bookings(id,name,phone,seats,direction,gori_address,pickup_stop_id,pickup_stop_name,didube_name,didube_address,
          requested_date,requested_time,assigned_date,assigned_time,status,deleted_at,source,created_at,updated_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        1, '', '568694879', 8, 'gori-tbilisi', 'Preserved Gori house', null, null, 'Stored Didube', 'Stored destination',
        '2026-10-07', '07:30', '2026-10-07', '07:30', 'confirmed', null, 'employee', '2026-10-07T00:00:00.000Z', '2026-10-07T00:00:00.000Z');
        await run(`INSERT INTO passenger_profiles(phone,name,gori_address,gori_pickup_address,gori_pickup_updated_at,pickup_stop_id,pickup_stop_name,updated_at)
          VALUES (?,?,?,?,?,?,?,?)`, '568694879', '', 'Preserved Gori arrival', 'Preserved Gori house', '2026-10-07T00:00:00.000Z', 1, 'Stored configured stop', '2026-10-08T00:00:00.000Z');
        await run(`INSERT INTO passenger_addresses(phone,city,address_key,address,pickup_stop_id,pickup_stop_name,updated_at)
          VALUES (?,?,?,?,?,?,?)`, '568694879', 'gori', 'preserved gori house', 'Preserved Gori house', null, null, '2026-10-07T00:00:00.000Z');
        await run('INSERT INTO call_devices(id,name,token_hash,created_at) VALUES (?,?,?,?)',
          1, 'Stored Android device', 'synthetic-device-hash', '2026-10-07T00:00:00.000Z');
        await run(`INSERT INTO call_inquiries(id,device_id,event_id,request_hash,phone,occurred_at,duration_seconds,created_at,booking_id,phase,answered_hash,legacy_hash)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, 1, 1, 'stored-event', 'synthetic-request-hash', '568694879', '2026-10-07T00:00:00.000Z', 12,
        '2026-10-07T00:00:00.000Z', 1, 'completed', 'synthetic-answered-hash', 0);
        await run('INSERT INTO audit_log(id,user_id,booking_id,action,details,created_at) VALUES (?,?,?,?,?,?)',
          1, 1, 1, 'stored-order', '{"preserve":true}', '2026-10-07T00:00:00.000Z');
        await run('INSERT INTO idempotency(scope,key,request_hash,status,response,created_at) VALUES (?,?,?,?,?,?)',
          'employee-booking', 'stored-key', 'synthetic-request-hash', 201, '{"id":1}', 1791324000000);
        await run('INSERT INTO rate_limits(scope_key,count,reset_at) VALUES (?,?,?)', 'stored-rate-limit', 2, 1893456000000);
        const snapshots = new Map<string, string>();
        const oldTables = ['schema_versions', 'users', 'sessions', 'stops', 'settings', 'base_schedule', 'date_schedule', 'bookings',
          'passenger_profiles', 'passenger_addresses', 'call_devices', 'call_inquiries', 'audit_log', 'idempotency', 'rate_limits'];
        for (const table of oldTables) snapshots.set(table, JSON.stringify(await rows(`SELECT ${preservedMigrationColumns(table)} FROM ${table} ORDER BY 1,2`)));
        sqlite?.close(); sqlite = undefined;
        let driversSnapshot: string | undefined;
        let overridesSnapshot: string | undefined;
        for (let attempt = 0; attempt < 2; attempt++) {
          database = await createDatabase({ dbPath, databaseUrl: databaseUrl ?? '', production: false });
          assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM schema_versions').get())?.count, 25);
          for (const [table, snapshot] of snapshots) {
            const query = `SELECT ${preservedMigrationColumns(table)} FROM ${table}${table === 'schema_versions' ? ' WHERE version<8' : ''} ORDER BY 1,2`;
            assert.equal(JSON.stringify(await database.prepare(query).all()), snapshot, `${table} changed during driver migration`);
          }
          const drivers = (await database.prepare('SELECT id,name,capacity,sort_order FROM drivers ORDER BY sort_order').all()).map(row => ({ ...row }));
          if (!attempt) {
            assert.deepEqual(drivers, INITIAL_DRIVER_ROSTER.map(driver => ({ id: driver.id, name: driver.name, capacity: driver.capacity, sort_order: driver.order })));
            assert.equal(drivers.length, 43);
            assert.equal(drivers.reduce((sum, driver) => sum + driver.capacity, 0), 293);
            assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM driver_day_overrides').get())?.count, 0);
            for (const capacity of [0, 9, null]) await assert.rejects(database.prepare('UPDATE drivers SET capacity=? WHERE id=?').run(capacity, 1));
            await assert.rejects(database.prepare('UPDATE drivers SET sort_order=? WHERE id=?').run(1, 2));
            await assert.rejects(database.prepare('UPDATE drivers SET sort_order=? WHERE id=?').run(0, 2));
            const insertOverride = (driverId: number, declined: number | null, mode: string | null, time: string | null) => database!.prepare(
              'INSERT INTO driver_day_overrides(driver_id,date,declined,assignment_mode,manual_time,updated_at) VALUES (?,?,?,?,?,?)',
            ).run(driverId, '2026-10-10', declined, mode, time, '2026-10-09T12:00:00.000Z');
            await assert.rejects(insertOverride(999_999, 0, 'auto', null));
            await assert.rejects(insertOverride(1, 2, 'auto', null));
            await assert.rejects(insertOverride(1, null, 'auto', null));
            await assert.rejects(insertOverride(1, 0, 'invalid', null));
            await assert.rejects(insertOverride(1, 0, null, null));
            await assert.rejects(insertOverride(1, 0, 'auto', '08:30'));
            for (const time of ['24:00', '08:60', '8:30']) await assert.rejects(insertOverride(1, 0, 'manual', time));
            await assert.rejects(database.prepare('INSERT INTO driver_day_overrides(driver_id,date,updated_at) VALUES (?,?,?)')
              .run(1, '2026-10-1', '2026-10-09T12:00:00.000Z'));
            await insertOverride(1, 1, 'auto', null);
            await assert.rejects(insertOverride(1, 0, 'auto', null));
            await insertOverride(2, 0, 'manual', '08:30');
            await insertOverride(3, 0, 'manual', null);
            await database.prepare('INSERT INTO driver_day_overrides(driver_id,date,updated_at) VALUES (?,?,?)')
              .run(4, '2026-10-10', '2026-10-09T12:00:00.000Z');
            assert.deepEqual({ ...(await database.prepare('SELECT declined,assignment_mode,manual_time FROM driver_day_overrides WHERE driver_id=? AND date=?').get(4, '2026-10-10')) },
              { declined: 0, assignment_mode: 'auto', manual_time: null });
            await database.prepare('UPDATE drivers SET name=?,capacity=? WHERE id=?').run('Stored renamed driver', 8, 1);
            driversSnapshot = JSON.stringify(await database.prepare('SELECT * FROM drivers ORDER BY id').all());
            overridesSnapshot = JSON.stringify(await database.prepare('SELECT * FROM driver_day_overrides ORDER BY driver_id,date').all());
          } else {
            assert.equal(JSON.stringify(await database.prepare('SELECT * FROM drivers ORDER BY id').all()), driversSnapshot, 'Driver seed overwrote persisted edits');
            assert.equal(JSON.stringify(await database.prepare('SELECT * FROM driver_day_overrides ORDER BY driver_id,date').all()), overridesSnapshot, 'Daily driver overrides changed on reopen');
            assert.equal(drivers.length, 43, 'Reopening duplicated the seeded queue');
          }
          await database.close(); database = undefined;
        }
      } finally {
        await database?.close(); sqlite?.close(); await stored?.end();
        if (administration) { await administration.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await administration.end(); }
        await rm(directory, { recursive: true, force: true });
      }
    });
}

for (const dialect of ['sqlite', 'postgres'] as const) {
  test(`${dialect} trip migration upgrades version eight once and preserves the roster, daily plan, schedules and booking history`,
    { skip: dialect === 'postgres' && !process.env.TEST_DATABASE_URL }, async () => {
      const directory = await mkdtemp(join(tmpdir(), 'greentaxi-trip-upgrade-'));
      const dbPath = join(directory, 'pre-009.sqlite');
      const schema = `trip_upgrade_${randomUUID().replaceAll('-', '')}`;
      let administration: Pool | undefined;
      let stored: Pool | undefined;
      let sqlite: import('node:sqlite').DatabaseSync | undefined;
      let databaseUrl: string | undefined;
      let database: Database | undefined;
      try {
        if (dialect === 'postgres') {
          administration = new Pool(postgresPoolOptions(process.env.TEST_DATABASE_URL!));
          await administration.query(`CREATE SCHEMA ${schema}`);
          const connection = new URL(process.env.TEST_DATABASE_URL!);
          connection.searchParams.set('options', `-csearch_path=${schema}`);
          databaseUrl = connection.toString();
          stored = new Pool(postgresPoolOptions(databaseUrl));
        } else {
          const { DatabaseSync } = await import('node:sqlite');
          sqlite = new DatabaseSync(dbPath);
          sqlite.exec('PRAGMA foreign_keys=ON');
        }
        const exec = async (sql: string) => { if (stored) await stored.query(sql); else sqlite!.exec(sql); };
        const run = async (sql: string, ...values: (string | number | null)[]) => {
          if (stored) await stored.query(postgresSql(sql), values); else sqlite!.prepare(sql).run(...values);
        };
        const rows = async (sql: string) => {
          if (!stored) return sqlite!.prepare(sql).all().map(row => ({ ...row }));
          const result = await stored.query(sql);
          const integers = result.fields.filter(field => [20, 21, 23].includes(field.dataTypeID));
          return result.rows.map(row => {
            for (const field of integers) if (typeof row[field.name] === 'string') row[field.name] = Number(row[field.name]);
            return row;
          });
        };
        await exec('CREATE TABLE schema_versions (version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL)');
        const previous = ['001_initial', '002_rate_limits', '003_call_phase', '004_legacy_call_hash', '005_staff_seats', '006_gori_pickup_memory', '007_passenger_addresses', '008_driver_roster'];
        for (const [index, migration] of previous.entries()) {
          const name = `${migration}.${dialect}.sql`;
          const sql = await readFile(new URL(`../server/migrations/${name}`, import.meta.url), 'utf8');
          await exec(sql);
          await run('INSERT INTO schema_versions(version,name,checksum,applied_at) VALUES (?,?,?,?)', index + 1, name, createHash('sha256').update(sql).digest('hex'), '2026-10-09T00:00:00.000Z');
        }
        await run('UPDATE drivers SET name=?,capacity=? WHERE id=?', 'Persisted driver edit', 8, 1);
        await run('INSERT INTO driver_day_overrides(driver_id,date,declined,assignment_mode,manual_time,updated_at) VALUES (?,?,?,?,?,?)', 1, '2026-10-09', 0, 'manual', '09:30', '2026-10-09T00:00:00.000Z');
        await run('INSERT INTO driver_day_overrides(driver_id,date,declined,assignment_mode,manual_time,updated_at) VALUES (?,?,?,?,?,?)', 2, '2026-10-09', 1, 'auto', null, '2026-10-09T00:00:00.000Z');
        await run('UPDATE base_schedule SET times=? WHERE direction=?', '["06:00","09:30"]', 'gori-tbilisi');
        await run('INSERT INTO date_schedule(direction,date,times) VALUES (?,?,?)', 'gori-tbilisi', '2026-10-09', '["07:30","09:30"]');
        await run(`INSERT INTO bookings(id,name,phone,seats,direction,gori_address,didube_name,didube_address,
          requested_date,requested_time,assigned_date,assigned_time,status,source,created_at,updated_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, 1, '', '568694879', 8, 'gori-tbilisi', 'Stored address', 'Stored Didube', 'Stored destination',
        '2026-10-07', '07:30', '2026-10-07', '07:30', 'confirmed', 'employee', '2026-10-07T00:00:00.000Z', '2026-10-07T00:00:00.000Z');
        await run('INSERT INTO passenger_profiles(phone,name,gori_address,updated_at) VALUES (?,?,?,?)', '568694879', '', 'Stored passenger address', '2026-10-07T00:00:00.000Z');
        const oldTables = ['schema_versions', 'users', 'sessions', 'stops', 'settings', 'base_schedule', 'date_schedule', 'bookings',
          'passenger_profiles', 'passenger_addresses', 'call_devices', 'call_inquiries', 'audit_log', 'idempotency', 'rate_limits', 'drivers', 'driver_day_overrides'];
        const snapshots = new Map<string, string>();
        for (const table of oldTables) snapshots.set(table, JSON.stringify(await rows(`SELECT ${preservedMigrationColumns(table)} FROM ${table} ORDER BY 1,2`)));
        sqlite?.close(); sqlite = undefined;
        let temporarySnapshot: string | undefined;
        for (let attempt = 0; attempt < 2; attempt++) {
          database = await createDatabase({ dbPath, databaseUrl: databaseUrl ?? '', production: false });
          assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM schema_versions').get())?.count, 25);
          for (const [table, snapshot] of snapshots) assert.equal(JSON.stringify(await database.prepare(
            `SELECT ${preservedMigrationColumns(table)} FROM ${table}${table === 'schema_versions' ? ' WHERE version<9' : ''} ORDER BY 1,2`,
          ).all()), snapshot, `${table} changed during trip migration`);
          if (!attempt) {
            assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM temporary_trip_drivers').get())?.count, 0);
            const insert = (id: string, change: Record<string, string | number | null | undefined> = {}) => database!.prepare(
              'INSERT INTO temporary_trip_drivers(id,direction,date,time,name,capacity,sort_order,created_at) VALUES (?,?,?,?,?,?,?,?)',
            ).run(id, change.direction ?? 'gori-tbilisi', change.date ?? '2026-10-09', change.time ?? '09:30', change.name ?? 'One-off stored driver',
            Object.hasOwn(change, 'capacity') ? change.capacity : 7, change.order ?? 1, '2026-10-09T00:00:00.000Z');
            for (const [index, change] of [
              { direction: 'tbilisi-gori' }, { date: '2026-10-9' }, { time: '24:00' }, { time: '09:60' },
              { name: '' }, { name: '   ' }, { name: 'x'.repeat(101) }, { capacity: 0 }, { capacity: 9 }, { capacity: null }, { order: 0 },
            ].entries()) await assert.rejects(insert(`invalid-${index}`, change));
            const id = randomUUID();
            await insert(id);
            await assert.rejects(insert(id));
            await database.prepare('UPDATE temporary_trip_drivers SET removed_at=? WHERE id=?').run('2026-10-09T01:00:00.000Z', id);
            temporarySnapshot = JSON.stringify(await database.prepare('SELECT * FROM temporary_trip_drivers ORDER BY id').all());
          } else {
            assert.equal(JSON.stringify(await database.prepare('SELECT * FROM temporary_trip_drivers ORDER BY id').all()), temporarySnapshot, 'One-off driver/removal history changed on reopen');
          }
          await database.close(); database = undefined;
        }
      } finally {
        await database?.close(); sqlite?.close(); await stored?.end();
        if (administration) { await administration.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await administration.end(); }
        await rm(directory, { recursive: true, force: true });
      }
    });
}

for (const dialect of ['sqlite', 'postgres'] as const) {
  test(`${dialect} contact-and-options migration upgrades version nine once, backfills original callers and preserves identities and operational history`,
    { skip: dialect === 'postgres' && !process.env.TEST_DATABASE_URL }, async () => {
      const directory = await mkdtemp(join(tmpdir(), 'greentaxi-contact-options-'));
      const dbPath = join(directory, 'pre-010.sqlite');
      const schema = `contacts_upgrade_${randomUUID().replaceAll('-', '')}`;
      let administration: Pool | undefined;
      let stored: Pool | undefined;
      let sqlite: import('node:sqlite').DatabaseSync | undefined;
      let databaseUrl: string | undefined;
      let database: Database | undefined;
      try {
        if (dialect === 'postgres') {
          administration = new Pool(postgresPoolOptions(process.env.TEST_DATABASE_URL!));
          await administration.query(`CREATE SCHEMA ${schema}`);
          const connection = new URL(process.env.TEST_DATABASE_URL!);
          connection.searchParams.set('options', `-csearch_path=${schema}`);
          databaseUrl = connection.toString();
          stored = new Pool(postgresPoolOptions(databaseUrl));
        } else {
          const { DatabaseSync } = await import('node:sqlite');
          sqlite = new DatabaseSync(dbPath);
          sqlite.exec('PRAGMA foreign_keys=ON');
        }
        const exec = async (sql: string) => { if (stored) await stored.query(sql); else sqlite!.exec(sql); };
        const run = async (sql: string, ...values: (string | number | null)[]) => {
          if (stored) await stored.query(postgresSql(sql), values); else sqlite!.prepare(sql).run(...values);
        };
        const rows = async (sql: string) => {
          if (!stored) return sqlite!.prepare(sql).all().map(row => ({ ...row }));
          const result = await stored.query(sql);
          const integers = result.fields.filter(field => [20, 21, 23].includes(field.dataTypeID));
          return result.rows.map(row => {
            for (const field of integers) if (typeof row[field.name] === 'string') row[field.name] = Number(row[field.name]);
            return row;
          });
        };
        await exec('CREATE TABLE schema_versions (version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL)');
        const previous = ['001_initial', '002_rate_limits', '003_call_phase', '004_legacy_call_hash', '005_staff_seats',
          '006_gori_pickup_memory', '007_passenger_addresses', '008_driver_roster', '009_trip_capacity'];
        for (const [index, migration] of previous.entries()) {
          const name = `${migration}.${dialect}.sql`;
          const sql = await readFile(new URL(`../server/migrations/${name}`, import.meta.url), 'utf8');
          await exec(sql);
          await run('INSERT INTO schema_versions(version,name,checksum,applied_at) VALUES (?,?,?,?)',
            index + 1, name, createHash('sha256').update(sql).digest('hex'), '2026-10-09T00:00:00.000Z');
        }
        await run('INSERT INTO users(id,login,name,password_hash,created_at) VALUES (?,?,?,?,?)',
          1, 'contact-upgrade-operator', 'Stored operator', 'synthetic-password-hash', '2026-10-07T00:00:00.000Z');
        await run('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES (?,?,?)', 'synthetic-session-hash', 1, 1893456000000);
        await run('UPDATE stops SET name=?,address=?,active=? WHERE id=?', 'Stored pickup stop', 'Stored stop address', 1, 1);
        await run('UPDATE settings SET value=? WHERE key=?', 'Stored Didube destination', 'didubeName');
        await run('UPDATE base_schedule SET times=? WHERE direction=?', '["06:00","08:30","09:30"]', 'gori-tbilisi');
        await run('INSERT INTO date_schedule(direction,date,times) VALUES (?,?,?)', 'gori-tbilisi', '2026-10-10', '["07:00","09:30"]');
        const bookingSql = `INSERT INTO bookings(${pre010BookingColumns}) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;
        for (const [index, phone] of ['568694879', '568694878', '568694877', '568694876', '568694875'].entries()) {
          const waiting = index === 4;
          await run(bookingSql, index + 1, '', phone, index === 0 ? 8 : 2, 'gori-tbilisi', `Stored address ${index + 1}`, null, null,
            'Stored Didube', 'Stored destination', '2026-10-07', '07:30', waiting ? null : '2026-10-07', waiting ? null : '07:30',
            waiting ? 'waiting' : 'confirmed', index === 1 ? '2026-10-08T00:00:00.000Z' : null, index < 3 ? 'android' : 'employee',
            '2026-10-07T00:00:00.000Z', '2026-10-08T00:00:00.000Z');
        }
        await run(`INSERT INTO passenger_profiles(phone,name,gori_address,gori_pickup_address,gori_pickup_updated_at,pickup_stop_id,pickup_stop_name,updated_at)
          VALUES (?,?,?,?,?,?,?,?)`, '568694879', '', 'Stored Gori arrival', 'Stored address 1', '2026-10-07T00:00:00.000Z', 1, 'Stored pickup stop', '2026-10-08T00:00:00.000Z');
        await run(`INSERT INTO passenger_addresses(phone,city,address_key,address,pickup_stop_id,pickup_stop_name,updated_at)
          VALUES (?,?,?,?,?,?,?)`, '568694879', 'gori', 'stored address 1', 'Stored address 1', null, null, '2026-10-07T00:00:00.000Z');
        await run('INSERT INTO call_devices(id,name,token_hash,created_at) VALUES (?,?,?,?)',
          1, 'Stored Android device', 'synthetic-paired-device-hash', '2026-10-07T00:00:00.000Z');
        for (const call of [
          { id: 6, bookingId: 1, phone: null, date: '2026-10-06T00:00:00.000Z' },
          { id: 7, bookingId: 1, phone: '568694870', date: '2026-10-08T00:00:00.000Z' },
          { id: 8, bookingId: 1, phone: '568694871', date: '2026-10-07T00:00:00.000Z' },
          { id: 9, bookingId: 1, phone: '568694872', date: '2026-10-07T00:00:00.000Z' },
          { id: 10, bookingId: 2, phone: '568694873', date: '2026-10-07T00:00:00.000Z' },
          { id: 11, bookingId: 3, phone: null, date: '2026-10-07T00:00:00.000Z' },
          { id: 12, bookingId: null, phone: '568694874', date: '2026-10-07T00:00:00.000Z' },
        ]) {
          await run(`INSERT INTO call_inquiries(id,device_id,event_id,request_hash,phone,occurred_at,duration_seconds,created_at,deleted_at,booking_id,phase,answered_hash,legacy_hash)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, call.id, 1, `stored-call-${call.id}`, `synthetic-completed-hash-${call.id}`, call.phone,
            call.date, 12, call.date, call.id === 10 ? '2026-10-08T00:00:00.000Z' : null, call.bookingId, 'completed', `synthetic-answered-hash-${call.id}`, 0);
        }
        await run('INSERT INTO audit_log(id,user_id,booking_id,action,details,created_at) VALUES (?,?,?,?,?,?)',
          1, 1, 1, 'stored-order', '{"preserve":true}', '2026-10-07T00:00:00.000Z');
        await run('INSERT INTO idempotency(scope,key,request_hash,status,response,created_at) VALUES (?,?,?,?,?,?)',
          'employee-booking', 'stored-key', 'synthetic-idempotency-hash', 201, '{"id":1}', 1791324000000);
        await run('INSERT INTO rate_limits(scope_key,count,reset_at) VALUES (?,?,?)', 'stored-rate-limit', 2, 1893456000000);
        await run('UPDATE drivers SET name=?,capacity=? WHERE id=?', 'Persisted roster edit', 8, 1);
        await run('INSERT INTO driver_day_overrides(driver_id,date,declined,assignment_mode,manual_time,updated_at) VALUES (?,?,?,?,?,?)',
          1, '2026-10-10', 1, 'manual', '09:30', '2026-10-09T00:00:00.000Z');
        await run('INSERT INTO temporary_trip_drivers(id,direction,date,time,name,capacity,sort_order,created_at,removed_at) VALUES (?,?,?,?,?,?,?,?,?)',
          randomUUID(), 'gori-tbilisi', '2026-10-10', '09:30', 'Stored temporary driver', 7, 1, '2026-10-09T00:00:00.000Z', null);
        await run('INSERT INTO temporary_trip_drivers(id,direction,date,time,name,capacity,sort_order,created_at,removed_at) VALUES (?,?,?,?,?,?,?,?,?)',
          randomUUID(), 'gori-tbilisi', '2026-10-10', '09:30', 'Removed temporary driver', 6, 2, '2026-10-09T00:00:00.000Z', '2026-10-09T01:00:00.000Z');
        const oldTables = ['schema_versions', 'users', 'sessions', 'stops', 'settings', 'base_schedule', 'date_schedule', 'bookings',
          'passenger_profiles', 'passenger_addresses', 'call_devices', 'call_inquiries', 'audit_log', 'idempotency', 'rate_limits',
          'drivers', 'driver_day_overrides', 'temporary_trip_drivers'];
        const snapshots = new Map<string, string>();
        for (const table of oldTables) snapshots.set(table, JSON.stringify(await rows(`SELECT ${preservedMigrationColumns(table)} FROM ${table} ORDER BY 1,2`)));
        const indexesSql = stored
          ? `SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='${schema}' ORDER BY tablename,indexname`
          : "SELECT name,tbl_name,sql FROM sqlite_schema WHERE type='index' ORDER BY tbl_name,name";
        const indexes = await rows(indexesSql);
        sqlite?.close(); sqlite = undefined;
        let optionsSnapshot: string | undefined;
        let versionsSnapshot: string | undefined;
        for (let attempt = 0; attempt < 2; attempt++) {
          database = await createDatabase({ dbPath, databaseUrl: databaseUrl ?? '', production: false });
          assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM schema_versions').get())?.count, 25);
          for (const [table, snapshot] of snapshots) {
            const query = `SELECT ${preservedMigrationColumns(table)} FROM ${table}${table === 'schema_versions' ? ' WHERE version<10' : ''} ORDER BY 1,2`;
            assert.equal(JSON.stringify(await database.prepare(query).all()), snapshot, `${table} changed during contact-and-options migration`);
          }
          const migratedIndexes = (await database.prepare(indexesSql).all()).map(row => ({ ...row }));
          assert.deepEqual(migratedIndexes.filter(row => !['call_booking_links', 'driver_accounts', 'driver_sessions', 'driver_trip_assignments', 'call_device_heartbeats', 'public_booking_access', 'passenger_push_subscriptions', 'passenger_push_devices', 'push_broadcasts', 'sms_broadcasts', 'sms_broadcast_recipients'].includes(stored ? row.tablename : row.tbl_name) && !['bookings_caller_phone', 'public_booking_disposition'].includes(stored ? row.indexname : row.name)), indexes);
          const callerIndexes = migratedIndexes.filter(row => (stored ? row.indexname : row.name) === 'bookings_caller_phone');
          assert.equal(callerIndexes.length, 1);
          assert.match(String(stored ? callerIndexes[0].indexdef : callerIndexes[0].sql), /caller_phone/);
          if (!attempt) {
            const defaults = (await database.prepare('SELECT id,caller_phone,luggage,dog,seat_preference FROM bookings ORDER BY id').all()).map(row => ({ ...row }));
            assert.deepEqual(defaults, [
              { id: 1, caller_phone: '568694871', luggage: 0, dog: 0, seat_preference: null },
              { id: 2, caller_phone: '568694873', luggage: 0, dog: 0, seat_preference: null },
              { id: 3, caller_phone: null, luggage: 0, dog: 0, seat_preference: null },
              { id: 4, caller_phone: null, luggage: 0, dog: 0, seat_preference: null },
              { id: 5, caller_phone: null, luggage: 0, dog: 0, seat_preference: null },
            ]);
            for (const field of ['luggage', 'dog']) {
              for (const invalid of [null, -1, 2, 0.5, 'yes']) await assert.rejects(database.prepare(`UPDATE bookings SET ${field}=? WHERE id=?`).run(invalid, 1));
            }
            for (const invalid of ['', 'side', 'Front']) await assert.rejects(database.prepare('UPDATE bookings SET seat_preference=? WHERE id=?').run(invalid, 1));
            for (const [index, preference] of ['front', 'back', 'middle', null].entries()) {
              await database.prepare('UPDATE bookings SET seat_preference=? WHERE id=?').run(preference, index + 1);
            }
            await database.prepare('UPDATE bookings SET caller_phone=?,luggage=?,dog=? WHERE id=?').run('568694899', 1, 1, 1);
            optionsSnapshot = JSON.stringify(await database.prepare('SELECT * FROM bookings ORDER BY id').all());
            versionsSnapshot = JSON.stringify(await database.prepare('SELECT * FROM schema_versions ORDER BY version').all());
          } else {
            assert.equal(JSON.stringify(await database.prepare('SELECT * FROM bookings ORDER BY id').all()), optionsSnapshot, 'Reopening changed saved services or reapplied original caller backfill');
            assert.equal(JSON.stringify(await database.prepare('SELECT * FROM schema_versions ORDER BY version').all()), versionsSnapshot, 'Reopening reapplied migrations');
          }
          await database.close(); database = undefined;
        }
      } finally {
        await database?.close(); sqlite?.close(); await stored?.end();
        if (administration) { await administration.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await administration.end(); }
        await rm(directory, { recursive: true, force: true });
      }
    });
}

for (const dialect of ['sqlite', 'postgres'] as const) {
  test(`${dialect} multi-passenger migration upgrades version ten once and preserves every legacy call association and passenger identity`,
    { skip: dialect === 'postgres' && !process.env.TEST_DATABASE_URL }, async () => {
      const directory = await mkdtemp(join(tmpdir(), 'greentaxi-call-links-'));
      const dbPath = join(directory, 'pre-011.sqlite');
      const schema = `call_links_upgrade_${randomUUID().replaceAll('-', '')}`;
      let administration: Pool | undefined;
      let stored: Pool | undefined;
      let sqlite: import('node:sqlite').DatabaseSync | undefined;
      let databaseUrl: string | undefined;
      let database: Database | undefined;
      try {
        if (dialect === 'postgres') {
          administration = new Pool(postgresPoolOptions(process.env.TEST_DATABASE_URL!));
          await administration.query(`CREATE SCHEMA ${schema}`);
          const connection = new URL(process.env.TEST_DATABASE_URL!);
          connection.searchParams.set('options', `-csearch_path=${schema}`);
          databaseUrl = connection.toString();
          stored = new Pool(postgresPoolOptions(databaseUrl));
        } else {
          const { DatabaseSync } = await import('node:sqlite');
          sqlite = new DatabaseSync(dbPath);
          sqlite.exec('PRAGMA foreign_keys=ON');
        }
        const exec = async (sql: string) => { if (stored) await stored.query(sql); else sqlite!.exec(sql); };
        const run = async (sql: string, ...values: (string | number | null)[]) => {
          if (stored) await stored.query(postgresSql(sql), values); else sqlite!.prepare(sql).run(...values);
        };
        const rows = async (sql: string) => {
          if (!stored) return sqlite!.prepare(sql).all().map(row => ({ ...row }));
          const result = await stored.query(sql);
          const integers = result.fields.filter(field => [20, 21, 23].includes(field.dataTypeID));
          return result.rows.map(row => {
            for (const field of integers) if (typeof row[field.name] === 'string') row[field.name] = Number(row[field.name]);
            return row;
          });
        };
        await exec('CREATE TABLE schema_versions (version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL)');
        const previous = ['001_initial', '002_rate_limits', '003_call_phase', '004_legacy_call_hash', '005_staff_seats',
          '006_gori_pickup_memory', '007_passenger_addresses', '008_driver_roster', '009_trip_capacity', '010_call_booking_options'];
        for (const [index, migration] of previous.entries()) {
          const name = `${migration}.${dialect}.sql`;
          const sql = await readFile(new URL(`../server/migrations/${name}`, import.meta.url), 'utf8');
          await exec(sql);
          await run('INSERT INTO schema_versions(version,name,checksum,applied_at) VALUES (?,?,?,?)',
            index + 1, name, createHash('sha256').update(sql).digest('hex'), '2026-10-09T00:00:00.000Z');
        }
        await run('INSERT INTO users(id,login,name,password_hash,created_at) VALUES (?,?,?,?,?)',
          1, 'call-links-operator', 'Stored operator', 'synthetic-password-hash', '2026-10-07T00:00:00.000Z');
        await run('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES (?,?,?)', 'synthetic-session-hash', 1, 1893456000000);
        const timestamp = '2026-10-07T10:00:00.000Z';
        const bookingSql = `INSERT INTO bookings(${pre010BookingColumns},caller_phone,luggage,dog,seat_preference)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;
        for (const [index, phone] of ['568694879', '568694878', '568694877'].entries()) {
          await run(bookingSql, index + 1, '', phone, index + 1, 'gori-tbilisi', `Separate saved address ${index + 1}`, null, null,
            'Stored Didube', 'Stored destination', '2026-10-07', '08:30', '2026-10-07', '08:30', 'confirmed',
            index === 1 ? '2026-10-08T00:00:00.000Z' : null, index < 2 ? 'android' : 'employee', timestamp, timestamp,
            index < 2 ? '568694870' : null, index === 0 ? 1 : 0, index === 1 ? 1 : 0, index === 0 ? 'front' : 'back');
          await run(`INSERT INTO passenger_profiles(phone,name,gori_address,gori_pickup_address,gori_pickup_updated_at,updated_at)
            VALUES (?,?,?,?,?,?)`, phone, '', `Separate saved arrival ${index + 1}`, `Separate saved address ${index + 1}`, timestamp, timestamp);
          await run('INSERT INTO passenger_addresses(phone,city,address_key,address,updated_at) VALUES (?,?,?,?,?)',
            phone, 'gori', `separate saved address ${index + 1}`, `Separate saved address ${index + 1}`, timestamp);
        }
        await run('INSERT INTO call_devices(id,name,token_hash,created_at) VALUES (?,?,?,?)',
          1, 'Stored Android device', 'synthetic-device-hash', timestamp);
        for (const call of [
          { id: 10, bookingId: 1, deletedAt: null, phase: 'answered', phone: '568694870' },
          { id: 11, bookingId: 2, deletedAt: '2026-10-08T00:00:00.000Z', phase: 'completed', phone: '568694870' },
          { id: 12, bookingId: null, deletedAt: null, phase: 'completed', phone: '568694879' },
          { id: 13, bookingId: 1, deletedAt: null, phase: 'completed', phone: null },
        ]) {
          await run(`INSERT INTO call_inquiries(id,device_id,event_id,request_hash,phone,occurred_at,duration_seconds,created_at,deleted_at,booking_id,phase,answered_hash,legacy_hash)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, call.id, 1, `stored-call-${call.id}`, `synthetic-request-hash-${call.id}`, call.phone,
            timestamp, call.phase === 'answered' ? 0 : 12, timestamp, call.deletedAt, call.bookingId, call.phase,
            `synthetic-answered-hash-${call.id}`, 0);
        }
        await run('INSERT INTO audit_log(id,user_id,booking_id,action,details,created_at) VALUES (?,?,?,?,?,?)',
          1, 1, 1, 'stored-conversion', '{"preserve":true}', timestamp);
        await run('INSERT INTO idempotency(scope,key,request_hash,status,response,created_at) VALUES (?,?,?,?,?,?)',
          'call-convert', 'stored-key', 'synthetic-idempotency-hash', 201, '{"id":1}', 1791324000000);
        await run('INSERT INTO rate_limits(scope_key,count,reset_at) VALUES (?,?,?)', 'stored-rate-limit', 2, 1893456000000);
        const oldTables = ['schema_versions', 'users', 'sessions', 'stops', 'settings', 'base_schedule', 'date_schedule', 'bookings',
          'passenger_profiles', 'passenger_addresses', 'call_devices', 'call_inquiries', 'audit_log', 'idempotency', 'rate_limits',
          'drivers', 'driver_day_overrides', 'temporary_trip_drivers'];
        const snapshots = new Map<string, string>();
        // Unlike older upgrade fixtures, include every version-ten booking field,
        // especially caller/contact separation and each passenger's annotations.
        for (const table of oldTables) snapshots.set(table, JSON.stringify(await rows(`SELECT * FROM ${table} ORDER BY 1,2`)));
        const indexesSql = stored
          ? `SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='${schema}' ORDER BY tablename,indexname`
          : "SELECT name,tbl_name,sql FROM sqlite_schema WHERE type='index' ORDER BY tbl_name,name";
        const indexes = await rows(indexesSql);
        sqlite?.close(); sqlite = undefined;
        let versionsSnapshot: string | undefined;
        const legacyLinks = [{ call_id: 10, booking_id: 1 }, { call_id: 11, booking_id: 2 }, { call_id: 13, booking_id: 1 }];
        const retainedLinks = [...legacyLinks.slice(0, 1), { call_id: 10, booking_id: 3 }, ...legacyLinks.slice(1)];
        for (let attempt = 0; attempt < 2; attempt++) {
          database = await createDatabase({ dbPath, databaseUrl: databaseUrl ?? '', production: false });
          assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM schema_versions').get())?.count, 25);
          for (const [table, snapshot] of snapshots) {
            const query = `SELECT ${table === 'bookings' ? pre010BookingColumns + ',caller_phone,luggage,dog,seat_preference' : table === 'drivers' ? 'id,name,capacity,sort_order' : table === 'call_inquiries' ? pre019CallColumns : '*'} FROM ${table}${table === 'schema_versions' ? ' WHERE version<11' : ''} ORDER BY 1,2`;
            assert.equal(JSON.stringify(await database.prepare(query).all()), snapshot, `${table} changed during call-link migration`);
          }
          const migratedIndexes = (await database.prepare(indexesSql).all()).map(row => ({ ...row }));
          assert.deepEqual(migratedIndexes.filter(row => !['call_booking_links', 'driver_accounts', 'driver_sessions', 'driver_trip_assignments', 'call_device_heartbeats', 'public_booking_access', 'passenger_push_subscriptions', 'passenger_push_devices', 'push_broadcasts', 'sms_broadcasts', 'sms_broadcast_recipients'].includes(stored ? row.tablename : row.tbl_name) && (stored ? row.indexname : row.name) !== 'public_booking_disposition'), indexes);
          assert.deepEqual((await database.prepare('SELECT call_id,booking_id FROM call_booking_links ORDER BY call_id,booking_id').all()).map(row => ({ ...row })),
            attempt ? retainedLinks : legacyLinks, 'Backfill must retain shared legacy references without inventing an unconverted link');
          if (!attempt) {
            const link = (callId: number | null, bookingId: number | null) => database!.prepare('INSERT INTO call_booking_links(call_id,booking_id) VALUES (?,?)').run(callId, bookingId);
            await assert.rejects(link(10, 1), /unique|duplicate/i);
            await assert.rejects(link(999_999, 3), /foreign key/i);
            await assert.rejects(link(10, 999_999), /foreign key/i);
            await assert.rejects(link(null, 3), /not[ -]null/i);
            await assert.rejects(link(10, null), /not[ -]null/i);
            await link(10, 3);
            await assert.rejects(database.prepare('DELETE FROM call_inquiries WHERE id=?').run(10), /foreign key/i);
            await assert.rejects(database.prepare('DELETE FROM bookings WHERE id=?').run(3), /foreign key/i);
            versionsSnapshot = JSON.stringify(await database.prepare('SELECT * FROM schema_versions ORDER BY version').all());
          } else {
            assert.equal(JSON.stringify(await database.prepare('SELECT * FROM schema_versions ORDER BY version').all()), versionsSnapshot, 'Reopening reapplied call-link migration');
          }
          await database.close(); database = undefined;
        }
      } finally {
        await database?.close(); sqlite?.close(); await stored?.end();
        if (administration) { await administration.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await administration.end(); }
        await rm(directory, { recursive: true, force: true });
      }
    });
}

test('PostgreSQL staff seat migration upgrades persisted version 4 without changing rows or references', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const schema = `staff_upgrade_${randomUUID().replaceAll('-', '')}`;
  const baseUrl = process.env.TEST_DATABASE_URL!;
  const connection = new URL(baseUrl);
  connection.searchParams.set('options', `-csearch_path=${schema}`);
  const admin = new Pool(postgresPoolOptions(baseUrl));
  const stored = new Pool(postgresPoolOptions(connection.toString()));
  const databases: Database[] = [];
  try {
    await admin.query(`CREATE SCHEMA ${schema}`);
    const client = await stored.connect();
    try {
      await client.query('BEGIN');
      await client.query('CREATE TABLE schema_versions (version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL)');
      const oldMigrations = ['001_initial', '002_rate_limits', '003_call_phase', '004_legacy_call_hash'];
      for (const [index, migration] of oldMigrations.entries()) {
        const name = `${migration}.postgres.sql`;
        const sql = await readFile(new URL(`../server/migrations/${name}`, import.meta.url), 'utf8');
        await client.query(sql);
        await client.query('INSERT INTO schema_versions(version,name,checksum,applied_at) VALUES ($1,$2,$3,$4)',
          [index + 1, name, createHash('sha256').update(sql).digest('hex'), '2030-01-01T00:00:00.000Z']);
      }
      const bookingSql = `INSERT INTO bookings(name,phone,seats,direction,gori_address,pickup_stop_id,pickup_stop_name,didube_name,didube_address,
        requested_date,requested_time,assigned_date,assigned_time,status,deleted_at,source,created_at,updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id`;
      const bookingValues = ['568694879', 4, 'tbilisi-gori', 'გორი, შენახული მისამართი', 1, 'Stored stop snapshot', 'დიდუბე', 'Stored Didube address',
        '2030-01-01', '08:30', '2030-01-01', '09:30', 'confirmed'];
      const active = (await client.query(bookingSql, ['Stored active passenger', ...bookingValues, null, 'employee', '2030-01-01T00:00:00.000Z', '2030-01-02T00:00:00.000Z'])).rows[0].id;
      const deleted = (await client.query(bookingSql, ['Stored deleted passenger', ...bookingValues, '2030-01-03T00:00:00.000Z', 'employee', '2030-01-01T00:00:00.000Z', '2030-01-02T00:00:00.000Z'])).rows[0].id;
      const device = (await client.query('INSERT INTO call_devices(name,token_hash,created_at) VALUES ($1,$2,$3) RETURNING id',
        ['Synthetic upgrade device', 'synthetic-upgrade-device-hash', '2030-01-01T00:00:00.000Z'])).rows[0].id;
      for (const bookingId of [active, deleted]) {
        await client.query('INSERT INTO audit_log(booking_id,action,details,created_at) VALUES ($1,$2,$3,$4)',
          [bookingId, 'preserved-history', '{"preserve":true}', '2030-01-03T00:00:00.000Z']);
        await client.query(`INSERT INTO call_inquiries(device_id,event_id,request_hash,phone,occurred_at,duration_seconds,created_at,deleted_at,booking_id,phase,answered_hash,legacy_hash)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [device, `converted-${bookingId}`, 'preserved-completed-hash', '568694879', '2030-01-01T00:00:00.000Z', 13, '2030-01-01T00:00:00.000Z',
            bookingId === deleted ? '2030-01-04T00:00:00.000Z' : null, bookingId, 'completed', 'preserved-answered-hash', 0]);
      }
      await client.query('INSERT INTO idempotency(scope,key,request_hash,status,response,created_at) VALUES ($1,$2,$3,$4,$5,$6)',
        ['employee-booking', 'synthetic-upgrade-key', 'preserved-request-hash', 201, JSON.stringify({ id: Number(active), phone: '568694879' }), 1893456000000]);
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }

    const tables = ['bookings', 'audit_log', 'call_inquiries', 'call_devices', 'idempotency', 'stops', 'settings', 'base_schedule', 'date_schedule', 'passenger_profiles', 'rate_limits'];
    const snapshots = new Map<string, string>();
    for (const table of tables) snapshots.set(table, JSON.stringify((await stored.query(`SELECT ${preservedMigrationColumns(table)} FROM ${table} ORDER BY 1,2`)).rows));
    const versions = (await stored.query('SELECT * FROM schema_versions ORDER BY version')).rows;
    const indexesSql = 'SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname=$1 ORDER BY tablename,indexname';
    const indexes = (await stored.query(indexesSql, [schema])).rows;
    const constraintsSql = `SELECT r.relname AS table_name,c.conname AS name,c.contype AS type,pg_get_constraintdef(c.oid) AS definition
      FROM pg_constraint c JOIN pg_class r ON r.oid=c.conrelid JOIN pg_namespace n ON n.oid=r.relnamespace
      WHERE n.nspname=$1 ORDER BY r.relname,c.conname`;
    const constraints = (await stored.query(constraintsSql, [schema])).rows;
    const sequence = (await stored.query('SELECT last_value,is_called FROM bookings_id_seq')).rows;
    await assert.rejects(stored.query('UPDATE bookings SET seats=8'), /bookings_seats_check/);

    const initialized = await Promise.allSettled([
      createDatabase({ databaseUrl: connection.toString(), production: true }),
      createDatabase({ databaseUrl: connection.toString(), production: true }),
    ]);
    for (const result of initialized) if (result.status === 'fulfilled') databases.push(result.value);
    for (const result of initialized) if (result.status === 'rejected') throw result.reason;
    assert.equal(databases.length, 2);
    for (const table of tables) assert.equal(JSON.stringify((await stored.query(`SELECT ${preservedMigrationColumns(table)} FROM ${table} ORDER BY 1,2`)).rows), snapshots.get(table), `${table} rows changed`);
    assert.deepEqual((await stored.query('SELECT * FROM schema_versions WHERE version<5 ORDER BY version')).rows, versions);
    assert.equal((await stored.query('SELECT COUNT(*) AS count FROM schema_versions')).rows[0].count, '22');
    const addedTables = new Set(['passenger_addresses', 'drivers', 'driver_day_overrides', 'temporary_trip_drivers', 'call_booking_links', 'driver_accounts', 'driver_sessions', 'driver_trip_assignments', 'call_device_heartbeats', 'public_booking_access', 'passenger_push_subscriptions', 'passenger_push_devices', 'push_broadcasts', 'sms_broadcasts', 'sms_broadcast_recipients']);
    assert.deepEqual((await stored.query(indexesSql, [schema])).rows.filter(row => !addedTables.has(row.tablename) && !['bookings_caller_phone', 'public_booking_disposition'].includes(row.indexname)), indexes);
    const migratedConstraints = (await stored.query(constraintsSql, [schema])).rows;
    assert.deepEqual(migratedConstraints.filter(row => !['bookings_seats_check', 'bookings_luggage_check', 'bookings_dog_check', 'bookings_seat_preference_check', 'bookings_booking_type_check', 'bookings_type_seats_check', 'bookings_travel_group_order_check', 'call_inquiries_call_status_check'].includes(row.name) && !addedTables.has(row.table_name)), constraints.filter(row => row.name !== 'bookings_seats_check'));
    assert.match(migratedConstraints.find(row => row.name === 'bookings_type_seats_check')!.definition, /seats <= 8/);
    assert.deepEqual((await stored.query('SELECT last_value,is_called FROM bookings_id_seq')).rows, sequence);
    const eightSeat = await insertHistoryBooking(databases[0], '568694880', 'New eight-seat staff booking', '2030-01-05T00:00:00.000Z', 'confirmed', null, 8);
    assert.equal(eightSeat.lastInsertRowid, 3);
    await assert.rejects(databases[0].prepare('UPDATE bookings SET seats=9 WHERE id=?').run(eightSeat.lastInsertRowid), /bookings_type_seats_check/);
    await assert.rejects(databases[0].prepare('UPDATE bookings SET pickup_stop_id=? WHERE id=?').run(999_999, eightSeat.lastInsertRowid), /foreign key/);
    await assert.rejects(databases[0].prepare('UPDATE call_inquiries SET booking_id=? WHERE id=?').run(999_999, 1), /foreign key/);
    await assert.rejects(databases[0].prepare('UPDATE audit_log SET booking_id=? WHERE id=?').run(999_999, 1), /foreign key/);
    assert.equal((await databases[0].prepare('SELECT seats FROM bookings WHERE id=?').get(eightSeat.lastInsertRowid))?.seats, 8);
  } finally {
    await Promise.all(databases.map(database => database.close()));
    await stored.end();
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
  }
});

async function memoryDatabase(): Promise<Database> {
  return createDatabase({ dbPath: ':memory:', databaseUrl: '', production: false });
}
async function insertProfile(database: Database, phone: string, name: string, date: string, stopId: number | null = null) {
  await database.prepare('INSERT INTO passenger_profiles(phone,name,gori_address,pickup_stop_id,pickup_stop_name,updated_at) VALUES (?,?,?,?,?,?)')
    .run(phone, name, `გორი — ${name}`, stopId, stopId ? 'Historical stop name' : null, date);
}
test('alias profile reads merge newest contact details and active stop memory without changing storage', async () => {
  const database = await memoryDatabase();
  try {
    await database.prepare('UPDATE stops SET name=? WHERE id=?').run('Current active stop name', 1);
    await database.prepare('UPDATE stops SET active=0 WHERE id=?').run(2);
    await insertProfile(database, '+995568694879', 'Old contact', '2030-01-01T00:00:00.000Z', 1);
    await insertProfile(database, '995568694879', 'Middle contact', '2030-01-02T00:00:00.000Z', 2);
    await insertProfile(database, '568694879', 'Latest contact', '2030-01-03T00:00:00.000Z');
    await insertProfile(database, '+447700900123', 'International contact', '2030-01-01T00:00:00.000Z');
    const profiles = await readPassengerProfiles(database, ['568694879', '+995568694879', '00995568694879', '+447700900123', 'invalid']);
    assert.deepEqual([...profiles.keys()].sort(), ['+447700900123', '568694879']);
    assert.deepEqual(profiles.get('568694879'), {
      phone: '568694879', name: 'Latest contact', goriAddress: 'გორი — Latest contact', goriPickupAddress: '',
      pickupStopId: 1, pickupStopName: 'Current active stop name', updatedAt: '2030-01-03T00:00:00.000Z', addresses: [],
      departureTimes: { 'gori-tbilisi': [], 'tbilisi-gori': [] },
    });
    assert.equal((await readPassengerProfile(database, '995568694879'))?.name, 'Latest contact');
    assert.equal(await readPassengerProfile(database, 'invalid'), null);
    assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM passenger_profiles').get())?.count, 4);
    assert.equal((await database.prepare('SELECT name FROM passenger_profiles WHERE phone=?').get('+995568694879'))?.name, 'Old contact');
  } finally { await database.close(); }
});

test('batch profile lookup bounds alias parameters without per-passenger queries', async () => {
  const database = await memoryDatabase();
  try {
    const phones = Array.from({ length: 205 }, (_, index) => `568${String(index).padStart(6, '0')}`);
    await database.transaction(async () => {
      for (const phone of phones) {
        await insertProfile(database, phone, `Passenger ${phone}`, '2030-01-01T00:00:00.000Z');
        await insertHistoryBooking(database, phone, 'Past trip', '2030-01-01T00:00:00.000Z', 'confirmed');
      }
    });
    let queries = 0;
    const observed: Database = {
      ...database,
      prepare(sql) {
        const statement = database.prepare(sql);
        return {
          ...statement,
          async all(...parameters) {
            queries++;
            assert.ok(parameters.length <= 200);
            return statement.all(...parameters);
          },
        };
      },
    };
    const profiles = await readPassengerProfiles(observed, phones, new Date('2030-01-02T00:00:00Z'));
    assert.equal(profiles.size, 205);
    assert.equal([...profiles.values()].filter(profile => profile.departureTimes?.['gori-tbilisi']?.[0] === '08:30').length, 205);
    assert.ok(queries <= 15, `Expected at most 15 bounded profile/address/history batch queries, received ${queries}`);
    queries = 0;
    await insertHistoryBooking(database, '568999998', 'History without cached trusted profile', '2030-01-01T00:00:00.000Z', 'confirmed');
    assert.equal((await readPassengerProfiles(observed, ['568999998', '568999999'], new Date('2030-01-02T00:00:00Z'))).size, 0);
    assert.equal(queries, 1, 'Unknown profiles require no address/history lookup and do not create fallback profiles');
  } finally { await database.close(); }
});

test('confirmed profile writes merge only matching aliases and preserve newer trusted details', async () => {
  const database = await memoryDatabase();
  try {
    await insertProfile(database, '+995568694879', 'Older contact', '2030-01-01T00:00:00.000Z', 1);
    await insertProfile(database, '568694879', 'Newest contact', '2030-01-03T00:00:00.000Z');
    await insertProfile(database, '+447700900123', 'Unrelated contact', '2030-01-01T00:00:00.000Z');
    await database.transaction(async () => savePassengerProfile(database, {
      status: 'waiting', phone: '568694879', name: 'Untrusted', gori_address: 'Untrusted address', updated_at: '2030-01-04T00:00:00.000Z',
    }));
    assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM passenger_profiles').get())?.count, 3);
    await database.transaction(async () => savePassengerProfile(database, {
      status: 'confirmed', phone: '00995568694879', name: 'Older edit', gori_address: 'Older address', pickup_stop_id: 2, updated_at: '2030-01-02T00:00:00.000Z',
    }));
    const first = await readPassengerProfile(database, '568694879');
    assert.equal(first?.name, 'Newest contact');
    assert.equal(first?.updatedAt, '2030-01-03T00:00:00.000Z');
    assert.equal(first?.pickupStopId, 2);
    assert.equal(await database.prepare('SELECT phone FROM passenger_profiles WHERE phone=?').get('+995568694879'), undefined);
    await database.transaction(async () => savePassengerProfile(database, {
      status: 'confirmed', phone: '+995568694879', name: 'Equal-time current edit', gori_address: 'Current address', pickup_stop_id: null, updated_at: '2030-01-03T00:00:00.000Z',
    }));
    const changed = await readPassengerProfile(database, '568694879');
    assert.equal(changed?.name, 'Equal-time current edit');
    assert.equal(changed?.pickupStopId, 2);
    assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM passenger_profiles').get())?.count, 2);
    assert.equal((await readPassengerProfile(database, '+447700900123'))?.name, 'Unrelated contact');
  } finally { await database.close(); }
});

test('Gori pickup aliases use their own timestamps even after newer reverse-trip profile updates', async () => {
  const database = await memoryDatabase();
  try {
    await insertProfile(database, '+995568694879', 'Older Gori pickup, newer reverse trip', '2030-01-05T00:00:00.000Z', 1);
    await database.prepare('UPDATE passenger_profiles SET gori_pickup_address=?,gori_pickup_updated_at=? WHERE phone=?')
      .run('გორი, ძველი ასაღები სახლი', '2030-01-01T00:00:00.000Z', '+995568694879');
    await insertProfile(database, '568694879', 'More recent Gori pickup', '2030-01-03T00:00:00.000Z');
    await database.prepare('UPDATE passenger_profiles SET gori_pickup_address=?,gori_pickup_updated_at=? WHERE phone=?')
      .run('გორი, ახალი ასაღები სახლი', '2030-01-03T00:00:00.000Z', '568694879');
    const profile = await readPassengerProfile(database, '568694879');
    assert.equal(profile?.goriPickupAddress, 'გორი, ახალი ასაღები სახლი');
    assert.equal(profile?.name, 'Older Gori pickup, newer reverse trip');
    await database.transaction(async () => savePassengerProfile(database, {
      status: 'confirmed', direction: 'tbilisi-gori', phone: '568694879', name: '', gori_address: 'გორი, ჩამოსვლის მისამართი',
      pickup_stop_id: 2, updated_at: '2030-01-06T00:00:00.000Z',
    }));
    assert.equal((await readPassengerProfile(database, '568694879'))?.goriPickupAddress, 'გორი, ახალი ასაღები სახლი');
    assert.equal((await database.prepare('SELECT gori_pickup_updated_at FROM passenger_profiles WHERE phone=?').get('568694879'))?.gori_pickup_updated_at,
      '2030-01-03T00:00:00.000Z');
  } finally { await database.close(); }
});

test('pickup backfill trusts only Gori departures, preserves legacy fields and aliases, and runs once', async () => {
  const database = await memoryDatabase();
  try {
    const phone = '568694879';
    await insertProfile(database, '+995' + phone, 'Trusted legacy contact', '2030-01-05T00:00:00.000Z', 1);
    const pickup = await insertHistoryBooking(database, phone, 'Deleted confirmed Gori pickup', '2030-01-02T00:00:00.000Z', 'confirmed', '2030-01-03T00:00:00.000Z');
    const reverse = await insertHistoryBooking(database, phone, 'More recent Gori dropoff', '2030-01-04T00:00:00.000Z', 'confirmed');
    await database.prepare("UPDATE bookings SET direction='tbilisi-gori',pickup_stop_id=1 WHERE id=?").run(reverse.lastInsertRowid);
    await insertHistoryBooking(database, phone, 'Untrusted newest pickup', '2030-01-06T00:00:00.000Z', 'waiting');
    await insertHistoryBooking(database, '568694880', 'Untrusted only request', '2030-01-06T00:00:00.000Z', 'waiting');
    await insertHistoryBooking(database, '568694881', 'Reverse only history', '2030-01-06T00:00:00.000Z', 'confirmed');
    await database.prepare("UPDATE bookings SET direction='tbilisi-gori',pickup_stop_id=1 WHERE phone='568694881'").run();
    const legacy = await database.prepare('SELECT phone,name,gori_address,pickup_stop_id,pickup_stop_name,updated_at FROM passenger_profiles').all();
    const bookings = await database.prepare('SELECT * FROM bookings ORDER BY id').all();
    await migratePickupMemory(database);
    assert.deepEqual(await database.prepare('SELECT phone,name,gori_address,pickup_stop_id,pickup_stop_name,updated_at FROM passenger_profiles').all(), legacy);
    assert.deepEqual(await database.prepare('SELECT * FROM bookings ORDER BY id').all(), bookings);
    assert.equal((await readPassengerProfile(database, phone))?.goriPickupAddress, 'გორი — Deleted confirmed Gori pickup');
    assert.equal((await database.prepare('SELECT gori_pickup_updated_at FROM passenger_profiles WHERE phone=?').get('+995' + phone))?.gori_pickup_updated_at,
      '2030-01-02T00:00:00.000Z');
    assert.equal(await readPassengerProfile(database, '568694880'), null);
    assert.equal(await readPassengerProfile(database, '568694881'), null);
    await database.prepare('UPDATE bookings SET gori_address=? WHERE id=?').run('Changed historical address after backfill', pickup.lastInsertRowid);
    await migratePickupMemory(database);
    assert.equal((await readPassengerProfile(database, phone))?.goriPickupAddress, 'გორი — Deleted confirmed Gori pickup');
  } finally { await database.close(); }
});

async function insertHistoryBooking(database: Database, phone: string, name: string, updatedAt: string, status: 'waiting' | 'confirmed', deletedAt: string | null = null, seats = 1) {
  return database.prepare(`INSERT INTO bookings(name,phone,seats,direction,gori_address,didube_name,didube_address,requested_date,requested_time,
    assigned_date,assigned_time,status,deleted_at,source,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(name, phone, seats, 'gori-tbilisi', `გორი — ${name}`, 'დიდუბე', 'Didube test address', '2030-01-01', '08:30',
      status === 'confirmed' ? '2030-01-01' : null, status === 'confirmed' ? '08:30' : null, status, deletedAt, 'public', '2030-01-01T00:00:00.000Z', updatedAt);
}
test('saved addresses are additive, canonical, deduplicated and historical imports preserve newer city defaults', async () => {
  const database = await memoryDatabase();
  try {
    const current = { status: 'confirmed', phone: '568694879', direction: 'gori-tbilisi', name: '',
      gori_address: '  Street   One 12 ', updated_at: '2026-10-09T10:00:00.000Z' };
    await database.transaction(async () => {
      await savePassengerProfile(database, current);
      await savePassengerProfile(database, { ...current, phone: '+995568694879', gori_address: 'Street Two 24', updated_at: '2026-10-09T11:00:00.000Z' });
      await savePassengerProfile(database, { ...current, phone: '995568694879', direction: 'tbilisi-gori', gori_address: 'New Gori destination', pickup_stop_id: 2, updated_at: '2026-10-09T12:00:00.000Z' });
      await savePassengerProfile(database, { ...current, phone: '00995568694879', gori_address: 'street one 12', updated_at: '2026-10-07T08:00:00.000Z' });
      await savePassengerProfile(database, { ...current, phone: '568694879', direction: 'tbilisi-gori', pickup_stop_id: 1, gori_address: 'Historical Gori destination', updated_at: '2026-10-07T09:00:00.000Z' });
      await savePassengerProfile(database, { ...current, status: 'waiting', gori_address: 'Unverified address', updated_at: '2026-10-10T08:00:00.000Z' });
      await savePassengerProfile(database, { ...current, phone: '+447911123456', gori_address: 'Foreign customer address' });
    });
    const profile = await readPassengerProfile(database, '+995568694879');
    assert.equal(profile?.goriPickupAddress, 'Street Two 24');
    assert.equal(profile?.goriAddress, 'New Gori destination');
    assert.equal(profile?.pickupStopId, 2);
    assert.equal(profile?.updatedAt, '2026-10-09T12:00:00.000Z');
    assert.deepEqual(profile?.addresses?.filter(address => address.city === 'gori').map(address => address.address),
      ['New Gori destination', 'Street Two 24', 'Street One 12', 'Historical Gori destination']);
    assert.deepEqual(profile?.addresses?.filter(address => address.city === 'tbilisi').map(address => address.pickupStopId), [2, 1]);
    assert.equal(profile?.addresses?.find(address => address.address === 'Street One 12')?.updatedAt, '2026-10-09T10:00:00.000Z');
    assert.equal(profile?.addresses?.some(address => /Foreign|Unverified/.test(address.address)), false);
    await database.prepare('UPDATE stops SET name=?,address=? WHERE id=?').run('Updated configured stop', 'Updated configured address', 2);
    assert.equal((await readPassengerProfile(database, '568694879'))?.addresses?.find(address => address.pickupStopId === 2)?.address, 'Updated configured address');
    await database.prepare('UPDATE stops SET active=0 WHERE id=2').run();
    assert.deepEqual((await readPassengerProfile(database, '568694879'))?.addresses?.filter(address => address.city === 'tbilisi').map(address => address.pickupStopId), [1]);
    assert.equal((await database.prepare("SELECT COUNT(*) AS count FROM passenger_addresses WHERE phone=? AND city='tbilisi'").get('568694879'))?.count, 2);
    const before = await database.prepare('SELECT * FROM passenger_addresses ORDER BY phone,city,address_key').all();
    await readPassengerProfiles(database, ['568694879', '+995568694879', '+447911123456']);
    assert.deepEqual(await database.prepare('SELECT * FROM passenger_addresses ORDER BY phone,city,address_key').all(), before);
    await assert.rejects(database.transaction(async () => {
      await savePassengerProfile(database, { ...current, gori_address: 'Failed booking address', updated_at: '2026-10-10T10:00:00.000Z' });
      throw new Error('Synthetic failed booking mutation');
    }), /Synthetic failed booking mutation/);
    assert.deepEqual(await database.prepare('SELECT * FROM passenger_addresses ORDER BY phone,city,address_key').all(), before);
    assert.equal((await readPassengerProfile(database, '568694879'))?.goriPickupAddress, 'Street Two 24');
  } finally { await database.close(); }
});

test('saved-address backfill includes trusted deleted trips and aliases, preserves all existing tables and runs once', async () => {
  const database = await memoryDatabase();
  try {
    await insertProfile(database, '+995568694879', 'Cached trusted customer', '2026-10-09T12:00:00.000Z', 2);
    await database.prepare('UPDATE passenger_profiles SET gori_pickup_address=?,gori_pickup_updated_at=? WHERE phone=?')
      .run('Trusted cached pickup', '2026-10-09T11:00:00.000Z', '+995568694879');
    const removed = await insertHistoryBooking(database, '00995568694879', 'Deleted address', '2026-10-08T10:00:00.000Z', 'confirmed', '2026-10-08T10:00:00.000Z');
    const reverse = await insertHistoryBooking(database, '995568694879', 'Past Gori arrival', '2026-10-07T10:00:00.000Z', 'confirmed');
    await database.prepare("UPDATE bookings SET direction='tbilisi-gori',pickup_stop_id=1,pickup_stop_name=? WHERE id=?").run('Snapshot stop', reverse.lastInsertRowid);
    await insertHistoryBooking(database, '568694879', 'Untrusted address', '2026-10-10T10:00:00.000Z', 'waiting');
    await insertHistoryBooking(database, '568694880', 'Untrusted unknown contact', '2026-10-10T10:00:00.000Z', 'waiting');
    const before = new Map<string, string>();
    for (const table of ['passenger_profiles', 'bookings', 'audit_log', 'call_inquiries']) before.set(table, JSON.stringify(await database.prepare(`SELECT * FROM ${table} ORDER BY 1`).all()));
    await migratePassengerAddresses(database);
    const profile = await readPassengerProfile(database, '568694879');
    assert.equal(profile?.addresses?.filter(address => address.city === 'gori').length, 4);
    assert.equal(profile?.addresses?.filter(address => address.city === 'tbilisi').length, 2);
    assert.equal(profile?.addresses?.some(address => address.address === 'გორი — Deleted address'), true);
    assert.equal(profile?.addresses?.some(address => /Untrusted/.test(address.address)), false);
    assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM passenger_addresses WHERE phone=?').get('568694880'))?.count, 0);
    for (const [table, snapshot] of before) assert.equal(JSON.stringify(await database.prepare(`SELECT * FROM ${table} ORDER BY 1`).all()), snapshot);
    const stored = await database.prepare('SELECT * FROM passenger_addresses ORDER BY phone,city,address_key').all();
    await database.prepare('UPDATE bookings SET gori_address=? WHERE id=?').run('Changed after one-time backfill', removed.lastInsertRowid);
    await migratePassengerAddresses(database);
    assert.deepEqual(await database.prepare('SELECT * FROM passenger_addresses ORDER BY phone,city,address_key').all(), stored);
    assert.equal((await database.prepare('SELECT value FROM settings WHERE key=?').get('passengerAddressesV1'))?.value, '1');
  } finally { await database.close(); }
});

test('phone migration merges collisions atomically, trusts confirmed history and preserves hashes and invalid rows', async () => {
  const database = await memoryDatabase();
  try {
    await database.prepare('INSERT INTO settings(key,value) VALUES (?,?)').run('passengerProfilesBackfilled', '1');
    await insertProfile(database, '+995568694879', 'Older cached contact', '2030-01-01T00:00:00.000Z', 1);
    await insertProfile(database, '568694879', 'Newer cached contact', '2030-01-03T00:00:00.000Z');
    await insertProfile(database, 'invalid-legacy-phone', 'Legacy preserved', '2030-01-01T00:00:00.000Z');
    await insertProfile(database, '+447700900123', 'International preserved', '2030-01-01T00:00:00.000Z');
    const confirmed = await insertHistoryBooking(database, '00995568694879', 'Deleted confirmed contact', '2030-01-04T00:00:00.000Z', 'confirmed', '2030-01-05T00:00:00.000Z');
    await insertHistoryBooking(database, '+995568694879', 'Untrusted newer request', '2030-01-06T00:00:00.000Z', 'waiting');
    await insertHistoryBooking(database, '+995568694880', 'Unconfirmed separate request', '2030-01-06T00:00:00.000Z', 'waiting');
    const invalid = await insertHistoryBooking(database, 'invalid-legacy-phone', 'Invalid preserved history', '2030-01-06T00:00:00.000Z', 'confirmed');
    const device = await database.prepare('INSERT INTO call_devices(name,token_hash,created_at) VALUES (?,?,?)').run('Migration test device', 'migration-device-hash', '2030-01-01T00:00:00.000Z');
    const call = await database.prepare(`INSERT INTO call_inquiries(device_id,event_id,request_hash,phone,occurred_at,duration_seconds,created_at,phase,answered_hash)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(device.lastInsertRowid, 'migration-event', 'immutable-completed-hash', '+995568694879', '2030-01-01T00:00:00.000Z', 15, '2030-01-01T00:00:00.000Z', 'completed', 'immutable-answered-hash');
    await migratePhoneStorage(database);
    const profile = await readPassengerProfile(database, '568694879');
    assert.equal(profile?.name, 'Deleted confirmed contact');
    assert.equal(profile?.pickupStopId, 1);
    assert.equal(profile?.updatedAt, '2030-01-04T00:00:00.000Z');
    assert.equal(await readPassengerProfile(database, '568694880'), null);
    assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM passenger_profiles').get())?.count, 3);
    assert.equal((await database.prepare('SELECT name FROM passenger_profiles WHERE phone=?').get('invalid-legacy-phone'))?.name, 'Legacy preserved');
    assert.deepEqual({ ...(await database.prepare('SELECT phone,deleted_at,updated_at FROM bookings WHERE id=?').get(confirmed.lastInsertRowid)) }, {
      phone: '568694879', deleted_at: '2030-01-05T00:00:00.000Z', updated_at: '2030-01-04T00:00:00.000Z',
    });
    assert.equal((await database.prepare('SELECT phone FROM bookings WHERE id=?').get(invalid.lastInsertRowid))?.phone, 'invalid-legacy-phone');
    assert.deepEqual({ ...(await database.prepare('SELECT phone,request_hash,answered_hash,phase,duration_seconds FROM call_inquiries WHERE id=?').get(call.lastInsertRowid)) }, {
      phone: '568694879', request_hash: 'immutable-completed-hash', answered_hash: 'immutable-answered-hash', phase: 'completed', duration_seconds: 15,
    });
    assert.equal((await database.prepare('SELECT value FROM settings WHERE key=?').get('georgianPhoneStorageV2'))?.value, '1');
    await database.prepare('UPDATE passenger_profiles SET name=? WHERE phone=?').run('After migration edit', '568694879');
    await migratePhoneStorage(database);
    assert.equal((await readPassengerProfile(database, '568694879'))?.name, 'After migration edit');
  } finally { await database.close(); }
});

for (const fixture of [
  { label: 'ordinary primary key', autoincrement: false, empty: false },
  { label: 'legacy high sequence', autoincrement: true, empty: false },
  { label: 'empty legacy table with a high sequence', autoincrement: true, empty: true },
]) {
  test(`staff seat migration preserves persisted rows, references, indexes and ${fixture.label}`, async () => {
    const directory = await mkdtemp(join(tmpdir(), 'greentaxi-staff-seats-'));
    const dbPath = join(directory, 'pre-005.sqlite');
    try {
      const { DatabaseSync } = await import('node:sqlite');
      const previous = new DatabaseSync(dbPath);
      previous.exec('PRAGMA foreign_keys=ON; BEGIN IMMEDIATE; CREATE TABLE schema_versions (version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL)');
      const oldMigrations = ['001_initial', '002_rate_limits', '003_call_phase', '004_legacy_call_hash'];
      for (const [index, migration] of oldMigrations.entries()) {
        const name = `${migration}.sqlite.sql`;
        const sql = await readFile(new URL(`../server/migrations/${name}`, import.meta.url), 'utf8');
        const appliedSql = fixture.autoincrement && index === 0
          ? sql.replace('CREATE TABLE IF NOT EXISTS bookings (\n  id INTEGER PRIMARY KEY,', 'CREATE TABLE IF NOT EXISTS bookings (\n  id INTEGER PRIMARY KEY AUTOINCREMENT,')
          : sql;
        previous.exec(appliedSql);
        previous.prepare('INSERT INTO schema_versions(version,name,checksum,applied_at) VALUES (?,?,?,?)')
          .run(index + 1, name, createHash('sha256').update(sql).digest('hex'), '2030-01-01T00:00:00.000Z');
      }
      previous.exec('COMMIT');
      const historicalBooking = previous.prepare(`INSERT INTO bookings(id,name,phone,seats,direction,gori_address,pickup_stop_id,pickup_stop_name,
        didube_name,didube_address,requested_date,requested_time,assigned_date,assigned_time,status,deleted_at,source,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
      const bookingValues = ['Stored passenger', '568694879', 4, 'tbilisi-gori', 'გორი, ძველი მისამართი', 1, 'Stored stop snapshot',
        'დიდუბე', 'Stored Didube address', '2030-01-01', '08:30', '2030-01-01', '09:30', 'confirmed', '2030-01-03T00:00:00.000Z',
        'employee', '2030-01-01T00:00:00.000Z', '2030-01-02T00:00:00.000Z'];
      historicalBooking.run(44, ...bookingValues);
      if (fixture.autoincrement) {
        historicalBooking.run(9999, ...bookingValues);
        previous.prepare('DELETE FROM bookings WHERE id=?').run(9999);
      }
      if (fixture.empty) previous.prepare('DELETE FROM bookings WHERE id=?').run(44);
      const reference = fixture.empty ? null : 44;
      previous.prepare('INSERT INTO audit_log(id,booking_id,action,details,created_at) VALUES (?,?,?,?,?)')
        .run(61, reference, 'preserved-history', '{"preserve":true}', '2030-01-03T00:00:00.000Z');
      previous.prepare('INSERT INTO audit_log(id,booking_id,action,details,created_at) VALUES (?,?,?,?,?)')
        .run(62, null, 'unrelated-history', '{}', '2030-01-03T00:00:00.000Z');
      previous.prepare('INSERT INTO call_devices(id,name,token_hash,created_at) VALUES (?,?,?,?)')
        .run(7, 'Synthetic device', 'synthetic-pre-005-device', '2030-01-01T00:00:00.000Z');
      previous.prepare(`INSERT INTO call_inquiries(id,device_id,event_id,request_hash,phone,occurred_at,duration_seconds,created_at,
        deleted_at,booking_id,phase,answered_hash,legacy_hash) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(71, 7, 'converted-and-deleted', 'preserved-completed-hash', '568694879', '2030-01-01T00:00:00.000Z', 13,
          '2030-01-01T00:00:00.000Z', '2030-01-04T00:00:00.000Z', reference, 'completed', 'preserved-answered-hash', 0);
      previous.prepare(`INSERT INTO call_inquiries(id,device_id,event_id,request_hash,phone,occurred_at,duration_seconds,created_at,booking_id)
        VALUES (?,?,?,?,?,?,?,?,?)`)
        .run(72, 7, 'unrelated-unconverted', 'unrelated-preserved-hash', null, '2030-01-01T00:00:00.000Z', 0, '2030-01-01T00:00:00.000Z', null);
      const tables = ['bookings', 'audit_log', 'call_inquiries'];
      const snapshots = new Map(tables.map(table => [table, previous.prepare(`SELECT ${preservedMigrationColumns(table)} FROM ${table} ORDER BY id`).all().map(row => ({ ...row }))]));
      const foreignKeys = new Map(tables.map(table => [table, previous.prepare(`PRAGMA foreign_key_list(${table})`).all().map(row => ({ ...row }))]));
      const indexes = previous.prepare("SELECT name FROM sqlite_schema WHERE type='index' AND tbl_name='bookings' ORDER BY name").all().map(row => String(row.name));
      const indexColumns = new Map(indexes.map(name => [name, previous.prepare(`PRAGMA index_info(${name})`).all().map(row => ({ ...row }))]));
      const versions = previous.prepare('SELECT * FROM schema_versions ORDER BY version').all().map(row => ({ ...row }));
      previous.close();

      const database = await createDatabase({ dbPath, databaseUrl: '', production: false });
      try {
        assert.equal((await database.prepare('PRAGMA foreign_keys').get())?.foreign_keys, 1);
        assert.deepEqual(await database.prepare('PRAGMA foreign_key_check').all(), []);
        for (const table of tables) {
          assert.deepEqual((await database.prepare(`SELECT ${preservedMigrationColumns(table)} FROM ${table} ORDER BY id`).all()).map(row => ({ ...row })), snapshots.get(table));
          assert.deepEqual((await database.prepare(`PRAGMA foreign_key_list(${table})`).all()).map(row => ({ ...row })), foreignKeys.get(table));
        }
        const migratedIndexes = (await database.prepare("SELECT name FROM sqlite_schema WHERE type='index' AND tbl_name='bookings' ORDER BY name").all()).map(row => String(row.name));
        assert.deepEqual(migratedIndexes.filter(name => name !== 'bookings_caller_phone'), indexes);
        for (const name of indexes) assert.deepEqual((await database.prepare(`PRAGMA index_info(${name})`).all()).map(row => ({ ...row })), indexColumns.get(name));
        assert.deepEqual((await database.prepare('SELECT * FROM schema_versions WHERE version<5 ORDER BY version').all()).map(row => ({ ...row })), versions);
        assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM schema_versions').get())?.count, 25);
        assert.equal((await database.prepare("SELECT seq FROM sqlite_sequence WHERE name='bookings'").get())?.seq, fixture.autoincrement ? 9999 : 44);
        const eightSeat = await insertHistoryBooking(database, '568694880', 'New staff booking', '2030-01-05T00:00:00.000Z', 'confirmed', null, 8);
        assert.equal(eightSeat.lastInsertRowid, fixture.autoincrement ? 10000 : 45);
        await assert.rejects(database.prepare('UPDATE bookings SET seats=9 WHERE id=?').run(eightSeat.lastInsertRowid));
        await assert.rejects(database.prepare('UPDATE bookings SET pickup_stop_id=? WHERE id=?').run(999_999, eightSeat.lastInsertRowid));
        await assert.rejects(database.prepare('UPDATE audit_log SET booking_id=? WHERE id=?').run(999_999, 61));
        assert.deepEqual(await database.prepare('PRAGMA foreign_key_check').all(), []);
      } finally { await database.close(); }
    } finally { await rm(directory, { recursive: true, force: true }); }
  });
}

for (const dialect of ['sqlite', 'postgres'] as const) {
  test(`${dialect} manual-driver migration pins existing whole-car reservations once without generating other assignments or changing history`,
    { skip: dialect === 'postgres' && !process.env.TEST_DATABASE_URL }, async () => {
      const directory = await mkdtemp(join(tmpdir(), 'greentaxi-manual-driver-upgrade-'));
      const dbPath = join(directory, 'pre-013.sqlite');
      const schema = `manual_drivers_${randomUUID().replaceAll('-', '')}`;
      let administration: Pool | undefined;
      let databaseUrl: string | undefined;
      let database: Database | undefined;
      try {
        if (dialect === 'postgres') {
          administration = new Pool(postgresPoolOptions(process.env.TEST_DATABASE_URL!));
          await administration.query(`CREATE SCHEMA ${schema}`);
          const connection = new URL(process.env.TEST_DATABASE_URL!);
          connection.searchParams.set('options', `-csearch_path=${schema}`);
          databaseUrl = connection.toString();
        }
        database = await createDatabase({ dbPath, databaseUrl: databaseUrl ?? '', production: false });
        // Migration 013 changes data only. Removing its empty initial receipt
        // replays its data upgrade while later empty portal tables remain intact.
        await database.prepare('DELETE FROM schema_versions WHERE version=?').run(13);
        const day = '2026-10-09';
        const timestamp = '2026-10-08T12:00:00.000Z';
        await database.prepare('INSERT INTO users(login,name,password_hash,created_at) VALUES (?,?,?,?)').run('kept-operator', 'Stored operator', 'private-test-hash', timestamp);
        await database.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES (?,?,?)').run('kept-session-hash', 1, 1893456000000);
        const override = (id: number, declined: number, mode: string, time: string | null) => database!.prepare(
          'INSERT INTO driver_day_overrides(driver_id,date,declined,assignment_mode,manual_time,updated_at) VALUES (?,?,?,?,?,?)',
        ).run(id, day, declined, mode, time, timestamp);
        await override(2, 0, 'auto', null);
        await override(3, 0, 'manual', '08:00');
        await override(4, 1, 'auto', null);
        await override(5, 0, 'auto', null);
        await override(7, 0, 'manual', null);
        const reserve = (id: number, time: string, deletedAt: string | null = null, key = `roster:${id}`) => database!.prepare(`INSERT INTO bookings(
          name,phone,seats,direction,gori_address,didube_name,didube_address,requested_date,requested_time,assigned_date,assigned_time,status,deleted_at,source,
          created_at,updated_at,booking_type,assigned_vehicle_key,assigned_vehicle_name)
          VALUES ('Stored passenger','599111222',7,'gori-tbilisi','Stored address','Stored Didube','Stored destination',?,?,?,?,'confirmed',?,'employee',?,?,'whole_car',?,'Stored vehicle')`)
          .run(day, time, day, time, deletedAt, timestamp, timestamp, key);
        await reserve(1, '06:00'); // No override: previously a virtual automatic car.
        await reserve(2, '07:00'); // A persisted legacy automatic preference.
        await reserve(3, '08:00'); // An explicit assignment must stay byte-for-byte intact.
        await reserve(6, '09:30', timestamp); // Cancellation must not create an assignment.
        const snapshots = new Map<string, string>();
        for (const table of ['bookings', 'drivers', 'users', 'sessions', 'settings', 'stops', 'base_schedule', 'date_schedule', 'audit_log', 'schema_versions']) {
          snapshots.set(table, JSON.stringify(await database.prepare(`SELECT * FROM ${table}${table === 'schema_versions' ? ' WHERE version<13' : ''} ORDER BY 1,2`).all()));
        }
        const untouchedPreferences = JSON.stringify(await database.prepare('SELECT * FROM driver_day_overrides WHERE driver_id>=3 ORDER BY driver_id,date').all());
        await database.close(); database = undefined;
        for (let reopen = 0; reopen < 2; reopen++) {
          database = await createDatabase({ dbPath, databaseUrl: databaseUrl ?? '', production: false });
          assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM schema_versions').get())?.count, 25);
          for (const [table, snapshot] of snapshots) {
            const suffix = table === 'schema_versions' ? ' WHERE version<13' : '';
            assert.equal(JSON.stringify(await database.prepare(`SELECT * FROM ${table}${suffix} ORDER BY 1,2`).all()), snapshot, `${table} changed during manual assignment upgrade`);
          }
          assert.equal(JSON.stringify(await database.prepare('SELECT * FROM driver_day_overrides WHERE driver_id>=3 ORDER BY driver_id,date').all()), untouchedPreferences);
          const pinned = await database.prepare('SELECT driver_id,declined,assignment_mode,manual_time FROM driver_day_overrides WHERE driver_id<3 ORDER BY driver_id').all();
          assert.deepEqual(pinned.map(row => ({ ...row })), [
            { driver_id: 1, declined: 0, assignment_mode: 'manual', manual_time: '06:00' },
            { driver_id: 2, declined: 0, assignment_mode: 'manual', manual_time: '07:00' },
          ]);
          assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM driver_day_overrides').get())?.count, 6);
          await database.close(); database = undefined;
        }
        database = await createDatabase({ dbPath, databaseUrl: databaseUrl ?? '', production: false });
        const migration = await readFile(new URL(`../server/migrations/013_manual_driver_assignments.${dialect}.sql`, import.meta.url), 'utf8');
        for (const conflict of ['second-hour', 'same-hour', 'explicit-time', 'daily-refusal'] as const) {
          const before: string = JSON.stringify(await database.prepare('SELECT * FROM driver_day_overrides ORDER BY driver_id,date').all());
          await assert.rejects(database.transaction(async () => {
            if (conflict === 'second-hour' || conflict === 'same-hour') await reserve(1, conflict === 'second-hour' ? '07:00' : '06:00');
            else if (conflict === 'explicit-time') await database!.prepare('UPDATE driver_day_overrides SET manual_time=? WHERE driver_id=? AND date=?').run('12:00', 1, day);
            else await database!.prepare('UPDATE driver_day_overrides SET declined=1 WHERE driver_id=? AND date=?').run(1, day);
            await database!.exec(migration);
          }), /check constraint|CHECK constraint/i, conflict);
          assert.equal(JSON.stringify(await database.prepare('SELECT * FROM driver_day_overrides ORDER BY driver_id,date').all()), before, 'Conflicting upgrade must roll back all changes');
          assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM bookings').get())?.count, 4);
        }
      } finally {
        await database?.close();
        if (administration) { await administration.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await administration.end(); }
        await rm(directory, { recursive: true, force: true });
      }
    });
}
