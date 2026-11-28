import { createHash, timingSafeEqual } from 'node:crypto';
import { expireMaintenance } from '../../../../lib/server/workspace-service';
import { failure, HttpError } from '../../../../lib/server/http';

export async function POST(request: Request) {
  try {
    const secret = process.env.MAINTENANCE_JOB_SECRET;
    const digest = (text: string) => createHash('sha256').update(text).digest();
    if (!secret || secret.length < 32 || !timingSafeEqual(digest(request.headers.get('authorization') ?? ''), digest(`Bearer ${secret}`))) {
      throw new HttpError(401, 'Maintenance job authorization is required.');
    }
    const result = await expireMaintenance();
    return Response.json(result, { status: result.failed ? 503 : 200, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return failure(error);
  }
}
