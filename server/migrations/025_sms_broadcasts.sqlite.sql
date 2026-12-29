-- Bulk SMS broadcast campaigns and per-recipient delivery log (deduplicated & resumable).
CREATE TABLE IF NOT EXISTS sms_broadcasts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  content TEXT NOT NULL,
  smsno INTEGER NOT NULL DEFAULT 2 CHECK (smsno IN (1, 2)),
  audience TEXT NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'ordered', 'recent30')),
  total_recipients INTEGER NOT NULL DEFAULT 0,
  sent_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  sms_units INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'paused', 'completed', 'failed')),
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS sms_broadcast_recipients (
  campaign_id INTEGER NOT NULL REFERENCES sms_broadcasts(id) ON DELETE CASCADE,
  phone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
  message_id TEXT,
  qnt INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  sent_at TEXT,
  PRIMARY KEY (campaign_id, phone)
);

CREATE INDEX IF NOT EXISTS sms_broadcast_recipients_pending
  ON sms_broadcast_recipients(campaign_id, status, phone);
