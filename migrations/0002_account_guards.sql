-- One installation is one household. Only bootstrap can create its one admin.
CREATE UNIQUE INDEX one_owner_admin ON user(role) WHERE role = 'admin';
CREATE UNIQUE INDEX one_credential_per_user ON account(userId, providerId);
-- Every password replacement, including recovery SQL, revokes all old sessions.
CREATE TRIGGER revoke_password_sessions AFTER UPDATE OF password ON account
WHEN NEW.password IS NOT OLD.password
BEGIN
  DELETE FROM session WHERE userId = NEW.userId;
END;
CREATE TRIGGER revoke_disabled_sessions AFTER UPDATE OF banned ON user
WHEN NEW.banned = 1
BEGIN
  DELETE FROM session WHERE userId = NEW.id;
END;
-- Atomic rate limiter used before expensive password verification.
CREATE TABLE login_attempt (key TEXT PRIMARY KEY, window INTEGER NOT NULL, count INTEGER NOT NULL);
