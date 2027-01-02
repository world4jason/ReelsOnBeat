import { describe, expect, test } from 'bun:test';
import siteWorker from '../worker/private.ts';

const password = 'example-password-for-tests';
const sessionKey = 'example-session-signing-key-for-tests-only-123456';

function environment(overrides = {}) {
  const requests = [];
  return {
    env: {
      SITE_PASSWORD: password,
      SITE_SESSION_KEY: sessionKey,
      ASSETS: { fetch: async request => {
        requests.push(request);
        return new Response('asset body', { headers: { 'Cache-Control': 'public, max-age=999' } });
      } },
      ...overrides,
    },
    requests,
  };
}
function request(path, options = {}) {
  return new Request(`https://reelsonbeat.example.workers.dev${path}`, options);
}
async function login(env, path = `/?password=${encodeURIComponent(password)}`) {
  const response = await siteWorker.fetch(request(path), env);
  expect(response.status).toBe(303);
  expect(response.headers.get('Location')).toBe('/zh-tw');
  const cookie = response.headers.get('Set-Cookie');
  expect(cookie).toMatch(/^__Host-reelsonbeat_session=/);
  expect(cookie).toContain('HttpOnly');
  expect(cookie).toContain('Secure');
  expect(cookie).toContain('SameSite=Lax');
  return cookie.split(';', 1)[0];
}

describe('password-protected deployment', () => {
  test('fails closed when either secret is missing or the session key is weak', async () => {
    for (const overrides of [{ SITE_PASSWORD: undefined }, { SITE_SESSION_KEY: undefined }, { SITE_SESSION_KEY: 'short' }]) {
      const { env, requests } = environment(overrides);
      const response = await siteWorker.fetch(request('/zh-tw'), env);
      expect(response.status).toBe(503);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(requests).toHaveLength(0);
    }
  });

  test('requires a session for pages and every static asset', async () => {
    const { env, requests } = environment();
    for (const path of ['/', '/zh-tw', '/samples/10.webp', '/audio/calling-matched-60.m4a', '/_next/static/chunks/main.js']) {
      const response = await siteWorker.fetch(request(path), env);
      expect(response.status).toBe(401);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');
      expect(await response.text()).toContain('輸入密碼');
    }
    expect(requests).toHaveLength(0);
  });

  test('GET login removes the password and ignores external redirect parameters', async () => {
    const { env, requests } = environment();
    const cookie = await login(env, `/?password=${encodeURIComponent(password)}&next=https://evil.example`);
    const response = await siteWorker.fetch(request('/zh-tw', { headers: { Cookie: cookie } }), env);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('asset body');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(requests).toHaveLength(1);
    expect(requests[0].headers.get('Cookie')).toBeNull();
    expect(requests[0].url).not.toContain('password=');
  });

  test('manual password form creates the same session', async () => {
    const { env } = environment();
    const response = await siteWorker.fetch(request('/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `password=${encodeURIComponent(password)}`,
    }), env);
    expect(response.status).toBe(303);
    expect(response.headers.get('Location')).toBe('/zh-tw');
    expect(response.headers.get('Set-Cookie')).toContain('HttpOnly');
  });

  test('rejects wrong passwords, invalid forms, and tampered sessions without forwarding', async () => {
    const { env, requests } = environment();
    const wrong = await siteWorker.fetch(request('/zh-tw?password=wrong'), env);
    expect(wrong.status).toBe(401);
    expect(wrong.headers.get('Set-Cookie')).toBeNull();
    expect((await wrong.text())).not.toContain(password);
    const wrongForm = await siteWorker.fetch(request('/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'password=wrong',
    }), env);
    expect(wrongForm.status).toBe(401);
    const wrongType = await siteWorker.fetch(request('/auth', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }), env);
    expect(wrongType.status).toBe(415);
    const cookie = await login(env);
    const signatureStart = cookie.lastIndexOf('.') + 1;
    const tampered = cookie.slice(0, signatureStart)
      + (cookie[signatureStart] === 'A' ? 'B' : 'A')
      + cookie.slice(signatureStart + 1);
    expect(tampered).not.toBe(cookie);
    const response = await siteWorker.fetch(request('/audio/test.m4a', { headers: { Cookie: tampered } }), env);
    expect(response.status).toBe(401);
    const headWithPassword = await siteWorker.fetch(request('/audio/test.m4a?password=wrong', {
      method: 'HEAD', headers: { Cookie: cookie },
    }), env);
    expect(headWithPassword.status).toBe(405);
    expect(requests).toHaveLength(0);
  });

  test('strips credentials before forwarding authenticated media and redirects root locally', async () => {
    const { env, requests } = environment();
    const cookie = await login(env, `/zh-tw?password=${encodeURIComponent(password)}`);
    const response = await siteWorker.fetch(request('/audio/test.m4a', {
      headers: { Cookie: cookie, Authorization: 'Basic b2xkOmNyZWRlbnRpYWw=' },
    }), env);
    expect(response.status).toBe(200);
    expect(requests[0].headers.get('Authorization')).toBeNull();
    expect(requests[0].headers.get('Cookie')).toBeNull();
    const home = await siteWorker.fetch(request('/', { headers: { Cookie: cookie } }), env);
    expect(home.status).toBe(302);
    expect(home.headers.get('Location')).toBe('/zh-tw');
  });

  test('asset pages reveal only the site origin so web analytics accepts the visit', async () => {
    const { env } = environment();
    const cookie = await login(env);
    const response = await siteWorker.fetch(request('/zh-tw', { headers: { Cookie: cookie } }), env);
    expect(response.headers.get('Referrer-Policy')).toBe('strict-origin');
  });
});

describe('template usage counts', () => {
  const origin = 'https://reelsonbeat.example.workers.dev';
  async function send(body, { headers = {}, signedIn = true, method = 'POST', usage } = {}) {
    const points = [];
    const { env, requests } = environment({ USAGE: usage ?? { writeDataPoint: point => points.push(point) } });
    const cookie = signedIn ? await login(env) : '';
    const response = await siteWorker.fetch(request('/api/usage', {
      method,
      headers: { 'Content-Type': 'application/json', Origin: origin, Cookie: cookie, ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }), env);
    expect(requests).toHaveLength(0);
    return { response, points };
  }

  test('records only the event and the template', async () => {
    for (const event of ['open', 'export']) {
      const { response, points } = await send({ event, template: 'calling', file: 'private.jpg' });
      expect(response.status).toBe(204);
      expect(points).toEqual([{ indexes: ['calling'], blobs: [event, 'calling'], doubles: [1] }]);
    }
  });

  test('rejects visitors without a session and requests from other sites', async () => {
    const anonymous = await send({ event: 'open', template: 'calling' }, { signedIn: false });
    expect(anonymous.response.status).toBe(401);
    expect(anonymous.points).toHaveLength(0);
    const foreign = await send({ event: 'open', template: 'calling' }, { headers: { Origin: 'https://evil.example' } });
    expect(foreign.response.status).toBe(403);
    expect(foreign.points).toHaveLength(0);
  });

  test('rejects unknown events, unknown templates, broken and oversized bodies', async () => {
    for (const body of [
      { event: 'delete', template: 'calling' }, { event: 'open', template: 'not-a-template' },
      { event: 'open' }, [], 'null', '{', JSON.stringify({ event: 'open', template: 'calling', pad: 'x'.repeat(2000) }),
    ]) {
      const { response, points } = await send(body);
      expect(response.status).toBe(400);
      expect(points).toHaveLength(0);
    }
    expect((await send('x', { headers: { 'Content-Type': 'text/plain' } })).response.status).toBe(415);
  });

  test('a missing dataset never breaks the site', async () => {
    const { env } = environment();
    const cookie = await login(env);
    const response = await siteWorker.fetch(request('/api/usage', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin, Cookie: cookie },
      body: JSON.stringify({ event: 'open', template: 'calling' }),
    }), env);
    expect(response.status).toBe(204);
  });
});
