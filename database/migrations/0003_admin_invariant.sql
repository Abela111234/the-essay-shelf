CREATE TRIGGER IF NOT EXISTS preserve_last_active_administrator
BEFORE UPDATE OF role, is_active ON staff_users
WHEN OLD.role='administrator'
  AND OLD.is_active=1
  AND (NEW.role<>'administrator' OR NEW.is_active=0)
  AND (SELECT COUNT(*) FROM staff_users WHERE role='administrator' AND is_active=1) <= 1
BEGIN
  SELECT RAISE(ABORT, 'At least one active administrator must remain.');
END;

CREATE TRIGGER IF NOT EXISTS preserve_last_active_administrator_on_delete
BEFORE DELETE ON staff_users
WHEN OLD.role='administrator'
  AND OLD.is_active=1
  AND (SELECT COUNT(*) FROM staff_users WHERE role='administrator' AND is_active=1) <= 1
BEGIN
  SELECT RAISE(ABORT, 'At least one active administrator must remain.');
END;
PRAGMA user_version = 3;
