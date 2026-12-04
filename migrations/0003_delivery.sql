-- What happened to the delivery email, learned from Resend's webhooks. The recipient address is
-- still never stored: `email_id` is Resend's id for the send, and it is all the webhook needs.
-- delivery: null for link letters; 'queued' once Resend accepts the email; then 'delivered',
-- 'bounced', 'complained' (they marked it as spam) or 'failed'.
ALTER TABLE messages ADD COLUMN email_id TEXT;
ALTER TABLE messages ADD COLUMN delivery TEXT
  CHECK(delivery IS NULL OR delivery IN ('queued','delivered','bounced','complained','failed'));
CREATE INDEX idx_email_id ON messages(email_id);
