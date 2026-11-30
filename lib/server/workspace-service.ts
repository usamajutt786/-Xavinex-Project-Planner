import { plannerCollection } from './database';
import { isDeepStrictEqual } from 'node:util';
import type { ObjectId } from 'mongodb';
import { z } from 'zod';
import { demoReferences, removeDemoOperations, removeDemoPayroll } from '../demo-cleanup';
import { isSalaryConfirmed, salaryBalance, validateSalary, type PayrollData } from '../payroll';
import { applyAutomaticMaintenanceExpirations, synchronizeEmployeeSchedules } from '../scheduling-engine';
import type { OperationsState } from '../types';
import { recordGroups, type Workspace } from '../workspace';
import { HttpError } from './http';
import { applyOperationsPatch, validateOperations } from './operations-service';
import { applyCompletedMilestones, applyPayrollCommand, commandSchema } from './payroll-service';
import { audit, compensation, id, operationPatch, operations, payrollBackup } from './schemas';
import { loadWorkspace, persistWorkspace, workspaceDatabase, workspaceToday } from './workspace-repository';

const input = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('operations'), patch: operationPatch,
    compensation: z.strictObject({ employeeId: id, value: compensation }).optional() }),
  z.strictObject({ kind: z.literal('payroll'), command: commandSchema, audit: audit.omit({ date: true }) }),
  z.strictObject({ kind: z.literal('import'), operations: operations.optional(), payroll: payrollBackup.optional() }),
]);
const mutation = z.strictObject({ revision: z.number().int().min(0), mutationId: z.uuid(), input });

function applyAutomaticUpdates(workspace: Workspace) {
  const operations = applyAutomaticMaintenanceExpirations(synchronizeEmployeeSchedules(workspace.operations, workspace.today), workspace.today);
  const payroll = applyCompletedMilestones(workspace.payroll, operations);
  return operations === workspace.operations && payroll === workspace.payroll ? workspace : { ...workspace, operations, payroll };
}

export async function readWorkspace(ownerId: ObjectId) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { workspace } = await loadWorkspace(ownerId);
    const next = applyAutomaticUpdates(workspace);
    if (next === workspace) return workspace;
    try {
      return await persistWorkspace(ownerId, workspace, next);
    } catch (error) {
      if (!(error instanceof HttpError) || error.status !== 409) throw error;
    }
  }
  throw new HttpError(409, 'The workspace is changing. Try again.');
}

function appendNew<T extends { id: string }>(current: T[], incoming: T[]) {
  const ids = new Set(current.map((item) => item.id));
  return [...current, ...incoming.filter((item) => !ids.has(item.id))];
}

function mergeLegacy(current: Workspace, operations?: OperationsState, payroll?: PayrollData) {
  if (!operations && !payroll) throw new HttpError(400, 'Choose a workspace backup containing records.');
  const refs = demoReferences(operations);
  const legacy = operations && removeDemoOperations(operations, refs);
  const legacyPayroll = payroll && removeDemoPayroll(payroll, refs);
  const existing = current.operations;
  const fresh = current.revision === 0;
  const result: OperationsState = legacy ? {
    ...existing, settings: fresh ? legacy.settings : existing.settings,
    projects: appendNew(existing.projects, legacy.projects), employees: appendNew(existing.employees, legacy.employees),
    assignments: appendNew(existing.assignments, legacy.assignments),
    maintenanceRecords: appendNew(existing.maintenanceRecords, legacy.maintenanceRecords),
    dismissedNotificationIds: [...new Set([...existing.dismissedNotificationIds, ...legacy.dismissedNotificationIds])],
  } : existing;

  const stored = current.payroll;
  if (!legacyPayroll) return { operations: result, payroll: stored };
  const payrollIsEmpty = !Object.keys(stored.compensation).length && !Object.keys(stored.periods).length && !stored.payments.length
    && !stored.agreements.length && !stored.loans.length && !stored.outsourcedPayables?.length && !stored.audit.length;
  if (!payrollIsEmpty) {
    const alreadyPresent = [
      ...legacyPayroll.payments.map((entry) => stored.payments.some((item) => item.id === entry.id)),
      ...legacyPayroll.agreements.map((entry) => stored.agreements.some((item) => item.id === entry.id)),
      ...legacyPayroll.loans.map((entry) => stored.loans.some((item) => item.id === entry.id)),
      ...(legacyPayroll.outsourcedPayables ?? []).map((entry) => stored.outsourcedPayables?.some((item) => item.id === entry.id)),
      ...Object.keys(legacyPayroll.periods).map((month) => Boolean(stored.periods[month])),
      ...Object.keys(legacyPayroll.compensation).map((id) => Boolean(stored.compensation[id])),
    ].every(Boolean);
    if (!alreadyPresent) throw new HttpError(409, 'Import payroll into an empty payroll workspace to keep salary and ledger history consistent.');
    return { operations: result, payroll: stored };
  }
  validateImportedPayroll(legacyPayroll, result, current.today);
  return { operations: result, payroll: legacyPayroll };
}

function validateImportedPayroll(data: PayrollData, ops: OperationsState, today: string) {
  const salaries = new Map(Object.entries(data.periods).flatMap(([month, period]) => period.rows.map((row) => [row.id, { month, row }] as const)));
  const employees = new Set(ops.employees.map((item) => item.id));
  const projects = new Set(ops.projects.map((item) => item.id));
  const payablePayments = new Set<string>();
  const transactions = new Set<string>();
  const installments = new Map<string, number>();
  try {
    for (const id of Object.keys(data.compensation)) {
      if (!employees.has(id) && !Array.from(salaries.values()).some(({ row }) => row.employeeId === id)) {
        throw new Error('Include team records for the imported compensation.');
      }
    }
    for (const [month, period] of Object.entries(data.periods)) {
      if (period.month !== month || new Set(period.rows.map((row) => row.employeeId)).size !== period.rows.length
        || period.rows.some((row) => row.id !== `${month}/${row.employeeId}`)) throw new Error('The backup contains an invalid salary snapshot.');
      for (const row of period.rows) {
        if (new Set(row.carries.map((item) => item.from)).size !== row.carries.length || row.carries.some((carry) => {
          const source = salaries.get(carry.from);
          return !source || source.month >= month || source.row.employeeId !== row.employeeId || carry.amount <= 0;
        })) throw new Error('The backup contains an invalid carried salary balance.');
        validateSalary(data, period, row, isSalaryConfirmed(period, row));
        const balance = salaryBalance(data, period, row);
        if (balance.moved > 0 && (!isSalaryConfirmed(period, row) || balance.net < balance.transferred + balance.moved)) {
          throw new Error('The backup contains a salary with an invalid carry-forward balance.');
        }
      }
    }
    for (const payment of data.payments) {
      if (payment.date > today) throw new Error('The backup contains a future payment.');
      if (payment.transaction.trim()) {
        const key = JSON.stringify([payment.method, payment.transaction.toLowerCase().trim()]);
        if (transactions.has(key)) throw new Error('The backup contains duplicate payment transactions.');
        transactions.add(key);
      }
      if (payment.salaryId) {
        const item = salaries.get(payment.salaryId);
        if (!item || item.month !== payment.period || item.row.employeeId !== payment.employeeId
          || !isSalaryConfirmed(data.periods[item.month], item.row)) throw new Error('The backup contains a payment without a confirmed salary.');
      }
      if (payment.outsourcedPaymentId) {
        const item = data.outsourcedPayables?.find((record) => record.id === payment.outsourcedPaymentId);
        if (!item || item.employeeId !== payment.employeeId || item.amount !== payment.amount || payablePayments.has(item.id)) {
          throw new Error('The backup contains an invalid outsourced payment.');
        }
        payablePayments.add(item.id);
      }
      if (payment.agreementId) {
        const agreement = data.agreements.find((item) => item.id === payment.agreementId && item.employeeId === payment.employeeId);
        const part = agreement?.installments.find((item) => item.id === payment.installmentId);
        if (!agreement || !part) throw new Error('The backup contains a payment without an agreement installment.');
        const key = JSON.stringify([agreement.id, part.id]);
        const amount = (installments.get(key) ?? 0) + payment.amount;
        if (amount > part.amount) throw new Error('The backup contains an overpaid installment.');
        installments.set(key, amount);
      }
    }
    for (const item of data.outsourcedPayables ?? []) {
      if ((!employees.has(item.employeeId) || !projects.has(item.projectId)) && !payablePayments.has(item.id)) {
        throw new Error('Include team and project records for outstanding outsourced payments.');
      }
    }
  } catch (error) {
    throw new HttpError(422, error instanceof Error ? error.message : 'The payroll backup is inconsistent.');
  }
}

export async function changeWorkspace(ownerId: ObjectId, raw: unknown) {
  const parsed = mutation.safeParse(raw);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path.join('.');
    throw new HttpError(422, field ? `Check the submitted value for ${field}.` : 'Check the submitted workspace records.');
  }
  const { revision, mutationId, input } = parsed.data;
  const { workspace, lastMutationId } = await loadWorkspace(ownerId);
  if (lastMutationId === mutationId) return workspace;
  if (revision !== workspace.revision) throw new HttpError(409, 'The workspace changed in another session. Review the latest data and try again.');
  const current = applyAutomaticUpdates(workspace);
  if (current !== workspace) {
    await persistWorkspace(ownerId, workspace, current);
    throw new HttpError(409, 'The schedule, maintenance, or payment milestones have changed. Review the latest workspace and try again.');
  }
  let { operations, payroll } = current;
  if (input.kind === 'operations') {
    for (const group of recordGroups) {
      const old = new Set(current.operations[group].map((record) => record.id));
      if (input.patch[group]?.remove.some((id) => !old.has(id))) throw new HttpError(404, 'A record is unavailable in this workspace.');
    }
    operations = validateOperations(current.operations, applyOperationsPatch(current.operations, input.patch), current.today);
    if (input.compensation) {
      const { employeeId, value } = input.compensation;
      const employee = operations.employees.find((item) => item.id === employeeId);
      if (!employee || value.mode !== (employee.employmentType === 'outsourced' ? 'project' : 'monthly')) {
        throw new HttpError(422, 'Choose a valid employee and compensation type.');
      }
      payroll = { ...payroll, compensation: { ...payroll.compensation, [employeeId]: value },
        audit: [...payroll.audit, { date: new Date().toISOString(), action: 'Updated basic salary', subject: employee.name }] };
    }
    if (input.patch.employees?.remove.length) {
      const compensation = { ...payroll.compensation };
      for (const id of input.patch.employees.remove) delete compensation[id];
      payroll = { ...payroll, compensation };
    }
  } else if (input.kind === 'payroll') {
    const next = applyPayrollCommand(payroll, operations, current.today, input.command);
    if (!isDeepStrictEqual(next, payroll)) payroll = { ...next, audit: [
      ...next.audit, { ...input.audit, date: new Date().toISOString() },
    ] };
  } else {
    const next = mergeLegacy(current, input.operations, input.payroll);
    operations = validateOperations(current.operations, next.operations, workspaceToday(next.operations.settings.timezone), true);
    payroll = next.payroll;
  }
  const next = applyAutomaticUpdates({ ...current, today: workspaceToday(operations.settings.timezone), operations, payroll });
  return isDeepStrictEqual(workspace, next) ? workspace : persistWorkspace(ownerId, workspace, next, mutationId);
}

export async function expireMaintenance() {
  const db = await workspaceDatabase();
  const latestDate = workspaceToday('Pacific/Kiritimati');
  const owners = await plannerCollection(db, 'maintenanceRecords').distinct('ownerId', {
    status: { $in: ['active', 'expiring_soon', 'expired', 'extended'] }, onHold: { $ne: true }, endDate: { $lt: latestDate },
  });
  let count = 0;
  let failed = 0;
  for (const ownerId of owners) {
    try { await readWorkspace(ownerId); count++; } catch { failed++; }
  }
  return { checked: count, failed };
}
