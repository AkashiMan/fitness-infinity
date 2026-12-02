// Copies the 28 gym tables only. Accounts, password hashes, and file bytes are handled by
// scripts/complete-mysql-migration.mjs. This file is not the complete migration.
import { assertGoDaddyMysql, copySnapshot, connectMysql, dumpSupabase, ensureMysqlSchema, loadEnv, mysqlUrl, publicHost, readSupabase, redact, writeLocalBackup } from "./gym-mysql.mjs";

loadEnv();

try {
  assertGoDaddyMysql();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  console.error("The hosted database connection is missing. Airo injects DB_HOST, DB_PORT, DB_NAME, DB_USER, and DB_PASSWORD. MYSQL_DATABASE_URL can be set instead. Neither is stored in the repo.");
  process.exit(2);
}

try {
  console.log(`Connecting to MySQL at ${publicHost(mysqlUrl(), "3306")}`);
  const conn = await connectMysql();
  try {
    const schema = await ensureMysqlSchema(conn);
    const existing = await conn.query("SELECT COUNT(*) AS n FROM profiles");
    if (Number(existing[0].n) > 0) {
      console.log("MySQL already has gym profiles. Leaving those rows unchanged.");
    } else {
      console.log(schema === "created" ? "Created the empty MySQL tables." : "MySQL tables already exist. Copying the gym rows.");
      console.log(`Reading Supabase at ${publicHost(process.env.DIRECT_URL || process.env.SUPABASE_DATABASE_URL || process.env.DATABASE_URL || "", "5432")}`);
      const snapshot = await readSupabase();
      try {
        const backup = writeLocalBackup(snapshot);
        console.log(`Saved a gym snapshot outside the repo (${backup.bytes} bytes). Supabase rows were not changed.`);
      } catch {
        console.log("A snapshot file was not written. Supabase rows were not changed.");
      }
      const dump = dumpSupabase();
      if (dump.ok) console.log(`Saved a pg_dump outside the repo (${dump.bytes} bytes).`);
      else console.log(`pg_dump was not created: ${dump.reason}. The Supabase database itself is unchanged.`);
      const report = await copySnapshot(conn, snapshot);
      for (const row of report.counts) console.log(`${row.table}: supabase ${row.source}, mysql ${row.dest}`);
      if (!report.ok) {
        console.error("Copy was rolled back.");
        for (const problem of report.problems) console.error(problem);
        process.exitCode = 1;
      } else {
        console.log("MySQL SELECT 1, counts, foreign keys, attendance dates, and payment, membership, and booking ids match.");
      }
    }
  } finally {
    await conn.end();
  }
} catch (error) {
  console.error(redact(error instanceof Error ? error.stack || error.message : error));
  process.exit(1);
}
