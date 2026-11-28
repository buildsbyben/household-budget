-- Preserve established accounts; only newly provisioned members require onboarding.
ALTER TABLE user ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0 CHECK(must_change_password IN (0,1));
CREATE TRIGGER onboard_new_member AFTER INSERT ON user
WHEN NEW.role = 'user'
BEGIN
  UPDATE user SET must_change_password = 1 WHERE id = NEW.id;
END;
-- Better Auth verifies the current password before a self-service replacement.
-- Finish onboarding atomically with replacement and existing session revocation.
-- Admin resets re-arm the flag in the same transactional batch as the replacement.
CREATE TRIGGER complete_member_password_change AFTER UPDATE OF password ON account
WHEN NEW.providerId = 'credential' AND NEW.password IS NOT OLD.password
BEGIN
  UPDATE user SET must_change_password = 0 WHERE id = NEW.userId AND role = 'user';
END;
