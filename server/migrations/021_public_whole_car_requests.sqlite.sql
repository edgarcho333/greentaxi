-- Preserve child references while rebuilding the parent's type/seat CHECK.
-- foreign_keys remains enabled throughout the enclosing migration transaction.
CREATE TEMP TABLE _public_whole_car_audit_refs (id INTEGER PRIMARY KEY, booking_id INTEGER NOT NULL);
INSERT INTO _public_whole_car_audit_refs SELECT id,booking_id FROM audit_log WHERE booking_id IS NOT NULL;
UPDATE audit_log SET booking_id=NULL WHERE booking_id IS NOT NULL;
CREATE TEMP TABLE _public_whole_car_call_refs (id INTEGER PRIMARY KEY, booking_id INTEGER NOT NULL);
INSERT INTO _public_whole_car_call_refs SELECT id,booking_id FROM call_inquiries WHERE booking_id IS NOT NULL;
UPDATE call_inquiries SET booking_id=NULL WHERE booking_id IS NOT NULL;
CREATE TEMP TABLE _public_whole_car_links AS SELECT * FROM call_booking_links;
DELETE FROM call_booking_links;
CREATE TEMP TABLE _public_whole_car_sequence (seq INTEGER);
INSERT INTO _public_whole_car_sequence SELECT MAX(seq) FROM sqlite_sequence WHERE name='bookings';

CREATE TABLE bookings_public_whole_car (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT NOT NULL,
  seats INTEGER NOT NULL,
  direction TEXT NOT NULL CHECK(direction IN ('gori-tbilisi','tbilisi-gori')),
  gori_address TEXT NOT NULL, pickup_stop_id INTEGER REFERENCES stops(id), pickup_stop_name TEXT,
  didube_name TEXT NOT NULL, didube_address TEXT NOT NULL,
  requested_date TEXT NOT NULL, requested_time TEXT NOT NULL,
  assigned_date TEXT, assigned_time TEXT,
  status TEXT NOT NULL CHECK(status IN ('waiting','confirmed')),
  deleted_at TEXT, source TEXT NOT NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  booking_type TEXT NOT NULL DEFAULT 'passenger' CHECK(booking_type IN ('passenger','parcel','whole_car')),
  assigned_vehicle_key TEXT, assigned_vehicle_name TEXT,
  caller_phone TEXT, luggage INTEGER NOT NULL DEFAULT 0 CHECK(luggage IN (0,1)),
  dog INTEGER NOT NULL DEFAULT 0 CHECK(dog IN (0,1)),
  seat_preference TEXT CHECK(seat_preference IN ('front','back','middle')),
  travel_group_id TEXT,
  travel_group_order INTEGER CHECK(travel_group_order IS NULL OR travel_group_order>=0),
  CHECK((booking_type='parcel' AND seats=0 AND assigned_vehicle_key IS NULL) OR
        (booking_type='passenger' AND seats BETWEEN 1 AND 8 AND assigned_vehicle_key IS NULL) OR
        (booking_type='whole_car' AND (
          (seats BETWEEN 1 AND 8 AND assigned_vehicle_key IS NOT NULL AND assigned_vehicle_name IS NOT NULL) OR
          (source='public' AND status='waiting' AND seats=0 AND assigned_vehicle_key IS NULL AND assigned_vehicle_name IS NULL)
        ))),
  CHECK((status='waiting' AND assigned_date IS NULL AND assigned_time IS NULL) OR
        (status='confirmed' AND assigned_date IS NOT NULL AND assigned_time IS NOT NULL))
);
INSERT INTO bookings_public_whole_car (
  id,name,phone,seats,direction,gori_address,pickup_stop_id,pickup_stop_name,didube_name,didube_address,
  requested_date,requested_time,assigned_date,assigned_time,status,deleted_at,source,created_at,updated_at,
  booking_type,assigned_vehicle_key,assigned_vehicle_name,caller_phone,luggage,dog,seat_preference,
  travel_group_id,travel_group_order
)
SELECT
  id,name,phone,seats,direction,gori_address,pickup_stop_id,pickup_stop_name,didube_name,didube_address,
  requested_date,requested_time,assigned_date,assigned_time,status,deleted_at,source,created_at,updated_at,
  booking_type,assigned_vehicle_key,assigned_vehicle_name,caller_phone,luggage,dog,seat_preference,
  travel_group_id,travel_group_order
FROM bookings;
DROP TABLE bookings;
ALTER TABLE bookings_public_whole_car RENAME TO bookings;
CREATE INDEX bookings_slot ON bookings(direction,assigned_date,assigned_time);
CREATE INDEX bookings_phone ON bookings(phone);
CREATE INDEX bookings_caller_phone ON bookings(caller_phone);

-- Preserve IDs even when a previously issued AUTOINCREMENT value exceeds MAX(id).
UPDATE sqlite_sequence
SET seq=MAX(COALESCE(seq,0),COALESCE((SELECT MAX(seq) FROM _public_whole_car_sequence),0))
WHERE name='bookings';
INSERT INTO sqlite_sequence(name,seq)
SELECT seq_name.name,original.seq FROM (SELECT 'bookings' AS name) seq_name,_public_whole_car_sequence original
WHERE original.seq IS NOT NULL AND NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name='bookings');

INSERT INTO call_booking_links SELECT * FROM _public_whole_car_links;
UPDATE audit_log
SET booking_id=(SELECT booking_id FROM _public_whole_car_audit_refs WHERE id=audit_log.id)
WHERE id IN (SELECT id FROM _public_whole_car_audit_refs);
UPDATE call_inquiries
SET booking_id=(SELECT booking_id FROM _public_whole_car_call_refs WHERE id=call_inquiries.id)
WHERE id IN (SELECT id FROM _public_whole_car_call_refs);

CREATE TEMP TABLE _public_whole_car_fk_guard (violations INTEGER NOT NULL CHECK(violations=0));
INSERT INTO _public_whole_car_fk_guard SELECT COUNT(*) FROM pragma_foreign_key_check;
DROP TABLE _public_whole_car_fk_guard;
DROP TABLE _public_whole_car_audit_refs;
DROP TABLE _public_whole_car_call_refs;
DROP TABLE _public_whole_car_links;
DROP TABLE _public_whole_car_sequence;

-- WITHOUT ROWID keeps the booking primary key mandatory, with no implicit ID allocation.
CREATE TABLE public_booking_access (
  booking_id INTEGER PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE CHECK(length(token_hash)=64 AND token_hash NOT GLOB '*[^0-9a-f]*'),
  created_at TEXT NOT NULL
) WITHOUT ROWID;
