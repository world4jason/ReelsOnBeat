import { describe, expect, test } from 'bun:test';
import siteWorker from '../worker/private.ts';

function environment() {
  const requests = [];
  return {
    env: {
      ASSETS: { fetch: async request => {
        requests.push(request);
        return new Response('asset body');
      } },
    },
    requests,
  };
}
function request(path, authorization) {
  const headers = authorization ? { Authorization: authorization } : {};
  return new Request(`https://reelsonbeat.example.workers.dev${path}`, { headers });
}

describe('public deployment', () => {
  test('redirects root to the editor without requiring credentials', async () => {
    const { env, requests } = environment();
    const response = await siteWorker.fetch(request('/'), env);
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/zh-tw');
    expect(response.headers.get('WWW-Authenticate')).toBeNull();
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    expect(requests).toHaveLength(0);
  });

  for (const path of ['/zh-tw', '/samples/10.webp', '/audio/calling-matched-60.m4a', '/_next/static/chunks/main.js']) {
    test(`serves ${path} anonymously`, async () => {
      const { env, requests } = environment();
      const response = await siteWorker.fetch(request(path), env);
      expect(response.status).toBe(200);
      expect(await response.text()).toBe('asset body');
      expect(response.headers.get('WWW-Authenticate')).toBeNull();
      expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
      expect(requests).toHaveLength(1);
    });
  }

  test('strips a cached browser Basic header before requesting assets', async () => {
    const { env, requests } = environment();
    const response = await siteWorker.fetch(request('/audio/test.m4a', 'Basic b2xkOmNyZWRlbnRpYWw='), env);
    expect(response.status).toBe(200);
    expect(requests[0].headers.get('Authorization')).toBeNull();
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });
});
