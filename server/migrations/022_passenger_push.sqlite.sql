-- Each receipt authorizes only its own browser subscriptions.
CREATE TABLE passenger_push_subscriptions (
  id TEXT PRIMARY KEY,
  booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  endpoint_hash TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth_secret TEXT NOT NULL,
  expires_at BIGINT NOT NULL,
  decision TEXT CHECK (decision IN ('confirmed','rejected')),
  due_at BIGINT,
  attempts INTEGER NOT NULL DEFAULT 0,
  lease TEXT,
  UNIQUE (booking_id, endpoint_hash)
);
CREATE INDEX passenger_push_due ON passenger_push_subscriptions(due_at,expires_at) WHERE due_at IS NOT NULL;
CREATE INDEX passenger_push_expiry ON passenger_push_subscriptions(expires_at);
CREATE INDEX public_booking_disposition ON audit_log(booking_id,id) WHERE action IN ('website.reject','delete','public.cancel','restore');
