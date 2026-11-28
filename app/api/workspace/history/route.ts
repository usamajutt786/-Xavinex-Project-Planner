import { requireSession } from '../../../../lib/server/auth';
import { plannerCollection } from '../../../../lib/server/database';
import { failure, HttpError } from '../../../../lib/server/http';
import { id } from '../../../../lib/server/schemas';
import { workspaceDatabase } from '../../../../lib/server/workspace-repository';

export async function GET(request: Request) {
  try {
    const { id: ownerId } = await requireSession();
    const projectId = id.safeParse(new URL(request.url).searchParams.get('projectId'));
    if (!projectId.success) throw new HttpError(400, 'Choose a valid project.');
    const db = await workspaceDatabase();
    if (!await plannerCollection(db, 'projects').findOne({ ownerId, id: projectId.data }, { projection: { _id: 1 } })) {
      throw new HttpError(404, 'This project is unavailable in your workspace.');
    }
    const records = await plannerCollection(db, 'activityHistory').find({
      ownerId, projectId: projectId.data, entity: { $in: ['projects', 'maintenanceRecords'] },
      $or: [{ action: 'created' }, { details: { $exists: true } }],
    }, { projection: { entity: 1, action: 1, createdAt: 1, details: 1 } }).sort({ createdAt: -1, _id: -1 }).limit(100).toArray();
    return Response.json(records.map(({ _id, ...item }) => ({ ...item, id: String(_id) })),
      { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return failure(error);
  }
}
