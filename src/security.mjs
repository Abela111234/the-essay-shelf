import {
  createHash, createHmac, randomBytes, randomUUID, scryptSync,
  timingSafeEqual, createCipheriv, createDecipheriv
} from 'node:crypto';

const key32 = (value, name) => {
  if (!value) throw new Error(`${name} is required. Run npm run setup first.`);
  const decoded = Buffer.from(value, 'base64');
  if (decoded.length === 32) return decoded;
  if (Buffer.byteLength(value) >= 32) return createHash('sha256').update(value).digest();
  throw new Error(`${name} must be a base64-encoded 32-byte key or at least 32 characters.`);
};

export const sha256 = value => createHash('sha256').update(value).digest('hex');
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const newId = () => randomUUID();

export function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const hash = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return { salt, hash };
}

export function verifyPassword(password, salt, expectedHex) {
  const candidate = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  const expected = Buffer.from(expectedHex, 'hex');
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

export function encryptPrivate(value, env = process.env) {
  const key = key32(env.DATA_ENCRYPTION_KEY, 'DATA_ENCRYPTION_KEY');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  return [iv.toString('base64'), cipher.getAuthTag().toString('base64'), encrypted.toString('base64')].join('.');
}

export function decryptPrivate(value, env = process.env) {
  const [ivB64, tagB64, dataB64] = String(value).split('.');
  if (!ivB64 || !tagB64 || !dataB64) throw new Error('Invalid encrypted value.');
  const decipher = createDecipheriv('aes-256-gcm', key32(env.DATA_ENCRYPTION_KEY, 'DATA_ENCRYPTION_KEY'), Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
}

export function privateEmailHash(email, env = process.env) {
  const secret = env.EMAIL_HASH_KEY;
  if (!secret || secret.length < 32) throw new Error('EMAIL_HASH_KEY must contain at least 32 characters.');
  return createHmac('sha256', secret).update(email.trim().toLowerCase()).digest('hex');
}

export function secureEqual(a, b) {
  const left = Buffer.from(String(a ?? ''));
  const right = Buffer.from(String(b ?? ''));
  return left.length === right.length && timingSafeEqual(left, right);
}

export function setCookie(name, value, { httpOnly = true, secure = process.env.NODE_ENV === 'production', sameSite = 'Lax', maxAge = 43200, path = '/' } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, `SameSite=${sameSite}`, `Max-Age=${maxAge}`];
  if (httpOnly) parts.push('HttpOnly');
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function clearCookie(name, secure = process.env.NODE_ENV === 'production') {
  return `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;
}

export function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map(part => {
    const index = part.indexOf('=');
    if (index < 0) return ['', ''];
    const key = part.slice(0, index).trim();
    try { return [key, decodeURIComponent(part.slice(index + 1).trim())]; }
    catch { return [key, '']; }
  }).filter(([key]) => key));
}

export function slugify(text) {
  const slug = String(text).normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);
  return slug || 'essay';
}

export function encryptBytes(buffer, env = process.env) {
  const key = key32(env.DATA_ENCRYPTION_KEY, 'DATA_ENCRYPTION_KEY');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
  return Buffer.concat([Buffer.from('TES1'), iv, cipher.getAuthTag(), encrypted]);
}

export function decryptBytes(buffer, env = process.env) {
  if (buffer.length < 32 || buffer.subarray(0,4).toString() !== 'TES1') throw new Error('Invalid encrypted file.');
  const iv = buffer.subarray(4,16);
  const tag = buffer.subarray(16,32);
  const data = buffer.subarray(32);
  const decipher = createDecipheriv('aes-256-gcm', key32(env.DATA_ENCRYPTION_KEY, 'DATA_ENCRYPTION_KEY'), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]);
}
