export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char]);
}

export function jsonResponse(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store', ...headers } });
}

export function htmlResponse(html, status = 200, headers = {}) {
  return new Response(html, { status, headers: { 'content-type':'text/html; charset=utf-8', ...headers } });
}

export function redirect(location, status = 303, headers = {}) {
  return new Response(null, { status, headers: { location, 'cache-control':'no-store', ...headers } });
}

export function readCookieHeader(headers, name) {
  const raw = headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) {
      try { return decodeURIComponent(rest.join('=')); } catch { return ''; }
    }
  }
  return '';
}

export async function readRequestBody(request, maxBytes = 7 * 1024 * 1024) {
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > maxBytes) throw Object.assign(new Error('Request body is too large.'), { status:413 });
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) { await reader.cancel(); throw Object.assign(new Error('Request body is too large.'), { status:413 }); }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.byteLength; }
  return merged;
}


export function uploadByteLimit(env = process.env) {
  const raw = env.MAX_UPLOAD_BYTES;
  const limit = raw === undefined || raw === '' ? 5 * 1024 * 1024 : Number(raw);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 25 * 1024 * 1024) {
    throw new Error('MAX_UPLOAD_BYTES must be a whole number from 1 byte to 25 MiB.');
  }
  return limit;
}

export function safeText(value, max, field, { min = 0, optional = false } = {}) {
  const text = String(value ?? '').trim();
  if (!text && optional) return null;
  if (text.length < min || text.length > max) throw Object.assign(new Error(`${field} must be between ${min} and ${max} characters.`), { status:400 });
  return text;
}

export function requireMeaningfulText(value, field, {
  minLettersOrNumbers = 2,
  minDistinct = 2,
  maxDominantShare = 0.85,
} = {}) {
  const text = String(value ?? '').trim();
  const characters = [...(text.normalize('NFKC').toLocaleLowerCase().match(/[\\p{L}\\p{N}]/gu) || [])];
  const counts = new Map();
  for (const character of characters) counts.set(character, (counts.get(character) || 0) + 1);
  const dominantShare = characters.length
    ? Math.max(...counts.values()) / characters.length
    : 1;
  if (
    characters.length < minLettersOrNumbers
    || counts.size < minDistinct
    || dominantShare > maxDominantShare
  ) {
    throw Object.assign(
      new Error(`${field} needs meaningful letters or numbers. Emoji-only, symbol-only, and repeated-character entries are not accepted.`),
      { status: 400 },
    );
  }
  return text;
}
