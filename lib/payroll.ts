import { employeeRole } from './employee-roles';
import type { Employee, OperationsState } from './types';

export const additionCategories = [
  'Performance bonus', 'Project completion bonus', 'Project incentive',
  'Subscription reimbursement', 'Travel reimbursement', 'Previous outstanding salary', 'Other allowance',
];
export const arrangements = ['On project completion', 'Advance and completion', 'Milestones', 'Custom installments'] as const;

export interface PayrollSettings {
  currency: 'PKR';
  dailyHours: number;
  workingDays: number[];
  overtimeMultiplier: number;
  hoursMode: 'calendar' | 'manual';
  manualHours: number;
  payDay: number;
  rounding: 'paisa' | 'rupee';
  categories: string[];
  deductionCategories: string[];
  methods: string[];
}

export interface Compensation {
  mode: 'monthly' | 'project';
  monthlySalary: number;
  dailyHours?: number;
  useTeamWorkingDays?: boolean;
  overtime: boolean;
  multiplier?: number;
  startDate?: string;
  paymentMethod: string;
  bankAccount?: string;
  projectAmount: number;
  paymentTerms?: string;
}

interface Adjustment {
  id: string;
  amount: number;
  category: string;
  description: string;
  date: string;
  notes: string;
}

export interface Addition extends Adjustment { approved: boolean }

export interface SalaryExtras {
  bonus: number;
  subscription: number;
  incentive: number;
  previous: number;
  deduction: number;
  recognition?: number;
  otherAddition?: number;
  otherDeduction?: number;
}

export const noSalaryExtras: SalaryExtras = { bonus: 0, subscription: 0, incentive: 0, previous: 0, deduction: 0, recognition: 0, otherAddition: 0, otherDeduction: 0 };
export const simplePaymentMethods = ['Bank Transfer', 'Cash'] as const;

export function payrollId() {
  return globalThis.crypto.randomUUID?.() ?? Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),
    (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export interface SalaryRow {
  id: string;
  employeeId: string;
  name: string;
  role: string;
  outsourced: boolean;
  basic: number;
  expected: number;
  actualHours?: number;
  regular: number;
  leave: number;
  paidAdjustment: number;
  overtime: number;
  overtimeApproved: boolean;
  overtimeEligible: boolean;
  multiplier: number;
  rateSnapshot?: { regular: number; overtime: number };
  additions: Addition[];
  deductions: Adjustment[];
  repayments: { loanId: string; amount: number }[];
  carries: { from: string; amount: number }[];
  method: string;
  hold: boolean;
  confirmedAt?: string | null;
  addedAfterFinalization?: true;
  extras?: SalaryExtras;
}

export interface PayrollPeriod {
  month: string;
  status: 'Draft' | 'Ready for Payment' | 'Finalized';
  expectedOverride?: number;
  dueDate: string;
  rounding: PayrollSettings['rounding'];
  rows: SalaryRow[];
  finalizedAt?: string;
  recoveredPreviously?: boolean;
}

export interface Loan {
  id: string;
  employeeId: string;
  name: string;
  kind: 'Advance' | 'Loan';
  date: string;
  amount: number;
  monthly: number;
  notes: string;
}

export interface Installment {
  id: string;
  name: string;
  amount: number;
  trigger: 'date' | 'completion' | 'milestone';
  expectedDate: string;
  reachedDate?: string;
}

export interface Agreement {
  id: string;
  projectId: string;
  projectName: string;
  employeeId: string;
  name: string;
  role: string;
  amount: number;
  arrangement: (typeof arrangements)[number];
  terms: string;
  notes: string;
  method: string;
  installments: Installment[];
}

export interface Payment {
  id: string;
  salaryId?: string;
  agreementId?: string;
  installmentId?: string;
  standaloneOutsourced?: true;
  outsourcedPaymentId?: string;
  employeeId: string;
  name: string;
  role: string;
  project?: string;
  period?: string;
  amount: number;
  date: string;
  method: string;
  reference: string;
  transaction: string;
  notes: string;
  proof?: { name: string; data: string };
}

export interface OutsourcedPayable {
  id: string;
  employeeId: string;
  name: string;
  role: string;
  projectId: string;
  project: string;
  amount: number;
  notes: string;
  createdDate: string;
}

export interface PayrollData {
  settings: PayrollSettings;
  compensation: Record<string, Compensation>;
  periods: Record<string, PayrollPeriod>;
  payments: Payment[];
  loans: Loan[];
  agreements: Agreement[];
  outsourcedPayables?: OutsourcedPayable[];
  audit: { date: string; action: string; subject: string }[];
  demoSeeded?: boolean;
}

export function emptyPayroll(): PayrollData {
  return {
    settings: {
      currency: 'PKR', dailyHours: 8, workingDays: [1, 2, 3, 4, 5],
      overtimeMultiplier: 1.25, hoursMode: 'calendar', manualHours: 176, payDay: 28, rounding: 'paisa',
      categories: [...additionCategories], deductionCategories: ['Advance salary', 'Loan', 'Other deduction'],
      methods: ['Bank transfer', 'Cash', 'Digital wallet', 'Other'],
    },
    compensation: {}, periods: {}, payments: [], loans: [], agreements: [], audit: [],
  };
}

export function defaultCompensation(employee?: Employee): Compensation {
  return {
    mode: employee?.employmentType === 'outsourced' ? 'project' : 'monthly',
    monthlySalary: 0, overtime: true, paymentMethod: '', projectAmount: 0,
  };
}

export function decimal(value: string | number) {
  const match = /^(\d{1,10})(?:\.(\d{0,2}))?$/.exec(String(value));
  if (!match) throw new Error('Enter a non-negative number with up to two decimal places.');
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

export function positive(value: string | number) {
  const amount = decimal(value);
  if (amount <= 0) throw new Error('Enter an amount greater than zero.');
  return amount;
}

function scaled(value: number) { return BigInt(decimal(value)); }
function divide(numerator: bigint, denominator: bigint) {
  return Number((numerator + denominator / BigInt(2)) / denominator);
}

export const sum = <T>(items: readonly T[], getValue: (item: T) => number) =>
  items.reduce((total, item) => total + getValue(item), 0);

export const isoMonth = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && value >= '1900-01';
export function isoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = new Date(value + 'T12:00:00Z');
  return !Number.isNaN(+time) && time.toISOString().slice(0, 10) === value;
}

export function monthOffset(month: string, offset: number) {
  const date = new Date(month + '-01T12:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

export function monthDays(month: string) {
  const next = new Date(month + '-01T12:00:00Z');
  next.setUTCMonth(next.getUTCMonth() + 1, 0);
  return next.getUTCDate();
}

export function dayInMonth(month: string, day: number) {
  return month + '-' + String(Math.min(day, monthDays(month))).padStart(2, '0');
}

export function expectedHours(month: string, employee: Employee, data: PayrollData, operations: OperationsState) {
  const { settings } = data;
  if (settings.hoursMode === 'manual') return settings.manualHours;
  const daily = data.compensation[employee.id]?.dailyHours ?? settings.dailyHours;
  const days = data.compensation[employee.id]?.useTeamWorkingDays && employee.workingDays?.length ? employee.workingDays : settings.workingDays;
  let working = 0;
  for (let day = 1; day <= monthDays(month); day++) {
    const date = dayInMonth(month, day);
    if (days.includes(new Date(date + 'T12:00:00Z').getUTCDay())
      && !operations.settings.holidays.some((holiday) => holiday.date === date)) working++;
  }
  return decimal(daily) * working / 100;
}

function eligibleSalaryRows(data: PayrollData, operations: OperationsState, month: string, override?: number) {
  const lastDate = dayInMonth(month, 31);
  return operations.employees.flatMap((employee): SalaryRow[] => {
    const { id, name, active, employmentType, availabilityDate } = employee;
    const config = data.compensation[id] ?? defaultCompensation(employee);
    const outsourced = employmentType === 'outsourced';
    const start = config.startDate ?? availabilityDate;
    if (!active || outsourced || (start && start > lastDate)) return [];
    return [snapshotRates({
      id: `${month}/${id}`, employeeId: id, name, role: employeeRole(employee), outsourced,
      basic: config.monthlySalary, expected: override ?? expectedHours(month, employee, data, operations),
      regular: 0, leave: 0, paidAdjustment: 0, overtime: 0, overtimeApproved: false,
      overtimeEligible: true, multiplier: 1.25,
      additions: [], deductions: [], repayments: [], carries: [], hold: false,
      method: config.paymentMethod || data.settings.methods[0],
    })];
  });
}

export function createPeriod(data: PayrollData, operations: OperationsState, month: string, override?: number): PayrollData {
  if (!isoMonth(month)) throw new Error('Select a valid payroll month.');
  if (data.periods[month]) throw new Error('A payroll period already exists for this month.');
  if (override !== undefined && positive(override) > 100_000) throw new Error('Expected hours cannot exceed 1,000 per month.');
  const rows = eligibleSalaryRows(data, operations, month, override);
  if (!rows.length) throw new Error('No active employees are eligible for this month.');
  return { ...data, periods: { ...data.periods, [month]: {
    month, status: 'Draft', expectedOverride: override, rows,
    dueDate: dayInMonth(month, data.settings.payDay), rounding: data.settings.rounding,
  } } };
}

export function addEligibleEmployees(data: PayrollData, operations: OperationsState, month: string) {
  const period = data.periods[month];
  if (!period) throw new Error('Generate payroll for this month before syncing employees.');
  const existingIds = new Set(period.rows.map((row) => row.employeeId));
  const added = eligibleSalaryRows(data, operations, month, period.expectedOverride)
    .filter((row) => !existingIds.has(row.employeeId))
    .map((row): SalaryRow => ({
      ...row,
      confirmedAt: null,
      ...(period.status === 'Finalized' && { addedAfterFinalization: true }),
    }));
  return added.length ? { ...data, periods: { ...data.periods, [month]: { ...period, rows: [...period.rows, ...added] } } } : data;
}

function salaryRates(row: SalaryRow) {
  const expected = scaled(row.expected);
  if (!expected) return { regular: 0, overtime: 0 };
  const basic = BigInt(row.basic);
  return {
    regular: divide(basic * BigInt(100), expected),
    overtime: row.overtimeEligible ? divide(basic * scaled(row.multiplier), expected) : 0,
  };
}

export function actualWorkingHours(row: SalaryRow) {
  // Earlier records could store total hours in the regular field and overtime separately.
  return row.actualHours ?? (row.regular > row.expected ? row.regular : (decimal(row.regular) + decimal(row.overtime)) / 100);
}

export function withActualWorkingHours(row: SalaryRow, actualHours: number): SalaryRow {
  const total = decimal(actualHours);
  if (total > 100_000) throw new Error('Hours must be between 0 and 1,000.');
  const expected = decimal(row.expected);
  const regular = Math.min(total, expected);
  const overtime = total - regular;
  return {
    ...row, actualHours, regular: regular / 100, overtime: overtime / 100,
    overtimeEligible: true, overtimeApproved: overtime > 0, multiplier: 1.25,
  };
}

function snapshotRates(row: SalaryRow): SalaryRow {
  const salary = row.actualHours === undefined ? row : withActualWorkingHours(row, row.actualHours);
  return { ...salary, rateSnapshot: salaryRates(salary) };
}

export function calculateSalary(row: SalaryRow, rounding: PayrollPeriod['rounding']) {
  const expected = scaled(row.expected);
  const worked = scaled(row.regular);
  const eligible = worked + scaled(row.leave) + scaled(row.paidAdjustment);
  const regularHours = eligible < expected ? eligible : expected;
  const basic = BigInt(row.basic);
  const multiplier = scaled(row.multiplier);
  const rates = salaryRates(row);
  const normalRate = rates.regular;
  const overtimeRate = rates.overtime;
  const regular = expected ? divide(basic * regularHours, expected) : 0;
  const overtime = expected && row.overtimeEligible && row.overtimeApproved
    ? divide(basic * multiplier * scaled(row.overtime), expected * BigInt(100)) : 0;
  const approved = row.additions.filter((entry) => entry.approved);
  const extras = row.extras ?? noSalaryExtras;
  const bonuses = sum(approved.filter((entry) => /bonus|incentive/i.test(entry.category)), (entry) => entry.amount) + extras.bonus + extras.incentive + (extras.recognition ?? 0);
  const additions = sum(approved, (entry) => entry.amount) + extras.bonus + extras.incentive + extras.subscription + extras.previous + (extras.recognition ?? 0) + (extras.otherAddition ?? 0);
  const opening = sum(approved.filter((entry) => entry.category === 'Previous outstanding salary'), (entry) => entry.amount) + extras.previous;
  const carried = sum(row.carries, (entry) => entry.amount);
  const deductions = sum(row.deductions, (entry) => entry.amount) + sum(row.repayments, (entry) => entry.amount) + extras.deduction + (extras.otherDeduction ?? 0);
  const gross = regular + overtime + additions + carried;
  const newEarnings = regular + overtime + additions - opening - deductions;
  const roundedEarnings = rounding === 'rupee' ? Math.round(newEarnings / 100) * 100 : newEarnings;
  const net = roundedEarnings + opening + carried;
  return { net, gross, regular, overtime, bonuses, additions, carried, opening, deductions, normalRate, overtimeRate,
    totalHours: actualWorkingHours(row), regularHours: Number(worked < expected ? worked : expected) / 100,
    overtimeHours: row.overtime, shortfallHours: Number(worked < expected ? expected - worked : BigInt(0)) / 100,
    eligibleHours: Number(regularHours) / 100 };
}

export function outgoingCarries(data: PayrollData, salaryId: string) {
  return Object.values(data.periods).flatMap((period) => period.rows.flatMap((row) =>
    row.carries.filter((carry) => carry.from === salaryId)
      .map((carry) => ({ ...carry, month: period.month, salaryId: row.id }))));
}

export function salaryBalance(data: PayrollData, period: PayrollPeriod, row: SalaryRow) {
  const calc = calculateSalary(row, period.rounding);
  const transferred = sum(data.payments.filter((payment) => payment.salaryId === row.id), (payment) => payment.amount);
  const moved = sum(outgoingCarries(data, row.id), (carry) => carry.amount);
  const outstanding = Math.max(0, calc.net - transferred - moved);
  const status = !outstanding && moved ? 'Carried Forward' : !outstanding ? (transferred ? 'Paid' : 'No payment due')
    : row.hold ? 'On Hold' : transferred ? 'Partially Paid' : 'Pending';
  const rates = isSalaryConfirmed(period, row) ? row.rateSnapshot : undefined;
  return { ...calc, transferred, moved, outstanding, status,
    normalRate: rates?.regular ?? calc.normalRate, overtimeRate: rates?.overtime ?? calc.overtimeRate };
}

export function loanBalance(data: PayrollData, loan: Loan, excludingMonth?: string) {
  const periods = Object.values(data.periods).filter((period) => period.month !== excludingMonth);
  const applied = periods.flatMap((period) =>
    period.rows.flatMap((row) => row.repayments.filter((entry) => entry.loanId === loan.id)
      .map((entry) => ({ ...entry, month: period.month,
        recovered: !!row.confirmedAt || period.status === 'Finalized' || !!period.recoveredPreviously,
        reserved: !!row.confirmedAt || period.status !== 'Draft' || !!period.recoveredPreviously }))));
  const recovered = sum(applied.filter((entry) => entry.recovered), (entry) => entry.amount);
  const reserved = sum(applied.filter((entry) => entry.reserved), (entry) => entry.amount);
  return { recovered, reserved, remaining: loan.amount - recovered, applied };
}

export function validateSalary(data: PayrollData, period: PayrollPeriod, row: SalaryRow, approving = false) {
  if (approving && row.basic > 0 && row.expected <= 0) throw new Error(`Set expected hours for ${row.name}.`);
  if (approving && Object.values(data.periods).some((item) => item.month > period.month
    && item.rows.some((salary) => salary.employeeId === row.employeeId && salary.additions.some((entry) =>
      entry.approved && entry.category === 'Previous outstanding salary' && entry.date.startsWith(period.month))))) {
    throw new Error(`${row.name} has an opening balance for this month in a later period. Resolve it before approving this salary.`);
  }
  const { net, deductions, regular, overtime, additions, opening, transferred, moved } = salaryBalance(data, period, row);
  if ((approving || transferred > 0 || moved > 0) && deductions > regular + overtime + additions - opening) throw new Error('Deductions exceed new earnings. Use a smaller deduction or add approved earnings first.');
  if ((approving || transferred > 0 || moved > 0) && net < transferred + moved) throw new Error('Net pay cannot fall below confirmed transfers and carried balances.');
  const importedBalances = row.additions.filter((entry) => entry.approved && entry.category === 'Previous outstanding salary');
  for (const entry of importedBalances) {
    const originalMonth = entry.date.slice(0, 7);
    if (!isoDate(entry.date) || originalMonth >= period.month) throw new Error('Use a date in the original month for previous outstanding salary.');
    if (data.periods[originalMonth]?.rows.some((item) => item.employeeId === row.employeeId)) {
      throw new Error('This salary has an original record. Use the carry-forward action in that period.');
    }
    const duplicates = (item: SalaryRow) => item.additions.filter((addition) =>
      addition.approved && addition.category === 'Previous outstanding salary' && addition.date.startsWith(originalMonth));
    if (duplicates(row).length > 1 || Object.values(data.periods).some((item) =>
      item.rows.some((candidate) => candidate.id !== row.id && candidate.employeeId === row.employeeId && duplicates(candidate).length))) {
      throw new Error('This opening salary balance has already been recorded.');
    }
  }
  for (const repayment of row.repayments) {
    const loan = data.loans.find((item) => item.id === repayment.loanId);
    if (!loan || loan.employeeId !== row.employeeId || loan.date > dayInMonth(period.month, 31)
      || row.repayments.filter((p) => p.loanId === loan.id).length !== 1
      || repayment.amount <= 0 || repayment.amount > loan.amount - loanBalance(data, loan, period.month).reserved) {
      throw new Error('This repayment exceeds the available balance or is already applied.');
    }
  }
}

export function editSalary(data: PayrollData, month: string, rowId: string, change: (row: SalaryRow) => SalaryRow) {
  const period = data.periods[month];
  if (period?.status !== 'Draft') throw new Error('Only draft salary details can be edited.');
  const current = period.rows.find((row) => row.id === rowId);
  if (!current || current.confirmedAt) throw new Error('Only unconfirmed salary details can be edited.');
  const row = snapshotRates(change(current));
  if (period.recoveredPreviously && JSON.stringify(row.repayments) !== JSON.stringify(current.repayments)) {
    throw new Error('Posted repayments are locked after finalization.');
  }
  validateSalary(data, period, row);
  return { ...data, periods: { ...data.periods, [month]: { ...period, rows: period.rows.map((item) => item.id === rowId ? row : item) } } };
}

export function isSalaryConfirmed(period: PayrollPeriod, row: SalaryRow) {
  return !row.hold && (Boolean(row.confirmedAt) || (row.confirmedAt === undefined && period.status !== 'Draft'));
}

export function isPendingSupplementalSalary(row: SalaryRow) {
  return row.addedAfterFinalization === true && row.confirmedAt === null;
}

export function reviewSalary(
  data: PayrollData, month: string, original: SalaryRow,
  values: { actualHours: number; extras: SalaryExtras },
  confirmedAt?: string,
) {
  const period = data.periods[month];
  const current = period?.rows.find((row) => row.id === original.id);
  if (!current || JSON.stringify(current) !== JSON.stringify(original)) {
    throw new Error('This salary changed. Reopen it to see the latest amounts.');
  }
  const confirmed = isSalaryConfirmed(period, current);
  const balance = salaryBalance(data, period, current);
  if ((confirmed && (!confirmedAt || balance.transferred > 0 || balance.moved > 0)) || balance.status === 'Paid') {
    throw new Error('This salary payment has already been recorded or its balance has been carried forward.');
  }

  for (const amount of Object.values(values.extras)) {
    if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('Enter valid payroll amounts.');
  }
  let row = snapshotRates({
    ...current, ...values,
    confirmedAt: confirmedAt ?? current.confirmedAt, hold: confirmedAt ? false : current.hold,
  });
  if (period.status === 'Finalized' && !isPendingSupplementalSalary(current)) {
    // A hold on a legacy record can be released without reopening its figures.
    if (!confirmedAt || !current.hold) throw new Error('This salary period is closed.');
    row = { ...current, confirmedAt, hold: false };
  } else if (confirmedAt && values.extras.previous > 0 && (!confirmed || values.extras.previous !== current.extras?.previous)) {
    let remaining = values.extras.previous;
    let hasTrackedBalance = false;
    const carries = [...current.carries];
    for (const source of Object.values(data.periods).sort((a, b) => a.month.localeCompare(b.month))) {
      if (source.month >= month || !remaining) break;
      const previous = source.rows.find((item) => item.employeeId === row.employeeId);
      if (!previous || !isSalaryConfirmed(source, previous)) continue;
      const balance = salaryBalance(data, source, previous);
      hasTrackedBalance ||= balance.outstanding > 0 || balance.moved > 0;
      const amount = Math.min(remaining, balance.outstanding);
      if (amount) {
        const existing = carries.find((item) => item.from === previous.id);
        if (existing) carries[carries.indexOf(existing)] = { from: previous.id, amount: existing.amount + amount };
        else carries.push({ from: previous.id, amount });
        remaining -= amount;
      }
    }
    if (remaining && hasTrackedBalance) throw new Error('This amount exceeds the available previous salary balance. Review the earlier months or reduce it.');
    row = { ...row, carries, extras: { ...values.extras, previous: remaining } };
  }
  validateSalary(data, period, row, Boolean(confirmedAt));
  return { ...data, periods: { ...data.periods, [month]: {
    ...period, rows: period.rows.map((item) => item.id === row.id ? row : item),
  } } };
}

export function payConfirmedSalary(data: PayrollData, month: string, rowId: string, shownAmount: number,
  method: (typeof simplePaymentMethods)[number], id: string, today: string, operations: OperationsState, date = today) {
  if (data.payments.some((entry) => entry.id === id)) return data;
  const period = data.periods[month];
  const row = period?.rows.find((item) => item.id === rowId);
  if (!row || !isSalaryConfirmed(period, row)) throw new Error('Confirm this salary before recording payment.');
  const { outstanding } = salaryBalance(data, period, row);
  if (!outstanding || outstanding !== shownAmount) throw new Error('The outstanding amount changed. Review the salary before paying.');
  if (!simplePaymentMethods.includes(method)) throw new Error('Choose Bank Transfer or Cash.');
  return recordPayment(data, {
    id, salaryId: row.id, employeeId: row.employeeId, period: month, amount: outstanding,
    name: row.name, role: row.role, date, method, reference: '', transaction: '', notes: '',
  }, operations, today);
}

export function updatePeriodHours(data: PayrollData, month: string, expected: number) {
  const period = data.periods[month];
  if (!period || positive(expected) > 100_000) throw new Error('Enter expected hours between 0.01 and 1,000.');
  if (data.payments.some((payment) => payment.salaryId && payment.period === month)) {
    throw new Error('Expected hours are locked after a salary payment is recorded.');
  }
  if (period.expectedOverride === expected && period.rows.every((row) => row.expected === expected)) return data;
  const rows = period.rows.map((current) => {
    const row = snapshotRates({ ...current, expected });
    validateSalary(data, period, row, isSalaryConfirmed(period, current));
    return row;
  });
  return { ...data, periods: { ...data.periods, [month]: { ...period, expectedOverride: expected, rows } } };
}

type PayableInput = Pick<OutsourcedPayable, 'id' | 'employeeId' | 'projectId' | 'amount' | 'notes'>;

function makeOutsourcedPayable(operations: OperationsState, input: PayableInput, createdDate: string): OutsourcedPayable {
  const employee = operations.employees.find((item) => item.id === input.employeeId && item.employmentType === 'outsourced');
  const project = operations.projects.find((item) => item.id === input.projectId);
  if (!employee || !project) throw new Error('Choose an outsourced team member and a project.');
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) throw new Error('Enter a positive amount.');
  return { ...input, name: employee.name, role: employeeRole(employee), project: project.name, createdDate };
}

export function addOutsourcedPayable(data: PayrollData, operations: OperationsState, input: PayableInput, today: string) {
  const records = data.outsourcedPayables ?? [];
  if (records.some((record) => record.id === input.id)) return data;
  return { ...data, outsourcedPayables: [...records, makeOutsourcedPayable(operations, input, today)] };
}

export function changeOutsourcedPayable(data: PayrollData, operations: OperationsState, id: string, input?: PayableInput) {
  const records = data.outsourcedPayables ?? [];
  const current = records.find((item) => item.id === id);
  if (!current) throw new Error('This outsourced payment record is unavailable.');
  if (data.payments.some((item) => item.outsourcedPaymentId === id)) throw new Error('Paid records are locked in the payment ledger.');
  const updated = input && makeOutsourcedPayable(operations, input, current.createdDate);
  return { ...data, outsourcedPayables: updated
    ? records.map((item) => item.id === id ? updated : item)
    : records.filter((item) => item.id !== id) };
}

export function payOutsourcedPayable(data: PayrollData, id: string, transactionId: string,
  method: (typeof simplePaymentMethods)[number], date: string, today: string, operations: OperationsState) {
  if (data.payments.some((entry) => entry.id === transactionId)) return data;
  const item = data.outsourcedPayables?.find((record) => record.id === id);
  if (!item) throw new Error('This outsourced payment is unavailable.');
  return recordPayment(data, {
    id: transactionId, outsourcedPaymentId: id, employeeId: item.employeeId, name: item.name,
    role: item.role, project: item.project, amount: item.amount, notes: item.notes,
    method, date, reference: '', transaction: '',
  }, operations, today);
}

export function changePeriodStatus(data: PayrollData, month: string, status: PayrollPeriod['status'], now: string) {
  const period = data.periods[month];
  const current = period?.status;
  if (!period || current === status || (status === 'Finalized' && current !== 'Ready for Payment')
    || (status === 'Ready for Payment' && current !== 'Draft')) throw new Error('That workflow transition is unavailable.');
  if (status === 'Ready for Payment' || status === 'Finalized') period.rows.forEach((row) => validateSalary(data, period, row, true));
  return { ...data, periods: { ...data.periods, [month]: { ...period, status,
    finalizedAt: status === 'Finalized' ? now : period.finalizedAt,
    recoveredPreviously: status === 'Finalized' || period.recoveredPreviously,
  } } };
}

export function carrySalary(data: PayrollData, sourceMonth: string, salaryId: string, targetMonth: string) {
  const source = data.periods[sourceMonth];
  const target = data.periods[targetMonth];
  const from = source?.rows.find((row) => row.id === salaryId);
  const to = target?.rows.find((row) => row.employeeId === from?.employeeId);
  if (source?.status !== 'Finalized' || target?.status !== 'Draft' || targetMonth <= sourceMonth || !from || !to) {
    throw new Error('Choose a later draft period containing this employee.');
  }
  const { outstanding } = salaryBalance(data, source, from);
  if (!outstanding || outgoingCarries(data, from.id).length) throw new Error('This salary has no available balance to carry.');
  return editSalary(data, targetMonth, to.id, (row) => ({ ...row, carries: [...row.carries, { from: from.id, amount: outstanding }] }));
}

export function projectCompletionDate(operations: OperationsState, projectId: string) {
  const project = operations.projects.find((item) => item.id === projectId);
  if (!project || (project.overallStatus !== 'completed' && project.currentStage !== 'completed')) return undefined;
  return project.finalCompletionDate || project.history.completed.actualCompletionDate || project.updatedAt;
}

export function installmentBalance(data: PayrollData, agreement: Agreement, item: Installment, operations: OperationsState) {
  const transferred = sum(data.payments.filter((payment) => payment.agreementId === agreement.id && payment.installmentId === item.id), (payment) => payment.amount);
  const dueDate = item.reachedDate || (item.trigger === 'date' ? item.expectedDate
    : item.trigger === 'completion' ? projectCompletionDate(operations, agreement.projectId) : undefined);
  return { transferred, outstanding: item.amount - transferred, dueDate };
}

export function recordPayment(data: PayrollData, payment: Payment, operations: OperationsState, today: string) {
  if (data.payments.some((entry) => entry.id === payment.id)) return data;
  if (payment.transaction && data.payments.some((entry) => entry.method === payment.method
    && entry.transaction.trim().toLowerCase() === payment.transaction.trim().toLowerCase())) throw new Error('That transaction ID is already recorded for this payment method.');
  if (!isoDate(payment.date) || payment.date > today || !Number.isSafeInteger(payment.amount) || payment.amount <= 0 || !payment.method) {
    throw new Error('Enter a positive amount, payment method, and a valid payment date through today.');
  }
  let outstanding = 0;
  if (payment.salaryId && payment.period) {
    const period = data.periods[payment.period];
    const row = period?.rows.find((item) => item.id === payment.salaryId && item.employeeId === payment.employeeId);
    if (!row || !isSalaryConfirmed(period, row)) throw new Error('Approve or confirm this salary before recording a payment.');
    outstanding = salaryBalance(data, period, row).outstanding;
  } else if (payment.outsourcedPaymentId) {
    const item = data.outsourcedPayables?.find((record) => record.id === payment.outsourcedPaymentId);
    if (!item || item.employeeId !== payment.employeeId || item.amount !== payment.amount
      || !simplePaymentMethods.some((method) => method === payment.method)) throw new Error('Review the outsourced payment details.');
    if (data.payments.some((entry) => entry.outsourcedPaymentId === item.id)) throw new Error('This payment is already recorded.');
    outstanding = item.amount;
  } else if (payment.standaloneOutsourced) {
    if (payment.salaryId || payment.agreementId || payment.installmentId || !payment.name.trim()
      || !simplePaymentMethods.some((method) => method === payment.method)) throw new Error('Enter an external resource and select Bank Transfer or Cash.');
    const employee = operations.employees.find((item) => item.id === payment.employeeId);
    if (employee && (employee.employmentType !== 'outsourced' || data.compensation[employee.id]?.mode === 'monthly')) {
      throw new Error('Use Monthly Salaries for employees who receive a monthly salary.');
    }
    outstanding = payment.amount;
  } else {
    const agreement = data.agreements.find((item) => item.id === payment.agreementId && item.employeeId === payment.employeeId);
    const installment = agreement?.installments.find((item) => item.id === payment.installmentId);
    if (!agreement || !installment) throw new Error('This installment is unavailable.');
    outstanding = installmentBalance(data, agreement, installment, operations).outstanding;
  }
  if (payment.amount > outstanding) throw new Error('The payment exceeds the remaining balance.');
  return { ...data, payments: [...data.payments, payment] };
}

export function periodSummary(data: PayrollData, operations: OperationsState, month: string) {
  const period = data.periods[month];
  const salary = period?.rows.map((row) => ({ row, ...salaryBalance(data, period, row) })) ?? [];
  const cash = data.payments.filter((payment) => payment.date.startsWith(month + '-'));
  const outsourcedDue = data.agreements.flatMap((agreement) => agreement.installments.map((item) => installmentBalance(data, agreement, item, operations)))
    .filter((item) => item.dueDate?.startsWith(month + '-'));
  const inHouse = sum(salary.filter(({ row }) => !row.outsourced), (row) => row.net - row.carried - row.opening);
  const outsourced = sum(outsourcedDue, (item) => item.transferred + item.outstanding)
    + sum(salary.filter(({ row }) => row.outsourced), (row) => row.net - row.carried - row.opening);
  return {
    salary, inHouse, outsourced, liability: inHouse + outsourced,
    basic: sum(salary, ({ row }) => row.basic), regular: sum(salary, (row) => row.regular),
    overtime: sum(salary, (row) => row.overtime), bonuses: sum(salary, (row) => row.bonuses),
    deductions: sum(salary, (row) => row.deductions), carried: sum(salary, (row) => row.carried + row.opening),
    paid: sum(cash, (item) => item.amount), outsourcedCash: sum(cash.filter((item) => !item.salaryId || salaryPaymentIsOutsourced(data, item)), (item) => item.amount),
    outstanding: sum(salary, (row) => row.outstanding) + sum(outsourcedDue, (item) => item.outstanding),
    overdue: sum( Object.values(data.periods).filter((item) => item.month < month), (item) =>
      sum(item.rows, (row) => salaryBalance(data, item, row).outstanding))
      + sum(data.agreements.flatMap((agreement) => agreement.installments.map((item) => installmentBalance(data, agreement, item, operations)))
        .filter((item) => item.dueDate && item.dueDate.slice(0, 7) < month), (item) => item.outstanding),
    salaryPaid: sum(salary, (row) => row.transferred),
    paidCount: salary.filter((row) => row.status === 'Paid').length,
    pendingCount: salary.filter((row) => row.outstanding > 0).length,
  };
}

export function settledCarry(data: PayrollData, salaryId: string): number {
  return sum(outgoingCarries(data, salaryId), (entry) => {
    const period = data.periods[entry.month];
    const row = period.rows.find((item) => item.id === entry.salaryId);
    if (!row) return 0;
    const confirmed = sum(data.payments.filter((payment) => payment.salaryId === row.id), (payment) => payment.amount);
    const settled = confirmed + settledCarry(data, row.id);
    const earlier = sum(row.carries.filter((item) => item.from < salaryId), (item) => item.amount);
    return Math.min(entry.amount, Math.max(0, settled - earlier));
  });
}

function salaryPaymentIsOutsourced(data: PayrollData, payment: Payment) {
  return Boolean(payment.period && data.periods[payment.period]?.rows.find((row) => row.id === payment.salaryId)?.outsourced);
}
