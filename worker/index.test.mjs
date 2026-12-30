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

test('private asset route still strips browser credentials', async () => {
  let credential;
  const request = new Request('https://example.test/zh-tw', {
    headers: { Authorization: 'Basic dGVzdDp0ZXN0' },
  });
  const response = await privateWorker.fetch(request, { ASSETS: { fetch: async assetRequest => {
    credential = assetRequest.headers.get('Authorization');
    return new Response('page', { status: 200 });
  } } });
  expect(response.status).toBe(200);
  expect(credential).toBeNull();
});
