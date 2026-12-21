-- Departure reminders for native app devices. remind_at is when the next
-- reminder is due, set whenever staff confirm, move, delete or restore a trip.
-- reminded_for is the departure ("YYYY-MM-DD HH:MM") the sent stage refers to.
ALTER TABLE passenger_push_subscriptions ADD COLUMN remind_at BIGINT;
ALTER TABLE passenger_push_subscriptions ADD COLUMN reminder_stage INTEGER NOT NULL DEFAULT 0;
ALTER TABLE passenger_push_subscriptions ADD COLUMN reminded_for TEXT;
ALTER TABLE passenger_push_subscriptions ADD COLUMN reminder_lease TEXT;
CREATE INDEX passenger_push_reminders ON passenger_push_subscriptions(remind_at,expires_at) WHERE remind_at IS NOT NULL;
