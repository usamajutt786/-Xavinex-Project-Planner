import { isSalaryConfirmed, salaryBalance, sum, type OutsourcedPayable, type PayrollData } from './payroll';

export interface OutsourcedPaymentRow {
  id: string;
  employeeId: string;
  name: string;
  project?: string;
  projectId?: string;
  amount: number;
  notes: string;
  date?: string;
  method?: string;
  month: string;
  payable?: OutsourcedPayable;
}

export function outsourcedPaymentRows(data: PayrollData): OutsourcedPaymentRow[] {
  const paid = data.payments.filter((payment) => !payment.salaryId);
  const linked = new Set(paid.map((payment) => payment.outsourcedPaymentId));
  const projectByPayable = new Map((data.outsourcedPayables ?? []).map((item) => [item.id, item.projectId]));
  const projectByAgreement = new Map(data.agreements.map((item) => [item.id, item.projectId]));
  return [
    ...paid.map(({ id, employeeId, name, project, amount, notes, date, method, outsourcedPaymentId, agreementId }) => ({
      id, employeeId, name, project, amount, notes, date, method, month: date.slice(0, 7),
      projectId: projectByPayable.get(outsourcedPaymentId ?? '') ?? projectByAgreement.get(agreementId ?? ''),
    })),
    ...(data.outsourcedPayables ?? []).filter((item) => !linked.has(item.id)).map((item) => ({
      id: item.id, employeeId: item.employeeId, name: item.name, project: item.project, projectId: item.projectId, amount: item.amount,
      notes: item.notes, month: item.createdDate.slice(0, 7), payable: item,
    })),
  ];
}

export function payrollCashByMonth(data: PayrollData) {
  const months = new Map<string, { salaries: number; outsourced: number }>();
  for (const payment of data.payments) {
    const month = payment.date.slice(0, 7);
    const totals = months.get(month) ?? { salaries: 0, outsourced: 0 };
    totals[payment.salaryId ? 'salaries' : 'outsourced'] += payment.amount;
    months.set(month, totals);
  }
  return months;
}

export function salaryMonthMetrics(data: PayrollData, month: string) {
  const period = data.periods[month];
  const confirmed = period?.rows.filter((row) => isSalaryConfirmed(period, row))
    .map((row) => salaryBalance(data, period, row)) ?? [];
  return {
    employees: period?.rows.length ?? 0,
    calculated: confirmed.length,
    settled: confirmed.filter((row) => row.status === 'Paid').length,
    expense: sum(confirmed, (row) => row.net - row.carried - row.opening),
    paid: sum(confirmed, (row) => row.transferred),
    pending: sum(confirmed, (row) => row.outstanding),
    regular: sum(confirmed, (row) => row.regular),
    overtime: sum(confirmed, (row) => row.overtime),
    additions: sum(confirmed, (row) => row.additions - row.opening),
    deductions: sum(confirmed, (row) => row.deductions),
  };
}

export function rankOutsourcedPayments(rows: OutsourcedPaymentRow[], group: 'project' | 'resource') {
  const groups = new Map<string, { name: string; amount: number }>();
  const projectIds = new Map<string, string | null>();
  for (const { project, projectId, date } of rows) {
    if (!date || !project || !projectId) continue;
    if (!projectIds.has(project)) projectIds.set(project, projectId);
    else if (projectIds.get(project) !== projectId) projectIds.set(project, null);
  }
  for (const row of rows) {
    if (!row.date) continue;
    const name = group === 'project' ? row.project || 'No project recorded' : row.name;
    const projectId = row.projectId ?? projectIds.get(name);
    const key = group === 'resource' ? row.employeeId : projectId ? 'project:' + projectId : 'name:' + name;
    const current = groups.get(key);
    groups.set(key, { name, amount: (current?.amount ?? 0) + row.amount });
  }
  return [...groups].map(([id, item]) => ({ id, ...item })).sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
}
