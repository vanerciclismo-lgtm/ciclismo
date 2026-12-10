// Camada de acesso ao banco.
// - Com DATABASE_URL definida: usa o Neon (driver HTTP serverless, ideal para a Vercel).
// - Sem DATABASE_URL: usa PGlite (Postgres embutido em arquivo local), só para desenvolvimento.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

let impl;

export async function readSchema() {
  const sql = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
  return sql
    .split(/;\s*$/m)
    .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
    .filter(Boolean);
}

async function init() {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { neon } = await import('@neondatabase/serverless');
    const sql = neon(url);
    return {
      kind: 'neon',
      query: (text, params = []) => sql.query(text, params),
      transaction: (stmts) => sql.transaction(stmts.map(([t, p]) => sql.query(t, p || []))),
    };
  }
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    throw new Error('DATABASE_URL não configurada.');
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite(process.env.PGLITE_DIR || fileURLToPath(new URL('../.pglite', import.meta.url)));
  for (const stmt of await readSchema()) await db.exec(stmt);
  console.log('[db] usando PGlite local (defina DATABASE_URL para usar o Neon)');
  return {
    kind: 'pglite',
    query: async (text, params = []) => (await db.query(text, params)).rows,
    transaction: (stmts) =>
      db.transaction(async (tx) => {
        for (const [t, p] of stmts) await tx.query(t, p || []);
      }),
  };
}

export async function db() {
  if (!impl) impl = init().catch((e) => { impl = undefined; throw e; });
  return impl;
}
