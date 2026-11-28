import { z } from 'zod';
import { authenticate, logout } from '../../../../lib/server/auth';
import { failure, HttpError, readJson, verifyOrigin } from '../../../../lib/server/http';

const credentials = {
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9_.-]{2,31}$/),
  password: z.string().min(1).max(128),
};
const signup = z.strictObject({
  ...credentials, password: credentials.password.min(8), name: z.string().trim().min(1).max(100),
  confirmPassword: z.string().max(128),
}).refine((input) => input.password === input.confirmPassword);
const login = z.strictObject({ ...credentials, remember: z.boolean().optional() });

const headers = { 'Cache-Control': 'no-store' };

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  try {
    const { action } = await params;
    if (action === 'logout') {
      verifyOrigin(request);
      await logout(request);
      return new Response(null, { status: 204, headers });
    }
    if (action !== 'signup' && action !== 'login') throw new HttpError(404, 'Page unavailable.');
    const raw = await readJson(request, 4096);
    const parsed = (action === 'signup' ? signup : login).safeParse(raw);
    if (!parsed.success) throw new HttpError(400, action === 'signup'
      ? 'Enter your name, a valid username, and matching passwords of at least 8 characters.'
      : 'Enter a valid username and password.');
    await authenticate(request, action, parsed.data);
    return new Response(null, { status: action === 'signup' ? 201 : 204, headers });
  } catch (error) {
    return failure(error);
  }
}
