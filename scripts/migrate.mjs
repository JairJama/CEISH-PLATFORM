import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import pg from 'pg';

const migrationsDirectory = path.resolve('database/migrations');
const files = (await readdir(migrationsDirectory))
  .filter((file) => file.endsWith('.sql'))
  .sort();

const client = new pg.Client({
  host: process.env.DATABASE_HOST ?? 'localhost',
  port: Number(process.env.DATABASE_PORT ?? 5432),
  database: process.env.DATABASE_NAME ?? 'ceish_db',
  user: process.env.DATABASE_USER ?? 'ceish_user',
  password: process.env.DATABASE_PASSWORD ?? 'ceish_pass',
});

await client.connect();
try {
  // Registro de migraciones aplicadas: una migración que elimina columnas deja
  // de poder reaplicarse sobre el esquema nuevo, así que cada archivo corre una
  // sola vez. Las bases creadas desde database/schema.sql ya traen el registro
  // completo y no reaplican nada.
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename   TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const { rows } = await client.query('SELECT filename FROM schema_migrations');
  const applied = new Set(rows.map((row) => row.filename));

  for (const file of files) {
    if (applied.has(file)) {
      console.log(`Omitida (ya aplicada): ${file}`);
      continue;
    }

    const sql = await readFile(path.join(migrationsDirectory, file), 'utf8');
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query(
        'INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING',
        [file],
      );
      await client.query('COMMIT');
      console.log(`Aplicada: ${file}`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  }
} finally {
  await client.end();
}
