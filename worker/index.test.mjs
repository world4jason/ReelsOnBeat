import { expect, test } from 'bun:test';
import publicWorker from './index.ts';
import privateWorker from './private.ts';

test('old export count endpoint has no handler or analytics binding', async () => {
  const seen = [];
  const assets = { fetch: async request => {
    seen.push(request);
    return new Response(null, { status: 404 });
  } };
  const request = new Request('https://example.test/api/count', {
    method: 'POST',
    body: JSON.stringify({ v: 1, tpl: 'flash', n: 12, res: 720, loc: 'zh-Hant' }),
  });
  const response = await publicWorker.fetch(request, { ASSETS: assets });
  expect(response.status).toBe(404);
  expect(seen).toHaveLength(1);
  expect(new URL(seen[0].url).pathname).toBe('/api/count');
});

test('password-protected asset route strips browser credentials after login', async () => {
  let credential;
  let cookie;
  const env = {
    SITE_PASSWORD: 'example-password-for-tests',
    SITE_SESSION_KEY: 'example-session-signing-key-for-tests-only-123456',
    ASSETS: { fetch: async assetRequest => {
      credential = assetRequest.headers.get('Authorization');
      cookie = assetRequest.headers.get('Cookie');
      return new Response('page', { status: 200 });
    } },
  };
  const login = await privateWorker.fetch(new Request('https://example.test/?password=example-password-for-tests'), env);
  expect(login.status).toBe(303);
  const request = new Request('https://example.test/zh-tw', {
    headers: { Authorization: 'Basic dGVzdDp0ZXN0', Cookie: login.headers.get('Set-Cookie').split(';')[0] },
  });
  const response = await privateWorker.fetch(request, env);
  expect(response.status).toBe(200);
  expect(credential).toBeNull();
  expect(cookie).toBeNull();
});
