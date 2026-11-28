export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function failure(error: unknown) {
  if (error instanceof HttpError) {
    return Response.json({ error: error.message }, { status: error.status, headers: { 'Cache-Control': 'no-store' } });
  }
  console.error('Planner request failed', {
    name: error instanceof Error ? error.name : 'UnknownError',
    code: error && typeof error === 'object' && 'code' in error && (typeof error.code === 'string' || typeof error.code === 'number') ? error.code : undefined,
  });
  return Response.json({ error: 'The service is temporarily unavailable. Try again shortly.' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } });
}

export function applicationOrigin(request: Request) {
  if (process.env.APP_ORIGIN) return new URL(process.env.APP_ORIGIN).origin;
  const url = new URL(request.url);
  const host = request.headers.get('host');
  if (host && /^[a-zA-Z0-9.:[\]-]+$/.test(host)) url.host = host;
  return url.origin;
}

export function verifyOrigin(request: Request) {
  const origin = applicationOrigin(request);
  if (request.headers.get('origin') !== origin || request.headers.get('sec-fetch-site') === 'cross-site') {
    throw new HttpError(403, 'This request must come from the planner.');
  }
}

export async function readJson(request: Request, maxBytes = 8 * 1024 * 1024) {
  verifyOrigin(request);
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    throw new HttpError(415, 'Send a JSON request.');
  }
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, 'A request body is required.');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let length = 0;
  let body = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) {
        await reader.cancel();
        throw new HttpError(413, 'This request is too large.');
      }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode()) as unknown;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, 'Invalid JSON request.');
  }
}
