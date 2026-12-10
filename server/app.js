// API da FB Cycling. Roda na Vercel (api/index.js) e localmente (dev.js).
import express from 'express';
import { db } from './db.js';
import { hashPassword, verifyPassword, makeToken, readToken, getCookie, setSessionCookie } from './auth.js';
import { enviarEmail } from './email.js';
import { randomBytes, createHash } from 'node:crypto';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '6mb' }));

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (m) => { throw new HttpError(400, m); };

// ---------- validação ----------
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const idParam = (req) => { if (!UUID.test(req.params.id)) throw new HttpError(404, 'Não encontrado.'); return req.params.id; };

const CATS = {
  in: ['Salário', 'Patrocínio', 'Premiação', 'Outros'],
  out: ['Moradia', 'Alimentação', 'Equipamento', 'Viagem', 'Inscrição', 'Saúde', 'Impostos', 'Outros'],
};
const MODS = ['Estrada', 'MTB', 'Contrarrelógio', 'Gran Fondo', 'Outra'];
const STATUS = ['Planejada', 'Inscrito', 'Concluída'];
const TT = ['Endurance/Base', 'Intervalado', 'Limiar', 'Força', 'Recuperação', 'Prova'];
const FILE_MIMES = [
  'application/pdf', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/png', 'image/jpeg', 'image/webp', 'image/heic',
];
const MAX_FILE = 3 * 1024 * 1024; // 3 MB (limite de corpo da Vercel é 4,5 MB)

function lanc(b) {
  if (!['pf', 'pj'].includes(b.escopo)) bad('Escopo inválido.');
  if (!isDate(b.date)) bad('Data inválida.');
  if (!['in', 'out'].includes(b.type)) bad('Tipo inválido.');
  const val = Math.round(Number(b.val) * 100) / 100;
  if (!(val > 0) || val > 1e10) bad('Valor inválido.');
  const cat = CATS[b.type].includes(b.cat) ? b.cat : 'Outros';
  return [b.escopo, b.date, b.type, cat, str(b.desc), val];
}
function prova(b) {
  if (!isDate(b.date)) bad('Data inválida.');
  const name = str(b.name); if (!name) bad('Informe o nome da prova.');
  return [b.date, name, str(b.city), MODS.includes(b.mod) ? b.mod : 'Outra', STATUS.includes(b.status) ? b.status : 'Planejada'];
}
function treino(b) {
  if (!isDate(b.date)) bad('Data inválida.');
  const min = Math.round(Number(b.min));
  if (!(min > 0) || min > 100000) bad('Duração inválida.');
  const km = Math.max(0, Math.min(Number(b.km) || 0, 100000));
  const rpe = Math.max(0, Math.min(Math.round(Number(b.rpe) || 0), 10));
  return [b.date, TT.includes(b.type) ? b.type : str(b.type, 60) || 'Outro', min, km, rpe];
}
function patro(b) {
  const name = str(b.name); if (!name) bad('Informe o nome.');
  const monthly = Math.round(Number(b.monthly) * 100) / 100;
  if (!(monthly >= 0) || monthly > 1e10) bad('Valor mensal inválido.');
  return [name, String(b.whats ?? '').replace(/\D/g, '').slice(0, 15), monthly];
}

// ---------- SQL ----------
const SEL_LANC = `SELECT id, escopo, data::text AS date, tipo AS type, categoria AS cat, descricao AS "desc", valor::float8 AS val FROM lancamentos`;
const SEL_SP = `SELECT p.id, p.nome AS name, p.whatsapp AS whats, p.valor_mensal::float8 AS monthly,
  (SELECT json_object_agg(a.tipo, json_build_object('name', a.nome, 'size', a.tamanho)) FROM arquivos a WHERE a.patrocinador_id = p.id) AS files
  FROM patrocinadores p`;
const SEL_RC = `SELECT id, data::text AS date, nome AS name, cidade AS city, modalidade AS mod, status FROM provas`;
const SEL_TR = `SELECT id, data::text AS date, tipo AS type, duracao_min AS min, distancia_km::float8 AS km, esforco AS rpe FROM treinos`;
const INS_LANC = `INSERT INTO lancamentos (escopo, data, tipo, categoria, descricao, valor) VALUES ($1,$2,$3,$4,$5,$6)`;
const INS_RC = `INSERT INTO provas (data, nome, cidade, modalidade, status) VALUES ($1,$2,$3,$4,$5)`;
const INS_TR = `INSERT INTO treinos (data, tipo, duracao_min, distancia_km, esforco) VALUES ($1,$2,$3,$4,$5)`;
const INS_SP = `INSERT INTO patrocinadores (nome, whatsapp, valor_mensal) VALUES ($1,$2,$3)`;

const spOut = (r) => ({ id: r.id, name: r.name, whats: r.whats, monthly: r.monthly, contract: r.files?.contract || null, proposal: r.files?.proposal || null });
const one = async (text, params) => (await (await db()).query(text, params))[0];

// ---------- rotas públicas ----------
app.get('/api/health', async (_req, res) => {
  await (await db()).query('SELECT 1');
  res.json({ ok: true });
});

app.post('/api/login', async (req, res) => {
  const email = str(req.body?.email).toLowerCase();
  const senha = String(req.body?.senha ?? '');
  const u = email && await one('SELECT id, nome, senha_hash, trocar_senha FROM usuarios WHERE email = $1', [email]);
  if (!u || !(await verifyPassword(senha, u.senha_hash))) {
    await new Promise((r) => setTimeout(r, 400));
    throw new HttpError(401, 'E-mail ou senha incorretos.');
  }
  setSessionCookie(req, res, makeToken(u));
  res.json({ nome: u.nome, trocarSenha: !!u.trocar_senha });
});

app.post('/api/logout', (req, res) => {
  setSessionCookie(req, res, '');
  res.json({ ok: true });
});

// ---------- esqueci minha senha ----------
const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const appUrl = (req) => (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
const MSG_ESQUECI = 'Se este e-mail estiver cadastrado, enviamos um link para criar uma nova senha. Confira também o spam.';

app.post('/api/esqueci', async (req, res) => {
  if (req.get('x-requested-with') !== 'fetch') throw new HttpError(403, 'Requisição recusada.');
  const email = str(req.body?.email).toLowerCase();
  const u = email && await one('SELECT id, nome, email FROM usuarios WHERE email = $1', [email]);
  if (u) {
    // no máximo 3 pedidos por hora para o mesmo usuário
    const { n } = await one(`SELECT count(*)::int AS n FROM redefinicoes_senha WHERE usuario_id = $1 AND criado_em > now() - interval '1 hour'`, [u.id]);
    if (n < 3) {
      const token = randomBytes(32).toString('base64url');
      await (await db()).query(
        `INSERT INTO redefinicoes_senha (usuario_id, token_hash, expira_em) VALUES ($1, $2, now() + interval '1 hour')`,
        [u.id, sha256(token)],
      );
      const link = `${appUrl(req)}/#redefinir=${token}`;
      try {
        await enviarEmail({
          para: u.email,
          assunto: 'FB Cycling — criar nova senha',
          texto: `Olá, ${u.nome}!\n\nRecebemos um pedido para criar uma nova senha no painel FB Cycling.\nAbra o link abaixo (vale por 1 hora e só pode ser usado uma vez):\n\n${link}\n\nSe não foi você, ignore este e-mail: sua senha atual continua valendo.`,
          html: `<p>Olá, ${u.nome.replace(/[<>&]/g, '')}!</p><p>Recebemos um pedido para criar uma nova senha no painel <b>FB Cycling</b>.</p><p><a href="${link}" style="display:inline-block;padding:10px 16px;background:#0a6cff;color:#fff;border-radius:8px;text-decoration:none;font-weight:600">Criar nova senha</a></p><p style="color:#666;font-size:13px">O link vale por 1 hora e só pode ser usado uma vez. Se não foi você, ignore este e-mail: sua senha atual continua valendo.</p>`,
        });
      } catch (e) {
        console.error('Falha ao enviar e-mail de redefinição:', e.message);
        throw new HttpError(502, 'Não foi possível enviar o e-mail agora. Tente de novo em alguns minutos.');
      }
    }
  } else {
    await new Promise((r) => setTimeout(r, 300));
  }
  res.json({ ok: true, mensagem: MSG_ESQUECI });
});

app.post('/api/redefinir', async (req, res) => {
  if (req.get('x-requested-with') !== 'fetch') throw new HttpError(403, 'Requisição recusada.');
  const token = String(req.body?.token ?? '');
  const nova = String(req.body?.nova ?? '');
  if (nova.length < 8) bad('A nova senha precisa ter pelo menos 8 caracteres.');
  if (nova.length > 200) bad('Senha longa demais.');
  const r = token && await one(
    `SELECT r.id, u.id AS uid, u.nome FROM redefinicoes_senha r JOIN usuarios u ON u.id = r.usuario_id
     WHERE r.token_hash = $1 AND r.usado_em IS NULL AND r.expira_em > now()`,
    [sha256(token)],
  );
  if (!r) bad('Link inválido ou expirado. Peça um novo em "Esqueci minha senha".');
  await (await db()).transaction([
    ['UPDATE usuarios SET senha_hash = $1, trocar_senha = false WHERE id = $2', [await hashPassword(nova), r.uid]],
    ['UPDATE redefinicoes_senha SET usado_em = now() WHERE usuario_id = $1 AND usado_em IS NULL', [r.uid]],
  ]);
  setSessionCookie(req, res, makeToken({ id: r.uid, nome: r.nome, trocar_senha: false }));
  res.json({ nome: r.nome });
});

// ---------- autenticação + proteção CSRF ----------
app.use('/api', (req, res, next) => {
  if (req.method !== 'GET' && req.get('x-requested-with') !== 'fetch') throw new HttpError(403, 'Requisição recusada.');
  const s = readToken(getCookie(req));
  if (!s) throw new HttpError(401, 'Faça login.');
  req.user = s;
  // Enquanto a senha inicial não for trocada, só libera consultar a sessão e trocar a senha
  if (s.tr && !['/me', '/senha'].includes(req.path)) {
    return res.status(403).json({ erro: 'Troque sua senha para continuar.', trocarSenha: true });
  }
  next();
});

app.get('/api/me', (req, res) => res.json({ nome: req.user.nome, trocarSenha: !!req.user.tr }));

app.post('/api/senha', async (req, res) => {
  const atual = String(req.body?.atual ?? '');
  const nova = String(req.body?.nova ?? '');
  if (nova.length < 8) bad('A nova senha precisa ter pelo menos 8 caracteres.');
  if (nova.length > 200) bad('Senha longa demais.');
  if (nova === atual) bad('A nova senha precisa ser diferente da atual.');
  const u = await one('SELECT id, nome, senha_hash FROM usuarios WHERE id = $1', [req.user.uid]);
  if (!u) throw new HttpError(401, 'Faça login.');
  if (!(await verifyPassword(atual, u.senha_hash))) {
    await new Promise((r) => setTimeout(r, 400));
    bad('Senha atual incorreta.');
  }
  await (await db()).query('UPDATE usuarios SET senha_hash = $1, trocar_senha = false WHERE id = $2', [await hashPassword(nova), u.id]);
  setSessionCookie(req, res, makeToken({ ...u, trocar_senha: false }));
  res.json({ ok: true });
});

app.get('/api/dados', async (_req, res) => {
  const d = await db();
  const [l, sp, rc, tr] = await Promise.all([
    d.query(`${SEL_LANC} ORDER BY data DESC, criado_em DESC`),
    d.query(`${SEL_SP} ORDER BY p.criado_em`),
    d.query(`${SEL_RC} ORDER BY data`),
    d.query(`${SEL_TR} ORDER BY data DESC, criado_em DESC`),
  ]);
  const strip = ({ escopo, ...x }) => x;
  res.json({
    pf: l.filter((x) => x.escopo === 'pf').map(strip),
    pj: l.filter((x) => x.escopo === 'pj').map(strip),
    sp: sp.map(spOut),
    rc,
    tr,
  });
});

// Lançamentos
app.post('/api/lancamentos', async (req, res) => {
  const r = await one(`${INS_LANC} RETURNING id, data::text AS date, tipo AS type, categoria AS cat, descricao AS "desc", valor::float8 AS val`, lanc(req.body || {}));
  res.status(201).json(r);
});
app.delete('/api/lancamentos/:id', async (req, res) => {
  await (await db()).query('DELETE FROM lancamentos WHERE id = $1', [idParam(req)]);
  res.status(204).end();
});

// Patrocinadores
app.post('/api/patrocinadores', async (req, res) => {
  const r = await one(`${INS_SP} RETURNING id, nome AS name, whatsapp AS whats, valor_mensal::float8 AS monthly`, patro(req.body || {}));
  res.status(201).json({ ...r, contract: null, proposal: null });
});
app.delete('/api/patrocinadores/:id', async (req, res) => {
  await (await db()).query('DELETE FROM patrocinadores WHERE id = $1', [idParam(req)]);
  res.status(204).end();
});
app.put('/api/patrocinadores/:id/arquivos/:tipo', async (req, res) => {
  const id = idParam(req), tipo = req.params.tipo;
  if (!['contract', 'proposal'].includes(tipo)) throw new HttpError(404, 'Não encontrado.');
  const { name, mime, data } = req.body || {};
  if (typeof data !== 'string' || !data) bad('Arquivo vazio.');
  if (!FILE_MIMES.includes(mime)) bad('Tipo de arquivo não permitido.');
  if (tipo === 'proposal' && mime !== 'application/pdf') bad('A proposta deve ser PDF.');
  const size = Buffer.from(data, 'base64').length;
  if (!size || size > MAX_FILE) bad('Arquivo acima de 3 MB.');
  const nome = str(name, 150) || 'arquivo';
  const exists = await one('SELECT 1 AS ok FROM patrocinadores WHERE id = $1', [id]);
  if (!exists) throw new HttpError(404, 'Patrocinador não encontrado.');
  await (await db()).query(
    `INSERT INTO arquivos (patrocinador_id, tipo, nome, mime, tamanho, conteudo) VALUES ($1,$2,$3,$4,$5, decode($6,'base64'))
     ON CONFLICT (patrocinador_id, tipo) DO UPDATE SET nome = excluded.nome, mime = excluded.mime, tamanho = excluded.tamanho, conteudo = excluded.conteudo, criado_em = now()`,
    [id, tipo, nome, mime, size, data],
  );
  res.json({ name: nome, size });
});
app.get('/api/patrocinadores/:id/arquivos/:tipo', async (req, res) => {
  const id = idParam(req);
  const f = await one(`SELECT nome, mime, encode(conteudo, 'base64') AS b64 FROM arquivos WHERE patrocinador_id = $1 AND tipo = $2`, [id, req.params.tipo]);
  if (!f) throw new HttpError(404, 'Arquivo não encontrado.');
  const buf = Buffer.from(f.b64, 'base64');
  res.setHeader('Content-Type', f.mime);
  res.setHeader('Content-Length', buf.length);
  res.setHeader('Content-Disposition', `attachment; filename="${f.nome.replace(/[^\w.\- ]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.nome)}`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(buf);
});

// Provas
app.post('/api/provas', async (req, res) => {
  const r = await one(`${INS_RC} RETURNING id, data::text AS date, nome AS name, cidade AS city, modalidade AS mod, status`, prova(req.body || {}));
  res.status(201).json(r);
});
app.delete('/api/provas/:id', async (req, res) => {
  await (await db()).query('DELETE FROM provas WHERE id = $1', [idParam(req)]);
  res.status(204).end();
});

// Treinos
app.post('/api/treinos', async (req, res) => {
  const r = await one(`${INS_TR} RETURNING id, data::text AS date, tipo AS type, duracao_min AS min, distancia_km::float8 AS km, esforco AS rpe`, treino(req.body || {}));
  res.status(201).json(r);
});
app.delete('/api/treinos/:id', async (req, res) => {
  await (await db()).query('DELETE FROM treinos WHERE id = $1', [idParam(req)]);
  res.status(204).end();
});

// Importação dos dados do HTML antigo (localStorage 'atleta_v1').
// Patrocinadores e arquivos são importados pelo front, um a um, pelas rotas acima.
app.post('/api/importar', async (req, res) => {
  const b = req.body || {};
  const stmts = [], n = { pf: 0, pj: 0, rc: 0, tr: 0, ignorados: 0 };
  const add = (key, sql, fn) => {
    for (const x of Array.isArray(b[key]) ? b[key].slice(0, 5000) : []) {
      try { stmts.push([sql, fn(x)]); n[key]++; } catch { n.ignorados++; }
    }
  };
  add('pf', INS_LANC, (x) => lanc({ ...x, escopo: 'pf' }));
  add('pj', INS_LANC, (x) => lanc({ ...x, escopo: 'pj' }));
  add('rc', INS_RC, prova);
  add('tr', INS_TR, treino);
  if (stmts.length) await (await db()).transaction(stmts);
  res.json(n);
});

app.use('/api', (_req, _res) => { throw new HttpError(404, 'Rota não encontrada.'); });

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const status = err.status || (err.type === 'entity.too.large' ? 413 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ erro: status >= 500 ? 'Erro no servidor. Tente novamente.' : err.message || 'Erro.' });
});

export default app;
