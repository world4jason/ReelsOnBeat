interface SiteEnv {
  ASSETS: Fetcher;
}

function publicHeaders(headers?: Headers): Headers {
  const result = new Headers(headers);
  result.set('Cache-Control', 'no-store');
  result.set('X-Robots-Tag', 'noindex, nofollow');
  result.delete('WWW-Authenticate');
  return result;
}

export default {
  async fetch(request: Request, env: SiteEnv): Promise<Response> {
    if (new URL(request.url).pathname === '/') {
      const headers = publicHeaders();
      headers.set('Location', '/zh-tw');
      return new Response(null, { status: 302, headers });
    }

    // Browsers may keep sending the old Basic credential after access opens.
    // Never pass that credential to the static asset service.
    const assetRequest = new Request(request);
    assetRequest.headers.delete('Authorization');
    const response = await env.ASSETS.fetch(assetRequest);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: publicHeaders(response.headers),
    });
  },
} satisfies ExportedHandler<SiteEnv>;
