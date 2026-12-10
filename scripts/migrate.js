// Cria/atualiza as tabelas no banco (Neon se DATABASE_URL estiver definida).
import { db, readSchema } from '../server/db.js';

const d = await db();
if (d.kind === 'neon') for (const stmt of await readSchema()) await d.query(stmt);
console.log(`Esquema aplicado (${d.kind}).`);
