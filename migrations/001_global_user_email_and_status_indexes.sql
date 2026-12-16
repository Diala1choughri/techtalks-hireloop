BEGIN;

-- Remove the old company-specific email constraint if it exists
ALTER TABLE users
DROP CONSTRAINT IF EXISTS users_company_id_email_key;

-- Add global email uniqueness only if it does not already exist
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'users_email_key'
          AND conrelid = 'users'::regclass
    ) THEN
        ALTER TABLE users
        ADD CONSTRAINT users_email_key UNIQUE (email);
    END IF;
END $$;

-- Add indexes if they do not already exist
CREATE INDEX IF NOT EXISTS idx_jobs_company_status
ON jobs (company_id, status);

CREATE INDEX IF NOT EXISTS idx_applications_company_status
ON applications (company_id, status);

COMMIT;