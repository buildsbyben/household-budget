-- Bound expired-attempt cleanup work without changing authentication or retention.
CREATE INDEX login_attempt_window_idx ON login_attempt(window);
