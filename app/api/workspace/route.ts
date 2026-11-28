import { requireSession } from '../../../lib/server/auth';
import { failure, readJson } from '../../../lib/server/http';
import { changeWorkspace, readWorkspace } from '../../../lib/server/workspace-service';

const headers = { 'Cache-Control': 'private, no-store' };

export async function GET() {
  try {
    const { id } = await requireSession();
    return Response.json(await readWorkspace(id), { headers });
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const { id } = await requireSession();
    const payload = await readJson(request);
    return Response.json(await changeWorkspace(id, payload), { headers });
  } catch (error) {
    return failure(error);
  }
}
