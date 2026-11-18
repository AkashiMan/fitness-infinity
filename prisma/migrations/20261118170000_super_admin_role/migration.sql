-- Add the value in its own migration. PostgreSQL cannot use a new enum
-- value in the same transaction that adds it, and Prisma runs each file
-- in one transaction. The next migration creates the tables.
ALTER TYPE "Role" ADD VALUE 'super_admin';
