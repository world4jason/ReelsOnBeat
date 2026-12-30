import { expect, test } from '@playwright/test';

test('serves security headers and caches hashed files', async ({ request }) => {
  const page = await request.get('/');
  expect(page.headers()).toMatchObject({
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    'x-frame-options': 'DENY',
  });
  const script = (await page.text()).match(/\/_next\/static\/[^"]+\.js/)![0];
  expect((await request.get(script)).headers()['cache-control']).toBe('public, max-age=31536000, immutable');
});
