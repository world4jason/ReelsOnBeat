import { recordUsage } from './usage';

interface SiteEnv {
  ASSETS: Fetcher;
  USAGE?: AnalyticsEngineDataset;
  SITE_PASSWORD?: string;
  SITE_SESSION_KEY?: string;
}

const COOKIE = '__Host-reelsonbeat_session';
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const encoder = new TextEncoder();

function privateHeaders(headers?: Headers): Headers {
  const result = new Headers(headers);
  result.set('Cache-Control', 'no-store');
  result.set('Referrer-Policy', 'no-referrer');
  result.set('X-Robots-Tag', 'noindex, nofollow');
  result.set('X-Content-Type-Options', 'nosniff');
  result.set('X-Frame-Options', 'DENY');
  result.set('Strict-Transport-Security', 'max-age=31536000');
  result.delete('WWW-Authenticate');
  return result;
}

function textResponse(body: string, status: number, html = false): Response {
  const headers = privateHeaders();
  headers.set('Content-Type', html ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8');
  if (html) headers.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
  return new Response(body, { status, headers });
}

function loginPage(error = false): Response {
  const message = error ? '<p role="alert" class="error">密碼不正確，請再試一次。</p>' : '';
  return textResponse(`<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>登入 ReelsOnBeat</title><style>
:root{color-scheme:dark;font-family:system-ui,-apple-system,sans-serif;background:#101114;color:#f5f5f5}
*{box-sizing:border-box}body{min-height:100dvh;display:grid;place-items:center;margin:0;padding:24px}
main{width:min(100%,380px);padding:28px;border:1px solid #34363a;border-radius:20px;background:#1b1d21}
small{letter-spacing:.16em;color:#a7b0b6}h1{font-size:28px;margin:12px 0 8px}p{color:#c6cbd0;line-height:1.5}
label{display:block;margin-top:24px;font-weight:600}input{display:block;width:100%;height:48px;margin-top:8px;padding:0 14px;border-radius:10px;border:1px solid #656b72;background:#0d0f12;color:white;font:inherit}
button{width:100%;height:48px;margin-top:16px;border:0;border-radius:10px;background:#39aeed;color:#08121a;font:inherit;font-weight:700;cursor:pointer}
.error{color:#ffb6b6}
</style></head><body><main><small>REELSONBEAT</small><h1>輸入密碼</h1><p>輸入密碼後即可使用模板與配樂。</p>
${message}<form method="post" action="/auth"><label for="password">密碼</label><input id="password" name="password" type="password" required autocomplete="current-password" maxlength="256"><button type="submit">進入網站</button></form></main></body></html>`, 401, true);
}

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function unbase64url(value: string): Uint8Array | undefined {
  if (!/^[A-Za-z0-9_-]+$/.test(value) || value.length > 100) return undefined;
  try {
    const raw = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, character => character.charCodeAt(0));
  } catch {
    return undefined;
  }
}
function cookieValue(request: Request): string | undefined {
  const cookies = request.headers.get('Cookie');
  if (!cookies || cookies.length > 4096) return undefined;
  return cookies.split(';').map(part => part.trim()).find(part => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
}
async function signingKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function sessionValid(request: Request, secret: string): Promise<boolean> {
  const value = cookieValue(request);
  const match = value?.match(/^(v1\.\d{10}\.[A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/);
  if (!match) return false;
  const expiry = Number(match[1].split('.')[1]);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(expiry) || expiry <= now || expiry > now + SESSION_SECONDS) return false;
  const signature = unbase64url(match[2]);
  if (!signature || signature.length !== 32) return false;
  const key = await signingKey(secret);
  return crypto.subtle.verify('HMAC', key, signature, encoder.encode(match[1]));
}
async function issueSession(secret: string): Promise<Response> {
  const expiry = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const nonce = base64url(crypto.getRandomValues(new Uint8Array(16)));
  const message = `v1.${expiry}.${nonce}`;
  const signature = base64url(new Uint8Array(await crypto.subtle.sign('HMAC', await signingKey(secret), encoder.encode(message))));
  const headers = privateHeaders();
  headers.set('Location', '/zh-tw');
  headers.set('Set-Cookie', `${COOKIE}=${message}.${signature}; Path=/; Max-Age=${SESSION_SECONDS}; Secure; HttpOnly; SameSite=Lax`);
  return new Response(null, { status: 303, headers });
}
async function passwordMatches(supplied: string, expected: string): Promise<boolean> {
  const [left, right] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(supplied)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);
  const a = new Uint8Array(left);
  const b = new Uint8Array(right);
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}
async function formPassword(request: Request): Promise<string | undefined> {
  const contentType = request.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/x-www-form-urlencoded') return undefined;
  const reader = request.body?.getReader();
  if (!reader) return undefined;
  let bytes = 0;
  const parts: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 1024) { await reader.cancel(); return undefined; }
    parts.push(value);
  }
  const body = new Uint8Array(bytes);
  let position = 0;
  for (const part of parts) { body.set(part, position); position += part.byteLength; }
  const params = new URLSearchParams(new TextDecoder().decode(body));
  const values = params.getAll('password');
  return values.length === 1 && values[0].length <= 256 ? values[0] : undefined;
}

export default {
  async fetch(request: Request, env: SiteEnv): Promise<Response> {
    // Keep missing bindings from accidentally making all static assets public.
    if (!env.SITE_PASSWORD || !env.SITE_SESSION_KEY || encoder.encode(env.SITE_SESSION_KEY).byteLength < 32)
      return textResponse('Service unavailable', 503);

    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/auth') {
      if (request.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/x-www-form-urlencoded')
        return textResponse('Unsupported media type', 415);
      const submitted = await formPassword(request);
      if (submitted !== undefined && await passwordMatches(submitted, env.SITE_PASSWORD))
        return issueSession(env.SITE_SESSION_KEY);
      return loginPage(true);
    }
    if (request.method === 'POST' && url.pathname === '/api/usage') {
      if (!await sessionValid(request, env.SITE_SESSION_KEY)) return textResponse('Unauthorized', 401);
      return new Response(null, { status: await recordUsage(request, env.USAGE), headers: privateHeaders() });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return textResponse('Method not allowed', 405);
    if (url.searchParams.has('password') && request.method !== 'GET') return textResponse('Method not allowed', 405);

    if (request.method === 'GET' && url.searchParams.has('password')) {
      const submitted = url.searchParams.getAll('password');
      if (submitted.length === 1 && submitted[0].length <= 256 && await passwordMatches(submitted[0], env.SITE_PASSWORD))
        return issueSession(env.SITE_SESSION_KEY);
      return loginPage(true);
    }
    if (!await sessionValid(request, env.SITE_SESSION_KEY)) return loginPage();
    if (url.pathname === '/') {
      const headers = privateHeaders();
      headers.set('Location', '/zh-tw');
      return new Response(null, { status: 302, headers });
    }
    if (url.pathname === '/auth') return textResponse('Not found', 404);

    // The signed cookie is only for this Worker. Asset storage receives neither
    // it nor any Basic credential a browser remembered from an older release.
    const headers = new Headers(request.headers);
    headers.delete('Authorization');
    headers.delete('Cookie');
    headers.delete('Referer');
    const assetRequest = new Request(request.url, { method: request.method, headers });
    const response = await env.ASSETS.fetch(assetRequest);
    const assetHeaders = privateHeaders(response.headers);
    // Cloudflare Web Analytics rejects reports without an origin. Paths and queries stay private.
    assetHeaders.set('Referrer-Policy', 'strict-origin');
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: assetHeaders,
    });
  },
} satisfies ExportedHandler<SiteEnv>;
