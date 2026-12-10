// Senhas com scrypt e sessão em cookie assinado (HMAC), sem dependências externas.
import { scrypt, randomBytes, timingSafeEqual, createHmac } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const COOKIE = 'fb_sess';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 dias

export async function hashPassword(senha) {
  const salt = randomBytes(16);
  const key = await scryptAsync(senha, salt, 64);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(senha, stored) {
  const [alg, saltB64, keyB64] = String(stored).split('$');
  if (alg !== 'scrypt' || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, 'base64');
  const key = await scryptAsync(senha, Buffer.from(saltB64, 'base64'), expected.length);
  return timingSafeEqual(key, expected);
}

function secret() {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET ausente ou curta (mínimo 32 caracteres).');
  }
  return 'dev-secret-somente-para-desenvolvimento-local';
}

const b64u = (b) => Buffer.from(b).toString('base64url');
const sign = (data) => createHmac('sha256', secret()).update(data).digest('base64url');

export function makeToken(user) {
  const payload = b64u(JSON.stringify({ uid: user.id, nome: user.nome, tr: !!user.trocar_senha, exp: Date.now() + MAX_AGE * 1000 }));
  return `${payload}.${sign(payload)}`;
}

export function readToken(token) {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const good = Buffer.from(sign(payload));
  const got = Buffer.from(sig || '');
  if (good.length !== got.length || !timingSafeEqual(good, got)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}

export function getCookie(req) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return decodeURIComponent(v.join('='));
  }
  return null;
}

export function setSessionCookie(req, res, token) {
  const secure = req.headers['x-forwarded-proto'] === 'https' || req.secure || !!process.env.VERCEL;
  const attrs = [`${COOKIE}=${encodeURIComponent(token)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  attrs.push(token ? `Max-Age=${MAX_AGE}` : 'Max-Age=0');
  if (secure) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}
