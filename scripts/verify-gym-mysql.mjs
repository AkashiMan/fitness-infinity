import { assertGoDaddyMysql, compareDatabases, connectMysql, loadEnv, mysqlUrl, publicHost, readSupabase, redact } from "./gym-mysql.mjs";

loadEnv();

try {
  assertGoDaddyMysql();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(2);
}

try {
  const snapshot = await readSupabase();
  const conn = await connectMysql();
  try {
    await conn.query("SELECT 1 AS ok");
    const report = await compareDatabases(conn, snapshot);
    for (const row of report.counts) console.log(`${row.table}: supabase ${row.source}, mysql ${row.dest}`);
    console.log(`MySQL ${publicHost(mysqlUrl(), "3306")} query ok. Supabase ${publicHost(process.env.DIRECT_URL || process.env.SUPABASE_DATABASE_URL || process.env.DATABASE_URL || "", "5432")} was read only.`);
    if (!report.ok) {
      for (const problem of report.problems) console.error(problem);
      process.exitCode = 1;
    } else {
      console.log("Counts, foreign keys, attendance dates, and payment, membership, and booking ids match. Production was not switched.");
    }
  } finally {
    await conn.end();
  }
} catch (error) {
  console.error(redact(error instanceof Error ? error.stack || error.message : error));
  process.exit(1);
}
