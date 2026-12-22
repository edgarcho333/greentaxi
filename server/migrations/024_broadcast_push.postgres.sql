-- Device registry and history for admin-to-all-passengers broadcast push notifications.
CREATE TABLE IF NOT EXISTS passenger_push_devices (
  token_hash TEXT PRIMARY KEY,
  token TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'unknown' CHECK (platform IN ('ios','android','unknown')),
  locale TEXT NOT NULL DEFAULT 'ka',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS push_broadcasts (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  sent_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  removed_count INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

-- Seed with any active Expo mobile tokens already subscribed to bookings.
INSERT INTO passenger_push_devices(token_hash, token, platform, locale, updated_at)
SELECT DISTINCT endpoint_hash, endpoint, 'unknown', 'ka', to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
FROM passenger_push_subscriptions
WHERE p256dh = 'expo' AND auth_secret = 'expo'
ON CONFLICT (token_hash) DO NOTHING;
