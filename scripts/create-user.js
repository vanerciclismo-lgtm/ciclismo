// Cria ou atualiza um usuário com acesso ao painel.
// Uso: npm run user:create -- email@exemplo.com "Nome" "senha-forte"
import { db } from '../server/db.js';
import { hashPassword } from '../server/auth.js';

const [email, nome, senha] = process.argv.slice(2);
if (!email || !nome || !senha) {
  console.error('Uso: npm run user:create -- email "Nome" "senha"');
  process.exit(1);
}
if (senha.length < 8) {
  console.error('A senha precisa ter pelo menos 8 caracteres.');
  process.exit(1);
}
const d = await db();
await d.query(
  `INSERT INTO usuarios (email, nome, senha_hash) VALUES ($1,$2,$3)
   ON CONFLICT (email) DO UPDATE SET nome = excluded.nome, senha_hash = excluded.senha_hash, trocar_senha = true`,
  [email.trim().toLowerCase(), nome.trim(), await hashPassword(senha)],
);
console.log(`Usuário ${email} pronto (${d.kind}).`);
