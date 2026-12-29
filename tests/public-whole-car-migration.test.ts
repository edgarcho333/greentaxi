import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Pool } from 'pg';
import { createDatabase, postgresPoolOptions, postgresSql, type Database } from '../server/database.js';

for (const dialect of ['sqlite', 'postgres'] as const) {
  test(`${dialect} pending public whole-car upgrade preserves every row, reference, group and issued booking ID`,
    { skip: dialect === 'postgres' && !process.env.TEST_DATABASE_URL }, async () => {
      const directory = await mkdtemp(join(tmpdir(), 'greentaxi-public-whole-car-upgrade-'));
      const dbPath = join(directory, 'version20.sqlite');
      const schema = `public_car_${randomUUID().replaceAll('-', '')}`;
      let administration: Pool | undefined, stored: Pool | undefined;
      let sqlite: import('node:sqlite').DatabaseSync | undefined;
      let databaseUrl = '';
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
          sqlite = new DatabaseSync(dbPath); sqlite.exec('PRAGMA foreign_keys=ON');
        }
        const exec = async (sql: string) => { if (stored) await stored.query(sql); else sqlite!.exec(sql); };
        const run = async (sql: string, ...values: (string | number | null)[]) => {
          if (stored) await stored.query(postgresSql(sql, false), values); else sqlite!.prepare(sql).run(...values);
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
        const migrations = (await readdir(new URL('../server/migrations/', import.meta.url)))
          .filter(name => new RegExp(`^\\d+_.+\\.${dialect}\\.sql$`).test(name) && Number(name.split('_')[0]) <= 20).sort();
        assert.equal(migrations.length, 20);
        for (const name of migrations) {
          const sql = await readFile(new URL(`../server/migrations/${name}`, import.meta.url), 'utf8');
          await exec(sql);
          await run('INSERT INTO schema_versions(version,name,checksum,applied_at) VALUES (?,?,?,?)',
            Number(name.split('_')[0]), name, createHash('sha256').update(sql).digest('hex'), '2030-01-01T00:00:00.000Z');
        }
        const stamp = '2030-01-01T00:00:00.000Z';
        await run('INSERT INTO users(id,login,name,password_hash,created_at) VALUES (?,?,?,?,?)', 901, 'stored-staff', 'Stored staff', 'synthetic-password-hash', stamp);
        await run('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES (?,?,?)', 'synthetic-staff-session', 901, 1893456000000);
        await run("UPDATE settings SET value=? WHERE key='didubeAddress'", 'Preserved live terminal');
        await run('INSERT INTO driver_accounts(driver_id,login,password_hash,active,created_at,updated_at,phone) VALUES (?,?,?,?,?,?,?)',
          1, 'stored-driver', 'synthetic-driver-hash', 1, stamp, stamp, '555771001');
        await run('INSERT INTO driver_sessions(token_hash,driver_id,expires_at) VALUES (?,?,?)', 'a'.repeat(64), 1, 1893456000000);
        await run('INSERT INTO call_devices(id,name,token_hash,active,created_at,last_seen_at) VALUES (?,?,?,?,?,?)',
          902, 'Stored receiver', 'synthetic-pairing-hash', 1, stamp, stamp);
        const columns = 'id,name,phone,seats,direction,gori_address,didube_name,didube_address,requested_date,requested_time,assigned_date,assigned_time,status,source,created_at,updated_at,booking_type,assigned_vehicle_key,assigned_vehicle_name,caller_phone,luggage,dog,seat_preference,travel_group_id,travel_group_order,deleted_at';
        const addStored = async (id: number, type: 'passenger' | 'parcel' | 'whole_car', source: string, waiting = false) => {
          await run(`INSERT INTO bookings(${columns}) VALUES (${Array(26).fill('?').join(',')})`,
            id, `Stored passenger ${id}`, '555771002', type === 'parcel' ? 0 : type === 'whole_car' ? 7 : 2,
            id === 906 ? 'tbilisi-gori' : 'gori-tbilisi', `Stored house ${id}`, 'Stored Didube', 'Stored terminal',
            '2030-01-02', '08:30', waiting ? null : '2030-01-02', waiting ? null : '08:30', waiting ? 'waiting' : 'confirmed', source,
            stamp, stamp, type, type === 'whole_car' ? 'roster:1' : null, type === 'whole_car' ? 'Stored car' : null,
            '555771003', 1, 1, type === 'passenger' ? 'back' : null, id <= 904 ? 'stored-travel-group' : null,
            id <= 904 ? id - 903 : null, id === 906 ? '2030-01-01T01:00:00.000Z' : null);
        };
        await addStored(903, 'passenger', 'android'); await addStored(904, 'parcel', 'android');
        await addStored(905, 'whole_car', 'employee'); await addStored(906, 'passenger', 'employee');
        await addStored(907, 'passenger', 'public', true); await addStored(908, 'whole_car', 'public', true);
        await run(`INSERT INTO call_inquiries(id,device_id,event_id,request_hash,phone,occurred_at,duration_seconds,created_at,booking_id,phase,answered_hash,legacy_hash,call_status,ringing_hash)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, 909, 902, 'stored-call', 'immutable-completed-hash', '555771003', stamp, 72, stamp,
          903, 'completed', 'immutable-answered-hash', 0, 'completed', 'immutable-ringing-hash');
        for (const id of [903, 904]) await run('INSERT INTO call_booking_links(call_id,booking_id) VALUES (?,?)', 909, id);
        await run('INSERT INTO audit_log(id,user_id,booking_id,action,details,created_at) VALUES (?,?,?,?,?,?)',
          910, 901, 903, 'stored-audit', '{"preserve":"exact bytes"}', stamp);
        await run('INSERT INTO idempotency(scope,key,request_hash,status,response,created_at) VALUES (?,?,?,?,?,?)',
          'employee-booking-group:901', 'stored-receipt', 'immutable-request-hash', 201,
          '{ "bookings": [{"id":903,"createdAt":"2030-01-01T00:00:00.000Z"},{"id":904,"createdAt":"2030-01-01T00:00:00.000Z"}] }', 1893456000000);
        await run('INSERT INTO call_device_heartbeats(device_id,received_at,app_version,android_version,monitoring,pending_count,oldest_pending_at,last_error) VALUES (?,?,?,?,?,?,?,?)',
          902, stamp, '0.3.2', '15', 1, 1, stamp, 'network');
        if (stored) await exec("SELECT setval(pg_get_serial_sequence('bookings','id'),2000,true)");
        else await exec("UPDATE sqlite_sequence SET seq=2000 WHERE name='bookings'");

        const tableQuery = dialect === 'postgres'
          ? "SELECT table_name AS name FROM information_schema.tables WHERE table_schema=current_schema() AND table_type='BASE TABLE' ORDER BY table_name"
          : "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name";
        const tables = (await rows(tableQuery)).map(row => String(row.name));
        const query = (table: string) => `SELECT * FROM ${table}${table === 'schema_versions' ? ' WHERE version<=20' : ''} ORDER BY 1,2`;
        const snapshots = new Map<string, string>();
        for (const table of tables) snapshots.set(table, JSON.stringify(await rows(query(table))));
        const indexQuery = dialect === 'postgres'
          ? "SELECT indexname AS name,indexdef AS definition FROM pg_indexes WHERE schemaname=current_schema() AND tablename='bookings' ORDER BY indexname"
          : "SELECT name,sql AS definition FROM sqlite_schema WHERE type='index' AND tbl_name='bookings' ORDER BY name";
        const indexes = JSON.stringify(await rows(indexQuery));
        sqlite?.close(); sqlite = undefined;
        for (let pass = 0; pass < 2; pass++) {
          database = await createDatabase({ dbPath, databaseUrl, production: false });
          assert.equal((await database.prepare('SELECT MAX(version) AS version FROM schema_versions').get())?.version, 25);
          for (const [table, snapshot] of snapshots) assert.equal(JSON.stringify(await database.prepare(query(table)).all()), snapshot, `${table}: existing data changed`);
          assert.deepEqual((await database.prepare(tableQuery).all()).map(row => row.name), [...tables, 'public_booking_access', 'passenger_push_subscriptions', 'passenger_push_devices', 'push_broadcasts', 'sms_broadcasts', 'sms_broadcast_recipients'].sort());
          assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM public_booking_access').get())?.count, 0, 'Old bookings must not receive invented management capabilities');
          assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM passenger_push_subscriptions').get())?.count, 0, 'Push requires explicit opt-in');
          assert.equal(JSON.stringify(await database.prepare(indexQuery).all()), indexes, 'Booking indexes changed');
          if (dialect === 'sqlite') {
            assert.equal((await database.prepare('PRAGMA foreign_keys').get())?.foreign_keys, 1);
            assert.deepEqual(await database.prepare('PRAGMA foreign_key_check').all(), []);
          }
          await database.close(); database = undefined;
        }
        database = await createDatabase({ dbPath, databaseUrl, production: false });
        const insert = async (overrides: Record<string, unknown> = {}) => {
          const values: Record<string, unknown> = { name: '', phone: '555771004', seats: 0, direction: 'gori-tbilisi', gori_address: 'New public address',
            didube_name: 'Didube', didube_address: 'Terminal', requested_date: '2030-01-02', requested_time: '09:30',
            assigned_date: null, assigned_time: null, status: 'waiting', source: 'public', created_at: stamp, updated_at: stamp,
            booking_type: 'whole_car', assigned_vehicle_key: null, assigned_vehicle_name: null, ...overrides };
          return database!.prepare(`INSERT INTO bookings(${Object.keys(values).join(',')}) VALUES (${Object.keys(values).map(() => '?').join(',')})`).run(...Object.values(values));
        };
        const pending = await insert(); assert.equal(pending.lastInsertRowid, 2001, 'Migration must retain previously issued IDs');
        for (const overrides of [
          { status: 'confirmed', assigned_date: '2030-01-02', assigned_time: '09:30' },
          { source: 'employee' }, { source: 'android' }, { seats: 1 },
          { assigned_vehicle_key: 'roster:1' }, { assigned_vehicle_name: 'Partial car' },
          { assigned_vehicle_key: 'roster:1', assigned_vehicle_name: 'Car', seats: 0 },
          { booking_type: 'passenger' }, { booking_type: 'parcel', seats: 1 },
        ]) await assert.rejects(insert(overrides), /check constraint/i);
        await database.prepare(`UPDATE bookings SET assigned_vehicle_key=?,assigned_vehicle_name=?,seats=7,status='confirmed',assigned_date=?,assigned_time=? WHERE id=?`)
          .run('roster:1', 'Selected actual car', '2030-01-02', '09:30', pending.lastInsertRowid);
        await assert.rejects(database.prepare('UPDATE bookings SET assigned_vehicle_key=NULL WHERE id=?').run(pending.lastInsertRowid), /check constraint/i);
        assert.deepEqual({ ...await database.prepare('SELECT seats,status,assigned_vehicle_key FROM bookings WHERE id=?').get(pending.lastInsertRowid) },
          { seats: 7, status: 'confirmed', assigned_vehicle_key: 'roster:1' });
        await database.prepare('INSERT INTO public_booking_access(booking_id,token_hash,created_at) VALUES (?,?,?)').run(pending.lastInsertRowid, 'a'.repeat(64), stamp);
        await assert.rejects(database.prepare('INSERT INTO public_booking_access(booking_id,token_hash,created_at) VALUES (?,?,?)').run(pending.lastInsertRowid, 'b'.repeat(64), stamp), /unique|duplicate/i);
        await assert.rejects(database.prepare('INSERT INTO public_booking_access(booking_id,token_hash,created_at) VALUES (?,?,?)').run(907, 'a'.repeat(64), stamp), /unique|duplicate/i);
        await assert.rejects(database.prepare('INSERT INTO public_booking_access(booking_id,token_hash,created_at) VALUES (?,?,?)').run(999999, 'b'.repeat(64), stamp), /foreign key/i);
        for (const hash of ['short', 'A'.repeat(64), 'g'.repeat(64), 'gtbooking_plaintext-capability']) {
          await assert.rejects(database.prepare('INSERT INTO public_booking_access(booking_id,token_hash,created_at) VALUES (?,?,?)').run(907, hash, stamp), /check constraint/i);
        }
        await assert.rejects(database.prepare('INSERT INTO public_booking_access(booking_id,token_hash,created_at) VALUES (?,?,?)').run(null, 'b'.repeat(64), stamp), /not.null/i);
        // A reversible cancellation retains access; a physical parent deletion cannot leave an orphan token.
        await database.prepare('UPDATE bookings SET deleted_at=? WHERE id=?').run(stamp, pending.lastInsertRowid);
        assert.equal((await database.prepare('SELECT token_hash FROM public_booking_access WHERE booking_id=?').get(pending.lastInsertRowid))?.token_hash, 'a'.repeat(64));
        await database.prepare('DELETE FROM bookings WHERE id=?').run(pending.lastInsertRowid);
        assert.equal((await database.prepare('SELECT COUNT(*) AS count FROM public_booking_access').get())?.count, 0);
        await assert.rejects(database.prepare('DELETE FROM bookings WHERE id=?').run(903), /foreign key/i);
        await assert.rejects(database.prepare('UPDATE call_booking_links SET booking_id=? WHERE call_id=? AND booking_id=?').run(999999, 909, 903), /foreign key/i);
      } finally {
        await database?.close(); sqlite?.close(); await stored?.end();
        if (administration) { await administration.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await administration.end(); }
        await rm(directory, { recursive: true, force: true });
      }
    });
}
