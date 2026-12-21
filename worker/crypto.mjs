const encoder = new TextEncoder();
const decoder = new TextDecoder();
const importedKeys = new Map();
const keyIds = new Map();

export function toBase64(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

export function fromBase64(value) {
  const binary = atob(String(value));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function randomId() {
  return crypto.randomUUID();
}

export function randomToken(byteLength = 24) {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
}

function configuredEncryptionKeys(env) {
  if (!env.DATA_ENCRYPTION_KEY) throw new Error('DATA_ENCRYPTION_KEY is not configured.');
  return [env.DATA_ENCRYPTION_KEY, ...String(env.DATA_ENCRYPTION_KEY_PREVIOUS || '').split(',').map(value => value.trim()).filter(Boolean)];
}

async function keyMetadata(encoded) {
  if (keyIds.has(encoded)) return keyIds.get(encoded);
  const raw = fromBase64(encoded);
  if (raw.byteLength !== 32) throw new Error('Every data-encryption key must be a base64-encoded 32-byte key.');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', raw));
  const id = Array.from(digest.slice(0, 8), byte => byte.toString(16).padStart(2, '0')).join('');
  const metadata = { id, raw };
  keyIds.set(encoded, metadata);
  return metadata;
}

async function importEncryptionKey(encoded) {
  if (importedKeys.has(encoded)) return importedKeys.get(encoded);
  const metadata = await keyMetadata(encoded);
  const pending = crypto.subtle.importKey('raw', metadata.raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  importedKeys.set(encoded, pending);
  return pending;
}

async function activeKey(env) {
  const encoded = configuredEncryptionKeys(env)[0];
  return { ...await keyMetadata(encoded), key: await importEncryptionKey(encoded) };
}

export async function encryptPrivate(value, env) {
  const { id, key } = await activeKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, tagLength: 128 }, key, encoder.encode(String(value)),
  ));
  const tag = ciphertext.slice(-16);
  const data = ciphertext.slice(0, -16);
  // The short key ID makes stored ciphertext decryptable during controlled rotation.
  return `${id}.${toBase64(iv)}.${toBase64(tag)}.${toBase64(data)}`;
}

export async function decryptPrivate(value, env) {
  const parts = String(value).split('.');
  let keyId;
  let ivPart;
  let tagPart;
  let dataPart;
  let legacy = false;
  if (parts.length === 4) [keyId, ivPart, tagPart, dataPart] = parts;
  else if (parts.length === 3) {
    // Read envelopes created by the pre-key-ring Worker build; they use the active key.
    legacy = true;
    [ivPart, tagPart, dataPart] = parts;
  } else throw new Error('Invalid encrypted value.');

  let selected = null;
  for (const encoded of configuredEncryptionKeys(env)) {
    const metadata = await keyMetadata(encoded);
    if (legacy || metadata.id === keyId) { selected = { ...metadata, key: await importEncryptionKey(encoded) }; break; }
  }
  if (!selected) throw new Error('The key required to decrypt this value is not configured. Preserve previous data-encryption keys during rotation.');
  const combined = new Uint8Array([...fromBase64(dataPart), ...fromBase64(tagPart)]);
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(ivPart), tagLength: 128 }, selected.key, combined,
  );
  return decoder.decode(plaintext);
}

export async function hmacHex(value, secret) {
  if (!secret || String(secret).length < 32) throw new Error('EMAIL_HASH_KEY must contain at least 32 characters.');
  const key = await crypto.subtle.importKey('raw', encoder.encode(String(secret)),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(String(value))));
  return Array.from(signature, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function safeEqual(left, right) {
  const a = encoder.encode(String(left ?? ''));
  const b = encoder.encode(String(right ?? ''));
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i += 1) mismatch |= a[i] ^ b[i];
  return mismatch === 0;
}

export function makeSlug(value) {
  const slug = String(value).normalize('NFKD').toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '').slice(0, 70);
  return slug || 'essay';
}
