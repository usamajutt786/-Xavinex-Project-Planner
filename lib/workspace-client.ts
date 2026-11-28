import type { Compensation, PayrollData } from './payroll';
import type { PayrollCommand } from './payroll-command';
import type { OperationsState } from './types';
import type { OperationsPatch, Workspace } from './workspace';

export type WorkspaceInput =
  | { kind: 'operations'; patch: OperationsPatch; compensation?: { employeeId: string; value: Compensation } }
  | { kind: 'payroll'; command: PayrollCommand; audit: { action: string; subject: string } }
  | { kind: 'import'; operations?: OperationsState; payroll?: PayrollData };

export class WorkspaceRequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function requestWorkspace(payload?: { input: WorkspaceInput; revision: number; mutationId: string }): Promise<Workspace> {
  const response = await fetch('/api/workspace', payload ? {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  } : { cache: 'no-store' });
  if (response.status === 401) {
    window.location.replace('/login');
    throw new Error('Your session has expired. Sign in again.');
  }
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new WorkspaceRequestError(response.status, result?.error ?? 'The workspace could not be saved. Try again.');
  }
  return response.json();
}

