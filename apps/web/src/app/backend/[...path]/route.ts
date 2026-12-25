import type { NextRequest } from 'next/server';

const API = process.env.API_URL || 'http://localhost:4000';

/** Server-side proxy: keeps the API key out of the browser and avoids CORS. */
async function proxy(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const url = `${API}/${path.join('/')}${req.nextUrl.search}`;
  const headers = new Headers();
  const ct = req.headers.get('content-type');
  if (ct) headers.set('content-type', ct);
  const cl = req.headers.get('content-length');
  if (cl) headers.set('content-length', cl);
  if (process.env.API_KEY) headers.set('x-api-key', process.env.API_KEY);
  const hasBody = !['GET', 'HEAD'].includes(req.method);
  const res = await fetch(url, { method: req.method, headers, body: hasBody ? req.body : undefined, duplex: 'half' } as RequestInit);
  const out = new Headers();
  for (const h of ['content-type', 'content-disposition']) if (res.headers.get(h)) out.set(h, res.headers.get(h)!);
  return new Response(res.body, { status: res.status, headers: out });
}
export { proxy as GET, proxy as POST, proxy as PATCH, proxy as DELETE };
