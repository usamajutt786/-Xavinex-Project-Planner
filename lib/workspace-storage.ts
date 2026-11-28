import type { PayrollData } from './payroll';
import type { OperationsState } from './types';
import { demoReferences, removeDemoOperations, removeDemoPayroll } from './demo-cleanup';

export const workspaceKeys = {
  operations: 'xavinex_planner_state_v1',
  payroll: 'xavinex_payroll_demo_v1',
} as const;

const sampleOperationsKey = 'xavinex_sample_operations_v1';
const samplePayrollKey = 'xavinex_sample_payroll_v1';

export function parseStoredOperations(raw: string | null): OperationsState | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as OperationsState | null;
    if (!value || !Array.isArray(value.projects) || !Array.isArray(value.employees) || !Array.isArray(value.assignments)
      || !Array.isArray(value.maintenanceRecords) || !value.settings) return null;
    return value;
  } catch {
    return null;
  }
}

function parseStoredPayroll(raw: string | null): PayrollData | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as PayrollData | null;
    return value && value.settings && value.compensation && value.periods && Array.isArray(value.payments)
      && Array.isArray(value.loans) && Array.isArray(value.agreements) && Array.isArray(value.audit) ? value : null;
  } catch {
    return null;
  }
}

type WorkspaceStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function retireSampleWorkspace(storage: WorkspaceStorage, tabStorage?: Pick<Storage, 'removeItem'>) {
  const rawOperations = storage.getItem(sampleOperationsKey);
  const rawPayroll = storage.getItem(samplePayrollKey);
  const operations = parseStoredOperations(rawOperations);
  const payroll = parseStoredPayroll(rawPayroll);
  const refs = demoReferences(operations ?? undefined);

  if (rawPayroll !== null) {
    const remaining = payroll && removeDemoPayroll(payroll, refs);
    if (remaining && (Object.keys(remaining.compensation).length || Object.keys(remaining.periods).length
      || remaining.payments.length || remaining.loans.length || remaining.agreements.length || remaining.outsourcedPayables?.length)) {
      const serialized = JSON.stringify(remaining);
      if (serialized !== rawPayroll) storage.setItem(samplePayrollKey, serialized);
    } else {
      storage.removeItem(samplePayrollKey);
    }
  }

  if (rawOperations !== null) {
    const remaining = operations && removeDemoOperations(operations, refs);
    if (remaining && (remaining.projects.length || remaining.employees.length || remaining.assignments.length || remaining.maintenanceRecords.length)) {
      // Keep independently entered records recoverable in their original store.
      const serialized = JSON.stringify(remaining);
      if (serialized !== rawOperations) storage.setItem(sampleOperationsKey, serialized);
    } else {
      storage.removeItem(sampleOperationsKey);
    }
  }

  storage.removeItem('xavinex_sample_content_version');
  storage.removeItem('xavinex_workspace_preference_v1');
  tabStorage?.removeItem('xavinex_workspace_mode_v2');
  tabStorage?.removeItem('xavinex_sample_workspace');
}

export function cleanRetiredWorkspaceMode() {
  const url = new URL(window.location.href);
  if (['sample', 'company'].includes(url.searchParams.get('workspace') ?? '')) {
    url.searchParams.delete('workspace');
    window.history.replaceState(window.history.state, '', url);
  }
}

export function readLegacyWorkspace(storage: Pick<Storage, 'getItem'>, retired = false) {
  const operations = parseStoredOperations(storage.getItem(retired ? sampleOperationsKey : workspaceKeys.operations));
  const payroll = parseStoredPayroll(storage.getItem(retired ? samplePayrollKey : workspaceKeys.payroll));
  const refs = demoReferences(operations ?? undefined);
  return {
    operations: operations ? removeDemoOperations(operations, refs) : undefined,
    payroll: payroll ? removeDemoPayroll(payroll, refs) : undefined,
  };
}
