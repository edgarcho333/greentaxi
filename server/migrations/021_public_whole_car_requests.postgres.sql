-- A public request may ask for a whole car before an operator selects its driver.
-- Confirmed bookings and all non-public sources keep the existing vehicle rule.
ALTER TABLE bookings DROP CONSTRAINT bookings_type_seats_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_type_seats_check CHECK(
  (booking_type='parcel' AND seats=0 AND assigned_vehicle_key IS NULL) OR
  (booking_type='passenger' AND seats BETWEEN 1 AND 8 AND assigned_vehicle_key IS NULL) OR
  (booking_type='whole_car' AND (
    (seats BETWEEN 1 AND 8 AND assigned_vehicle_key IS NOT NULL AND assigned_vehicle_name IS NOT NULL) OR
    (source='public' AND status='waiting' AND seats=0 AND assigned_vehicle_key IS NULL AND assigned_vehicle_name IS NULL)
  ))
);

-- Public management links use an unguessable bearer token; only its hash is stored here.
CREATE TABLE public_booking_access (
  booking_id BIGINT PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE CHECK(token_hash ~ '^[0-9a-f]{64}$'),
  created_at TEXT NOT NULL
);
