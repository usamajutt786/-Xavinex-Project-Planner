import type { OperationsState } from './types';
import type { PayrollData } from './payroll';

export interface Workspace {
  revision: number;
  today: string;
  operations: OperationsState;
  payroll: PayrollData;
}

export const recordGroups = ['projects', 'employees', 'assignments', 'maintenanceRecords'] as const;
type Group = typeof recordGroups[number];
type RecordChanges<T> = { put: T[]; remove: string[] };

export type OperationsPatch = {
  [K in Group]?: RecordChanges<OperationsState[K][number]>
} & Pick<Partial<OperationsState>, 'settings' | 'dismissedNotificationIds'>;

function recordChanges<T extends { id: string }>(before: T[], after: T[]): RecordChanges<T> | undefined {
  const prior = new Map(before.map((item) => [item.id, item]));
  const put = after.filter((item) => JSON.stringify(item) !== JSON.stringify(prior.get(item.id)));
  const current = new Set(after.map((item) => item.id));
  const remove = before.filter((item) => !current.has(item.id)).map((item) => item.id);
  return put.length || remove.length ? { put, remove } : undefined;
}

export function operationsPatch(before: OperationsState, after: OperationsState): OperationsPatch {
  return {
    projects: recordChanges(before.projects, after.projects),
    employees: recordChanges(before.employees, after.employees),
    assignments: recordChanges(before.assignments, after.assignments),
    maintenanceRecords: recordChanges(before.maintenanceRecords, after.maintenanceRecords),
    settings: before.settings === after.settings ? undefined : after.settings,
    dismissedNotificationIds: before.dismissedNotificationIds === after.dismissedNotificationIds ? undefined : after.dismissedNotificationIds,
  };
}


export interface ProjectActivity {
  id: string;
  entity: 'projects' | 'maintenanceRecords';
  createdAt: string;
  action: 'created' | 'updated' | 'deleted';
  details?: { from?: string; to?: string; previousEndDate?: string; endDate?: string };
}
