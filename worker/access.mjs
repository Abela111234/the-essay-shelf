function decodeBase64Url(value) {
  const normalized = String(value).replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodeJsonPart(value) {
  return JSON.parse(new TextDecoder().decode(decodeBase64Url(value)));
}

async function fetchSigningKeys(issuer, { force = false } = {}) {
  const response = await fetch(`${issuer}/cdn-cgi/access/certs`, {
    headers: { accept: 'application/json' },
    cf: { cacheTtl: force ? 0 : 1800, cacheEverything: !force },
  });
  if (!response.ok) throw new Error('Cloudflare Access signing keys are unavailable.');
  const body = await response.json();
  if (!Array.isArray(body.keys) || body.keys.length === 0) throw new Error('Cloudflare Access signing keys are invalid.');
  return body.keys;
}

export async function verifyAccessJwt(token, env, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) throw new Error('Cloudflare Access is not configured.');
  const issuerUrl = new URL(env.ACCESS_TEAM_DOMAIN);
  if (issuerUrl.protocol !== 'https:' || issuerUrl.pathname !== '/' || issuerUrl.search || issuerUrl.hash) {
    throw new Error('ACCESS_TEAM_DOMAIN must be an HTTPS origin.');
  }
  const issuer = issuerUrl.origin;
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('Access token is malformed.');
  const header = decodeJsonPart(parts[0]);
  const claims = decodeJsonPart(parts[1]);
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new Error('Access token signing algorithm is not accepted.');
  if (claims.iss !== issuer) throw new Error('Access token issuer is not trusted.');
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audience.includes(env.ACCESS_AUD)) throw new Error('Access token audience is not accepted.');
  if (!Number.isFinite(claims.exp) || claims.exp <= nowSeconds) throw new Error('Access token has expired.');
  if (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || claims.nbf > nowSeconds + 60)) {
    throw new Error('Access token is not yet valid.');
  }
  if (claims.iat !== undefined && (!Number.isFinite(claims.iat) || claims.iat > nowSeconds + 60)) {
    throw new Error('Access token issued-at time is invalid.');
  }
  let jwks = await fetchSigningKeys(issuer);
  let jwk = jwks.find(key => key.kid === header.kid && key.kty === 'RSA' && (!key.use || key.use === 'sig'));
  // Cloudflare rotates signing keys. Refresh the JWKS once for an unknown kid
  // rather than waiting for the in-isolate cache to expire.
  if (!jwk) {
    jwks = await fetchSigningKeys(issuer, { force: true });
    jwk = jwks.find(key => key.kid === header.kid && key.kty === 'RSA' && (!key.use || key.use === 'sig'));
  }
  if (!jwk) throw new Error('Access token signing key was not found.');
  const publicKey = await crypto.subtle.importKey('jwk', jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', publicKey,
    decodeBase64Url(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!valid) throw new Error('Access token signature is invalid.');
  if (typeof claims.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(claims.email)) {
    throw new Error('Access token has no usable email identity.');
  }
  if (typeof claims.sub !== 'string' || claims.sub.length < 1 || claims.sub.length > 256) {
    throw new Error('Access token has no stable subject identity.');
  }
  return claims;
}
