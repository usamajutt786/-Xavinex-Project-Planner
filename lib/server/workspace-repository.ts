import { isDeepStrictEqual } from 'node:util';
import { MongoServerError, ObjectId, type AnyBulkWriteOperation, type ClientSession, type Db, type Document } from 'mongodb';
import { createEmptyState, DEFAULT_SETTINGS } from '../operations-state';
import { calculateSalary, emptyPayroll, type PayrollData } from '../payroll';
import type { CompanySettings } from '../types';
import { recordGroups, type Workspace } from '../workspace';
import { database, mongoClient, plannerCollection } from './database';
import { HttpError } from './http';
import { operationActivity } from './operations-service';

type Meta = {
  _id: ObjectId; revision: number; settings: CompanySettings;
  dismissedNotificationIds: string[]; payrollSettings: PayrollData['settings'];
  createdAt: Date; updatedAt: Date; lastMutationId?: string;
};
type RecordDocument = Document & { ownerId: ObjectId; id: string; storedAt: Date; modifiedAt: Date };
type Entity = { id: string };
const payrollGroups = ['compensation', 'payrollPeriods', 'payments', 'loans', 'agreements', 'outsourcedPayables', 'payrollAudit'] as const;
const groups = [...recordGroups, ...payrollGroups] as const;
type Group = typeof groups[number];
let indexes: Promise<unknown> | undefined;

export async function workspaceDatabase() {
  const db = await database();
  indexes ??= Promise.all([
    ...groups.map((group) => plannerCollection(db, group).createIndex({ ownerId: 1, id: 1 }, { unique: true })),
    plannerCollection(db, 'maintenanceRecords').createIndex({ status: 1, endDate: 1, ownerId: 1 }, { name: 'maintenanceExpiry' }),
    plannerCollection(db, 'maintenanceRecords').createIndex({ ownerId: 1, projectId: 1 }),
    plannerCollection(db, 'assignments').createIndex({ ownerId: 1, employeeId: 1, queuePosition: 1 }),
    plannerCollection(db, 'payments').createIndex({ ownerId: 1, date: 1 }),
    plannerCollection(db, 'payments').createIndex({ ownerId: 1, outsourcedPaymentId: 1 }, {
      unique: true, partialFilterExpression: { outsourcedPaymentId: { $type: 'string' } },
    }),
    plannerCollection(db, 'activityHistory').createIndex({ ownerId: 1, projectId: 1, createdAt: -1 }),
    plannerCollection(db, 'workspaceSettings').createIndex({ updatedAt: 1 }),
  ]).catch((error) => { indexes = undefined; throw error; });
  await indexes;
  return db;
}

export function workspaceToday(timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts();
  const part = (type: string) => parts.find((item) => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function initialMeta(ownerId: ObjectId): Meta {
  const now = new Date();
  return { _id: ownerId, revision: 0, settings: DEFAULT_SETTINGS, dismissedNotificationIds: [],
    payrollSettings: emptyPayroll().settings, createdAt: now, updatedAt: now };
}

export async function createWorkspace(db: Db, ownerId: ObjectId, session: ClientSession) {
  await plannerCollection<Meta>(db, 'workspaceSettings').insertOne(initialMeta(ownerId), { session });
}

export async function loadWorkspace(ownerId: ObjectId) {
  const db = await workspaceDatabase();
  const collection = plannerCollection<Meta>(db, 'workspaceSettings');
  for (let attempt = 0; attempt < 4; attempt++) {
    const meta = await collection.findOne({ _id: ownerId }) ?? initialMeta(ownerId);
    const documents = await Promise.all(groups.map(async (group) => {
      const items = await plannerCollection<RecordDocument>(db, group).find({ ownerId }, {
        projection: { _id: 0, ownerId: 0, storedAt: 0, modifiedAt: 0, salaryTotals: 0 },
      }).sort({ storedAt: 1, _id: 1 }).toArray();
      return [group, items] as const;
    }));
    const latest = await collection.findOne({ _id: ownerId }, { projection: { revision: 1 } });
    if (meta.revision !== (latest?.revision ?? 0)) continue;
    const records = Object.fromEntries(documents);
    const read = <T>(group: Group) => records[group] as unknown as T;
    const pairs = <T>(group: Group) => Object.fromEntries(read<(T & Entity)[]>(group).map(({ id, ...item }) => [id, item as T]));
    const { revision, settings, dismissedNotificationIds, payrollSettings } = meta;
    const workspace: Workspace = {
      revision, today: workspaceToday(settings.timezone),
      operations: {
        ...createEmptyState(settings),
        projects: read('projects'), employees: read('employees'), assignments: read('assignments'),
        maintenanceRecords: read('maintenanceRecords'), dismissedNotificationIds,
      },
      payroll: {
        settings: payrollSettings, compensation: pairs('compensation'), periods: pairs('payrollPeriods'),
        payments: read('payments'), loans: read('loans'), agreements: read('agreements'), outsourcedPayables: read('outsourcedPayables'),
        audit: read<(PayrollData['audit'][number] & Entity)[]>('payrollAudit').map(({ date, action, subject }) => ({ date, action, subject })),
      },
    };
    return { workspace, lastMutationId: meta.lastMutationId };
  }
  throw new HttpError(409, 'The workspace is changing. Try again.');
}

const keyed = <T extends object>(map: Record<string, T>) => Object.entries(map).map(([id, value]) => ({ ...value, id }));
function recordsByGroup(workspace: Workspace): Record<Group, Entity[]> {
  const payroll = workspace.payroll;
  return {
    ...workspace.operations, compensation: keyed(payroll.compensation), payrollPeriods: keyed(payroll.periods),
    payments: payroll.payments, loans: payroll.loans, agreements: payroll.agreements,
    outsourcedPayables: payroll.outsourcedPayables ?? [],
    payrollAudit: payroll.audit.map((entry, index) => ({ ...entry, id: String(index).padStart(12, '0') })),
  };
}

async function saveRecords(db: Db, session: ClientSession, ownerId: ObjectId, group: Group, before: Entity[], after: Entity[], now: Date) {
  const previous = new Map(before.map((item) => [item.id, item]));
  const updates: AnyBulkWriteOperation<RecordDocument>[] = [];
  for (const record of after) {
    if (isDeepStrictEqual(previous.get(record.id), record)) {
      previous.delete(record.id);
      continue;
    }
    const filter = { ownerId, id: record.id };
    const data = JSON.parse(JSON.stringify(record)) as Document;
    if (group === 'payrollPeriods') {
      const period = record as Entity & PayrollData['periods'][string];
      data.salaryTotals = period.rows.map((row) => ({ salaryId: row.id, ...calculateSalary(row, period.rounding) }));
    }
    const existing = previous.get(record.id);
    if (existing) {
      const unset = Object.fromEntries(Object.keys(existing).filter((key) => !(key in data)).map((key) => [key, '']));
      updates.push({ updateOne: { filter, update: { $set: { ...data, modifiedAt: now }, $unset: unset } } });
    } else {
      updates.push({ insertOne: { document: { ...data, ownerId, id: record.id, storedAt: now, modifiedAt: now } } });
    }
    previous.delete(record.id);
  }
  for (const id of previous.keys()) updates.push({ deleteOne: { filter: { ownerId, id } } });
  if (updates.length) await plannerCollection<RecordDocument>(db, group).bulkWrite(updates, { session });
}

export async function persistWorkspace(ownerId: ObjectId, before: Workspace, after: Workspace, mutationId?: string) {
  const db = await workspaceDatabase();
  const client = await mongoClient();
  const beforeRecords = recordsByGroup(before);
  const afterRecords = recordsByGroup(after);
  const now = new Date();
  const revision = before.revision + 1;
  const settings = after.operations.settings;
  const events = operationActivity(before.operations, after.operations);
  const workspaceSettings = plannerCollection<Meta>(db, 'workspaceSettings');
  try {
    await client.withSession((session) => session.withTransaction(async () => {
      const update = await workspaceSettings.updateOne({ _id: ownerId, revision: before.revision }, {
        $set: { revision, settings, dismissedNotificationIds: after.operations.dismissedNotificationIds,
          payrollSettings: after.payroll.settings, updatedAt: now, ...(mutationId && { lastMutationId: mutationId }) },
        $setOnInsert: { createdAt: now },
      }, { session, upsert: before.revision === 0 });
      if (!update.matchedCount && !update.upsertedCount) throw new HttpError(409, 'The workspace changed in another session. Review the latest data and try again.');
      for (const group of groups) await saveRecords(db, session, ownerId, group, beforeRecords[group], afterRecords[group], now);
      if (events.length) await plannerCollection(db, 'activityHistory').insertMany(events.map((event) => ({ ...event, ownerId, createdAt: now })), { session });
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } }));
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) {
      throw new HttpError(409, 'The workspace changed, or this record already exists. Review the latest data and try again.');
    }
    throw error;
  }
  return { ...after, revision, today: workspaceToday(settings.timezone) };
}
