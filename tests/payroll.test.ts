import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canAssign } from '../lib/employee-roles';
import { demoReferences, removeDemoOperations, removeDemoPayroll } from '../lib/demo-cleanup';
import { retireSampleWorkspace, workspaceKeys } from '../lib/workspace-storage';
import { computeFullSchedule } from '../lib/scheduling-engine';
import { parseImportedState } from '../lib/repository';
import {
  actualWorkingHours, addEligibleEmployees, addOutsourcedPayable, payOutsourcedPayable, updatePeriodHours, calculateSalary, carrySalary, changePeriodStatus, createPeriod, decimal, defaultCompensation, editSalary,
  emptyPayroll, isSalaryConfirmed, noSalaryExtras, payConfirmedSalary, reviewSalary, installmentBalance, loanBalance, periodSummary, recordPayment, salaryBalance, settledCarry, withActualWorkingHours,
  type Agreement, type Payment, type PayrollData, type SalaryRow,
} from '../lib/payroll';
import { outsourcedPaymentRows, payrollCashByMonth, rankOutsourcedPayments, salaryMonthMetrics } from '../lib/payroll-insights';
import { spreadsheet } from '../lib/payroll-exports';
import { createEmptyState } from '../lib/operations-state';
import type { Employee, LifecycleStage, Project, StageHistoryRecord } from '../lib/types';

const month = '2026-11';
const today = '2027-01-31';

function staff(id = 'alpha', patch: Partial<Employee> = {}): Employee {
  return { id, name: id, initials: 'AA', category: 'developers', workingHoursPerDay: 8, workingDays: [1, 2, 3, 4, 5],
    active: true, leaveDates: [], employmentType: 'in_house', ...patch };
}

function projectWorkspace() {
  const stageHistory = (stage: LifecycleStage): StageHistoryRecord => ({ stage, status: 'pending', assignedEmployeeIds: [], estimatedHours: 0 });
  const project: Project = {
    id: 'client-project', name: 'Client project', clientName: 'Client', lockedDate: '2026-11-01',
    currentStage: 'development', overallStatus: 'active', priority: 'medium', designEstimateHours: 0,
    devEstimateHours: 0, qaEstimateHours: 0, defaultMaintenanceMonths: 1,
    history: { locked: stageHistory('locked'), designing: stageHistory('designing'), development: stageHistory('development'),
      qa: stageHistory('qa'), maintenance: stageHistory('maintenance'), completed: stageHistory('completed') },
    createdAt: '2026-11-01', updatedAt: '2026-11-01',
  };
  return { ...createEmptyState(), employees: [staff('contractor', { employmentType: 'outsourced' })], projects: [project] };
}

function fixture() {
  const operations = { ...createEmptyState(), employees: [staff()] };
  const start = emptyPayroll();
  start.compensation.alpha = { ...defaultCompensation(), monthlySalary: decimal(88000) };
  const data = createPeriod(start, operations, month, 176);
  return { operations, data, row: data.periods[month].rows[0] };
}

function payment(row: SalaryRow, amount: number, overrides: Partial<Payment> = {}): Payment {
  return {
    id: 'payment-1', salaryId: row.id, amount, period: row.id.slice(0, 7), employeeId: row.employeeId,
    name: row.name, role: row.role, date: '2026-12-05', method: 'Bank transfer',
    reference: 'DEMO', transaction: 'DEMO-1', notes: '', ...overrides,
  };
}

function fillPeriod(data: PayrollData, date: string) {
  const row = data.periods[date].rows[0];
  return editSalary(data, date, row.id, (item) => ({ ...item, regular: item.expected }));
}

test('calculates full salary, proportional pay, paid leave and separate approved overtime', () => {
  const { row } = fixture();
  const baseline = calculateSalary({ ...row, regular: 176 }, 'paisa');
  assert.equal(baseline.normalRate, decimal(500));
  assert.equal(baseline.net, decimal(88000));
  const sample = { ...row, regular: 160, leave: 4, paidAdjustment: 2, overtime: 6 };
  const unapproved = calculateSalary(sample, 'paisa');
  assert.equal(unapproved.net, decimal(83000));
  assert.equal(unapproved.totalHours, 166);
  const approved = calculateSalary({ ...sample, overtimeApproved: true }, 'paisa');
  assert.equal(approved.overtimeRate, decimal(625));
  assert.equal(approved.overtime, decimal(3750));
  assert.equal(approved.net, decimal(86750));
  assert.equal(calculateSalary({ ...sample, regular: 200 }, 'paisa').regular, decimal(88000));
  assert.equal(calculateSalary({ ...sample, overtimeApproved: true, overtimeEligible: false }, 'paisa').overtime, 0);
  assert.equal(calculateSalary({ ...row, expected: 0, regular: 10 }, 'paisa').normalRate, 0);
});

test('rounds fractional wages and protects exact carried paisa under rupee rounding', () => {
  const { row } = fixture();
  const calc = calculateSalary({ ...row, basic: 10001, expected: 3, regular: 1, overtime: 1, overtimeApproved: true,
    carries: [{ from: '2026-10/alpha', amount: 57 }] }, 'rupee');
  assert.equal(calc.normalRate, 3334);
  assert.equal(calc.regular, 3334);
  assert.equal(calc.overtime, 4167);
  assert.equal(calc.net, 7557);
  assert.throws(() => decimal('1.001'));
});

test('snapshots compensation, filters eligibility, respects holidays and prevents duplicate months', () => {
  const { operations, data } = fixture();
  const exec = staff('executive', { role: 'Executive' });
  operations.employees.push(exec, staff('inactive', { active: false }), staff('late', { availabilityDate: '2027-01-01' }),
    staff('contract', { employmentType: 'outsourced' }), staff('fixed', { employmentType: 'outsourced' }));
  operations.settings = { ...operations.settings, holidays: [{ date: '2026-12-01', label: 'Company holiday' }] };
  data.compensation.fixed = { ...defaultCompensation(), monthlySalary: decimal(22000) };
  data.compensation.alpha = { ...data.compensation.alpha, monthlySalary: decimal(100000), dailyHours: 4 };
  const later = createPeriod(data, operations, '2026-12');
  assert.deepEqual(later.periods['2026-12'].rows.map((row) => row.employeeId), ['alpha', 'executive']);
  assert.equal(later.periods['2026-12'].rows[0].expected, 88);
  assert.equal(later.periods['2026-12'].rows[0].basic, decimal(100000));
  assert.equal(later.periods[month].rows[0].basic, decimal(88000));
  assert.deepEqual(later.periods[month].rows[0].rateSnapshot, { regular: decimal(500), overtime: decimal(625) });
  assert.equal(canAssign(exec, 'developers'), false);
  assert.equal(canAssign({ ...exec, additionalRoles: ['developers'] }, 'developers'), true);
  assert.throws(() => createPeriod(later, operations, month), /already exists/);
  const synced = addEligibleEmployees(later, operations, month);
  assert.equal(synced.periods[month].rows[0].basic, decimal(88000));
  assert.equal(synced.periods[month].rows[1].employeeId, 'executive');
  assert.equal(synced.periods[month].rows[1].expected, 176);
  assert.strictEqual(addEligibleEmployees(synced, operations, month), synced);
});

test('approval, partial and full payments, idempotency, overpayment and cash date attribution', () => {
  const { data, operations, row } = fixture();
  const submitted = payment(row, decimal(20000));
  assert.throws(() => recordPayment(data, submitted, operations, today), /approve/i);
  const draft = fillPeriod(data, month);
  const ready = changePeriodStatus(draft, month, 'Ready for Payment', today);
  const partial = recordPayment(ready, submitted, operations, today);
  assert.equal(salaryBalance(partial, partial.periods[month], rowForMonth(partial, month)).status, 'Partially Paid');
  assert.strictEqual(recordPayment(partial, submitted, operations, today), partial);
  assert.throws(() => recordPayment(partial, { ...submitted, id: 'retry' }, operations, today), /already recorded/);
  assert.throws(() => recordPayment(partial, payment(row, decimal(68001), { id: 'new', transaction: '' }), operations, today), /exceeds/);
  const finalized = changePeriodStatus(partial, month, 'Finalized', today);
  assert.throws(() => editSalary(finalized, month, row.id, (item) => item), /draft/);
  const settled = recordPayment(finalized, payment(row, decimal(68000), { id: 'new', transaction: '' }), operations, today);
  assert.equal(salaryBalance(settled, settled.periods[month], rowForMonth(settled, month)).status, 'Paid');
  assert.equal(periodSummary(settled, operations, month).paid, 0);
  assert.equal(periodSummary(settled, operations, '2026-12').paid, decimal(88000));
});

function rowForMonth(data: PayrollData, month: string) { return data.periods[month].rows[0]; }

test('an outstanding salary carries once and traces settlement across later payroll periods', () => {
  const { data, operations, row } = fixture();
  let payroll = changePeriodStatus(fillPeriod(data, month), month, 'Ready for Payment', today);
  payroll = recordPayment(payroll, payment(row, decimal(83000)), operations, today);
  payroll = changePeriodStatus(payroll, month, 'Finalized', today);
  payroll = createPeriod(payroll, operations, '2026-12', 176);
  payroll = carrySalary(payroll, month, row.id, '2026-12');
  assert.throws(() => carrySalary(payroll, month, row.id, '2026-12'), /no available/);
  assert.equal(salaryBalance(payroll, payroll.periods[month], rowForMonth(payroll, month)).outstanding, 0);
  payroll = changePeriodStatus(fillPeriod(payroll, '2026-12'), '2026-12', 'Ready for Payment', today);
  assert.equal(periodSummary(payroll, operations, '2026-12').liability, decimal(88000));
  const later = rowForMonth(payroll, '2026-12');
  payroll = recordPayment(payroll, payment(later, decimal(3000), { id: 'next', transaction: '' }), operations, today);
  assert.equal(settledCarry(payroll, row.id), decimal(3000));
  payroll = changePeriodStatus(payroll, '2026-12', 'Finalized', today);
  payroll = createPeriod(payroll, operations, '2027-01');
  payroll = carrySalary(payroll, '2026-12', later.id, '2027-01');
  payroll = changePeriodStatus(fillPeriod(payroll, '2027-01'), '2027-01', 'Ready for Payment', today);
  payroll = recordPayment(payroll, payment(rowForMonth(payroll, '2027-01'), decimal(2000), { id: 'last', transaction: '' }), operations, today);
  assert.equal(settledCarry(payroll, row.id), decimal(5000));
});

test('recovery is reserved on approval and finalized exactly once', () => {
  const { data, operations, row } = fixture();
  const loan = { id: 'loan', employeeId: row.employeeId, name: row.name, kind: 'Loan' as const, date: month + '-01',
    amount: decimal(9000), monthly: decimal(5000), notes: '' };
  data.loans.push(loan);
  let payroll = editSalary(fillPeriod(data, month), month, row.id, (item) => ({ ...item, repayments: [{ loanId: loan.id, amount: loan.monthly }] }));
  assert.equal(calculateSalary(rowForMonth(payroll, month), 'paisa').net, decimal(83000));
  payroll = changePeriodStatus(payroll, month, 'Ready for Payment', today);
  assert.equal(loanBalance(payroll, loan).recovered, 0);
  assert.equal(loanBalance(payroll, loan).reserved, decimal(5000));
  payroll = fillPeriod(createPeriod(payroll, operations, '2026-12'), '2026-12');
  assert.throws(() => editSalary(payroll, '2026-12', rowForMonth(payroll, '2026-12').id,
    (item) => ({ ...item, repayments: [{ loanId: loan.id, amount: loan.monthly }] })), /available balance/);
  payroll = changePeriodStatus(payroll, month, 'Finalized', today);
  assert.equal(loanBalance(payroll, loan).remaining, decimal(4000));
  payroll = changePeriodStatus(payroll, month, 'Draft', today);
  assert.throws(() => editSalary(payroll, month, row.id, (item) => ({ ...item, repayments: [] })), /Posted repayments/);
  payroll = changePeriodStatus(payroll, month, 'Ready for Payment', today);
  payroll = changePeriodStatus(payroll, month, 'Finalized', today);
  assert.equal(loanBalance(payroll, loan).remaining, decimal(4000));
});

test('classifies approved additions and reports imported opening balances only as outstanding', () => {
  const { data, operations, row } = fixture();
  const input = { description: 'Test', date: month + '-01', notes: '' };
  const draft = editSalary(fillPeriod(data, month), month, row.id, (item) => ({ ...item,
    additions: [
      { ...input, id: 'bonus', category: 'Performance bonus', amount: decimal(5000), approved: true },
      { ...input, id: 'pending', category: 'Travel reimbursement', amount: decimal(1000), approved: false },
      { ...input, id: 'opening', category: 'Previous outstanding salary', date: '2026-10-01', amount: decimal(1500), approved: true },
    ],
    deductions: [{ ...input, id: 'deduction', category: 'Other deduction', amount: decimal(300) }],
  }));
  const summary = periodSummary(draft, operations, month);
  assert.equal(summary.bonuses, decimal(5000));
  assert.equal(summary.liability, decimal(92700));
  assert.equal(summary.outstanding, decimal(94200));
  const backfill = fillPeriod(createPeriod(draft, operations, '2026-10'), '2026-10');
  assert.throws(() => changePeriodStatus(backfill, '2026-10', 'Ready for Payment', today), /opening balance/);
});

test('project completion or milestone creates a due balance; actual payments drive expenditure', () => {
  const operations = projectWorkspace();
  const data = emptyPayroll();
  const project = operations.projects[0];
  const agreement: Agreement = {
    id: 'agreement', projectId: project.id, projectName: project.name, employeeId: 'contractor', name: 'Fictional',
    role: 'Developer', amount: decimal(50000), arrangement: 'Milestones', notes: '', terms: '', method: 'Bank transfer',
    installments: [
      { id: 'first', amount: decimal(10000), name: 'Milestone', trigger: 'milestone', expectedDate: '2026-11-01' },
      { id: 'last', amount: decimal(40000), name: 'Completion', trigger: 'completion', expectedDate: '2026-11-25' },
    ],
  };
  data.agreements = [agreement];
  assert.equal(installmentBalance(data, agreement, agreement.installments[0], operations).dueDate, undefined);
  agreement.installments[0].reachedDate = '2026-11-12';
  project.currentStage = 'completed';
  project.finalCompletionDate = '2026-11-22';
  assert.equal(installmentBalance(data, agreement, agreement.installments[1], operations).dueDate, '2026-11-22');
  assert.equal(periodSummary(data, operations, month).liability, decimal(50000));
  assert.equal(periodSummary(data, operations, month).paid, 0);
  const projectPayment = payment(staffRow(), decimal(10000), { salaryId: undefined, agreementId: agreement.id,
    installmentId: 'first', employeeId: agreement.employeeId, period: month });
  const recorded = recordPayment(data, projectPayment, operations, today);
  assert.equal(periodSummary(recorded, operations, '2026-12').outsourcedCash, decimal(10000));
  assert.equal(periodSummary(recorded, operations, month).outstanding, decimal(40000));
});

function staffRow() { return fixture().row; }

test('Excel report has an OOXML ZIP container with a worksheet and literal text', async () => {
  const workbook = spreadsheet([['Employee', 'Amount'], ['=2+2 & <tag>', 5000]]);
  const bytes = Buffer.from(await workbook.arrayBuffer());
  assert.equal(bytes.readUInt32LE(0), 0x04034b50);
  assert.equal(bytes.readUInt32LE(bytes.length - 22), 0x06054b50);
  assert.match(bytes.toString(), /xl\/worksheets\/sheet1\.xml/);
  assert.match(bytes.toString(), /\=2\+2 &amp; &lt;tag&gt;/);
});

test('splits total actual hours into regular hours, overtime and shortfall at the saved monthly expectation', () => {
  const { operations, data } = fixture();
  const base = createPeriod(data, operations, '2026-12', 168);
  const original = rowForMonth(base, '2026-12');
  for (const [actualHours, regularHours, overtimeHours, shortfallHours, regular, overtime] of [
    [198, 168, 30, 0, 8800000, 1964286],
    [168, 168, 0, 0, 8800000, 0],
    [158, 158, 0, 10, 8276190, 0],
  ]) {
    const input = { actualHours, extras: { ...noSalaryExtras } };
    const saved = reviewSalary(base, '2026-12', original, input, today);
    const period = saved.periods['2026-12'];
    const row = period.rows[0];
    assert.equal(row.actualHours, actualHours);
    assert.equal(row.regular, regularHours);
    assert.equal(row.overtime, overtimeHours);
    const totals = calculateSalary(row, period.rounding);
    assert.deepEqual([totals.totalHours, totals.regularHours, totals.overtimeHours, totals.shortfallHours],
      [actualHours, regularHours, overtimeHours, shortfallHours]);
    assert.equal(totals.regular, regular);
    assert.equal(totals.overtime, overtime);
    assert.equal(totals.net, regular + overtime);
    assert.equal(totals.normalRate, 52381);
    assert.equal(totals.overtimeRate, 65476);
  }
  assert.throws(() => reviewSalary(base, '2026-12', original, { actualHours: 1000.01, extras: noSalaryExtras }), /1,000/);
});

test('prefills legacy reviews without double-counting a total already stored above the regular-hours threshold', () => {
  const { data, row } = fixture();
  const legacy = { ...row, expected: 168, regular: 198, overtime: 30, overtimeApproved: true };
  assert.equal(actualWorkingHours(legacy), 198);
  assert.equal(actualWorkingHours({ ...legacy, regular: 168 }), 198);
  const newHours = withActualWorkingHours(legacy, actualWorkingHours(legacy));
  assert.equal(newHours.regular, 168);
  assert.equal(newHours.overtime, 30);
  assert.equal(actualWorkingHours(newHours), 198);
  assert.equal(calculateSalary(newHours, 'paisa').net, calculateSalary(legacy, 'paisa').net);
  assert.ok(data.periods[month].rows[0].actualHours === undefined);
});

test('reviews employees independently and records exactly one full salary payment', () => {
  const { operations, data, row } = fixture();
  operations.employees.push(staff('other'));
  let payroll = addEligibleEmployees(data, operations, month);
  const values = { actualHours: 184, extras: {
    bonus: decimal(1000), subscription: decimal(2000), incentive: decimal(1500), previous: decimal(500), deduction: decimal(250),
  } };
  assert.throws(() => payConfirmedSalary(payroll, month, row.id, decimal(97750), 'Cash', 'one', today, operations), /Confirm/);
  payroll = reviewSalary(payroll, month, row, values);
  const draft = payroll.periods[month].rows[0];
  assert.equal(isSalaryConfirmed(payroll.periods[month], draft), false);
  assert.throws(() => reviewSalary(payroll, month, row, values, today), /changed/);
  payroll = reviewSalary(payroll, month, draft, values, today);
  const period = payroll.periods[month];
  assert.equal(period.status, 'Draft');
  assert.equal(isSalaryConfirmed(period, period.rows[0]), true);
  assert.equal(isSalaryConfirmed(period, period.rows[1]), false);
  assert.equal(salaryBalance(payroll, period, period.rows[0]).net, decimal(97750));
  assert.throws(() => payConfirmedSalary(payroll, month, row.id, 1, 'Cash', 'one', today, operations), /changed/);
  payroll = payConfirmedSalary(payroll, month, row.id, decimal(97750), 'Cash', 'one', today, operations);
  assert.equal(payroll.payments[0].method, 'Cash');
  assert.equal(salaryBalance(payroll, period, period.rows[0]).status, 'Paid');
  assert.strictEqual(payConfirmedSalary(payroll, month, row.id, decimal(97750), 'Cash', 'one', today, operations), payroll);
  assert.throws(() => payConfirmedSalary(payroll, month, row.id, decimal(97750), 'Cash', 'two', today, operations), /changed/);
  assert.throws(() => reviewSalary(payroll, month, period.rows[0], values, today), /already been recorded/);
});

test('simple previous balances link to tracked salaries and cannot be added twice', () => {
  const { operations, data, row } = fixture();
  const values = { actualHours: 176, extras: { ...noSalaryExtras } };
  let payroll = reviewSalary(data, month, row, values, today);
  payroll = createPeriod(payroll, operations, '2026-12', 176);
  const december = rowForMonth(payroll, '2026-12');
  payroll = reviewSalary(payroll, '2026-12', december, { ...values, extras: { ...noSalaryExtras, previous: decimal(88000) } }, today);
  assert.equal(rowForMonth(payroll, '2026-12').carries[0].from, row.id);
  assert.equal(periodSummary(payroll, operations, '2026-12').liability, decimal(88000));
  assert.equal(periodSummary(payroll, operations, month).outstanding, 0);
  assert.throws(() => reviewSalary(payroll, '2026-12', rowForMonth(payroll, '2026-12'),
    { ...values, extras: { ...noSalaryExtras, previous: decimal(88000) } }, today), /exceeds the available/);
});

test('direct external payments require no agreement or salary row and appear only in cash totals', () => {
  const { operations, data, row } = fixture();
  operations.employees.push(staff('outside', { employmentType: 'outsourced' }));
  const external = payment(row, decimal(50000), {
    standaloneOutsourced: true, salaryId: undefined, period: undefined, employeeId: 'outside',
    name: 'External Developer', method: 'Bank Transfer',
  });
  const recorded = recordPayment(data, external, operations, today);
  assert.strictEqual(recordPayment(recorded, external, operations, today), recorded);
  assert.equal(periodSummary(recorded, operations, '2026-12').outsourcedCash, decimal(50000));
  assert.equal(periodSummary(recorded, operations, '2026-12').liability, 0);
  assert.throws(() => recordPayment(data, { ...external, employeeId: row.employeeId }, operations, today), /Monthly Salaries/);
});

test('adding to a legacy ready period does not confirm newly added salaries', () => {
  const { operations, data } = fixture();
  const ready = changePeriodStatus(fillPeriod(data, month), month, 'Ready for Payment', today);
  operations.employees.push(staff('new'));
  const extended = addEligibleEmployees(ready, operations, month);
  const period = extended.periods[month];
  assert.equal(isSalaryConfirmed(period, period.rows[0]), true);
  assert.equal(isSalaryConfirmed(period, period.rows[1]), false);
  const saved = reviewSalary(extended, month, period.rows[1], { actualHours: 160, extras: { ...noSalaryExtras } });
  assert.equal(isSalaryConfirmed(saved.periods[month], saved.periods[month].rows[1]), false);
});

test('syncs missing in-house employees into a paid, finalized month without reopening existing salaries', () => {
  const { operations, data, row } = fixture();
  operations.employees.push(staff('existing'));
  let payroll = addEligibleEmployees(data, operations, month);
  payroll = fillPeriod(payroll, month);
  payroll = changePeriodStatus(payroll, month, 'Ready for Payment', today);
  payroll = changePeriodStatus(payroll, month, 'Finalized', today);
  payroll = payConfirmedSalary(payroll, month, row.id, decimal(88000), 'Cash', 'paid-before-sync', today, operations);
  payroll = createPeriod(payroll, operations, '2026-12', 152);
  const before = payroll.periods[month];

  operations.employees.push(staff('new'), staff('contractor', { employmentType: 'outsourced' }),
    staff('inactive', { active: false }), staff('later', { availabilityDate: '2026-12-01' }));
  payroll.compensation.new = { ...defaultCompensation(), monthlySalary: decimal(48000) };
  payroll.compensation.alpha = { ...payroll.compensation.alpha, monthlySalary: decimal(100000) };

  const synced = addEligibleEmployees(payroll, operations, month);
  const period = synced.periods[month];
  assert.deepEqual(period.rows.map(({ employeeId }) => employeeId), ['alpha', 'existing', 'new']);
  assert.deepEqual({ ...period, rows: period.rows.slice(0, 2) }, before);
  assert.strictEqual(synced.periods['2026-12'], payroll.periods['2026-12']);
  assert.strictEqual(synced.payments, payroll.payments);
  assert.equal(salaryBalance(synced, period, period.rows[0]).status, 'Paid');
  assert.strictEqual(addEligibleEmployees(synced, operations, month), synced);

  const added = period.rows[2];
  assert.equal(added.basic, decimal(48000));
  assert.equal(added.expected, 176);
  assert.equal(isSalaryConfirmed(period, added), false);
  assert.equal(salaryBalance(synced, period, added).transferred, 0);
  assert.throws(() => payConfirmedSalary(synced, month, added.id, decimal(48000), 'Cash', 'early', today, operations), /Confirm/);

  const adjustment = { actualHours: 176, extras: { ...noSalaryExtras, bonus: decimal(500) } };
  assert.throws(() => reviewSalary(synced, month, period.rows[1], adjustment, today), /closed/);
  const confirmed = reviewSalary(synced, month, added, adjustment, today);
  const reviewed = confirmed.periods[month].rows[2];
  assert.equal(isSalaryConfirmed(confirmed.periods[month], reviewed), true);
  assert.throws(() => reviewSalary(confirmed, month, reviewed, adjustment, today), /closed/);
  const settled = payConfirmedSalary(confirmed, month, added.id, decimal(48500), 'Cash', 'paid-after-sync', today, operations);
  assert.equal(settled.periods[month].status, 'Finalized');
  assert.deepEqual(settled.payments.map(({ id }) => id), ['paid-before-sync', 'paid-after-sync']);
});

test('month-wide hours recalculate confirmed salaries and lock when the first payment is recorded', () => {
  const { data, operations, row } = fixture();
  operations.employees.push(staff('other'));
  let payroll = addEligibleEmployees(data, operations, month);
  payroll = reviewSalary(payroll, month, row, {
    actualHours: 168, extras: { ...noSalaryExtras, recognition: decimal(2000),
      otherAddition: decimal(500), otherDeduction: decimal(300) },
  }, today);
  assert.equal(salaryBalance(payroll, payroll.periods[month], rowForMonth(payroll, month)).net, decimal(86200));
  payroll = updatePeriodHours(payroll, month, 160);
  const period = payroll.periods[month];
  assert.deepEqual(period.rows.map((item) => item.expected), [160, 160]);
  assert.equal(isSalaryConfirmed(period, period.rows[0]), true);
  assert.equal(isSalaryConfirmed(period, period.rows[1]), false);
  const amount = salaryBalance(payroll, period, period.rows[0]).net;
  assert.equal(amount, decimal(95700));
  payroll = payConfirmedSalary(payroll, month, row.id, amount, 'Bank Transfer', 'backdated', today, operations, '2026-12-03');
  assert.equal(payroll.payments[0].date, '2026-12-03');
  assert.equal(periodSummary(payroll, operations, '2026-12').paid, amount);
  assert.throws(() => updatePeriodHours(payroll, month, 176), /locked/);
});

test('outsourced payables are open until recorded and support separate payouts on one project', () => {
  const operations = projectWorkspace();
  const employee = operations.employees.find((item) => item.employmentType === 'outsourced')!;
  const project = operations.projects[0];
  const payable = { id: 'one', employeeId: employee.id, projectId: project.id, amount: decimal(50000), notes: 'Design handoff' };
  let data = addOutsourcedPayable(emptyPayroll(), operations, payable, '2026-11-28');
  data = addOutsourcedPayable(data, operations, { ...payable, id: 'two', amount: decimal(20000) }, '2026-11-28');
  assert.equal(data.outsourcedPayables?.length, 2);
  assert.equal(data.payments.length, 0);
  assert.equal(periodSummary(data, operations, month).outsourcedCash, 0);
  data = payOutsourcedPayable(data, 'one', 'payment', 'Cash', '2026-12-04', today, operations);
  assert.equal(periodSummary(data, operations, month).outsourcedCash, 0);
  assert.equal(periodSummary(data, operations, '2026-12').outsourcedCash, decimal(50000));
  assert.strictEqual(payOutsourcedPayable(data, 'one', 'payment', 'Cash', '2026-12-04', today, operations), data);
  assert.throws(() => payOutsourcedPayable(data, 'one', 'duplicate', 'Cash', '2026-12-04', today, operations), /already recorded/);
  assert.equal(data.payments.some((payment) => payment.outsourcedPaymentId === 'two'), false);
});

test('outsourced payment history groups paid records by transaction month and open records by creation month', () => {
  const operations = projectWorkspace();
  const employee = operations.employees.find((item) => item.employmentType === 'outsourced')!;
  const project = operations.projects[0];
  const payable = { id: 'unpaid', employeeId: employee.id, projectId: project.id, amount: decimal(20000), notes: '' };
  let data = addOutsourcedPayable(emptyPayroll(), operations, payable, '2026-11-28');
  data = addOutsourcedPayable(data, operations, { ...payable, id: 'already-paid', amount: decimal(50000) }, '2026-11-28');
  data = payOutsourcedPayable(data, 'already-paid', 'transaction', 'Cash', '2027-01-04', today, operations);
  data.payments.push({ id: 'legacy', employeeId: employee.id, name: employee.name, role: 'Designer',
    project: project.name, amount: decimal(10000), date: '2027-01-06', method: 'Bank Transfer', reference: '', transaction: '', notes: '' });

  const rows = outsourcedPaymentRows(data);
  assert.deepEqual(rows.map(({ id, month }) => [id, month]), [
    ['transaction', '2027-01'], ['legacy', '2027-01'], ['unpaid', '2026-11'],
  ]);
  assert.equal(rows.find((row) => row.id === 'unpaid')?.date, undefined);
  assert.equal(rankOutsourcedPayments(rows, 'resource')[0].amount, decimal(60000));
  assert.equal(rankOutsourcedPayments(rows, 'project')[0].amount, decimal(60000));
  const otherProject = { ...rows[0], id: 'same-title', projectId: 'other-project', amount: decimal(500) };
  assert.deepEqual(rankOutsourcedPayments([...rows, otherProject], 'project').map((row) => row.amount),
    [decimal(50000), decimal(10000), decimal(500)]);
  assert.deepEqual(payrollCashByMonth(data).get('2027-01'), { salaries: 0, outsourced: decimal(60000) });
  assert.equal(payrollCashByMonth(data).has('2026-11'), false);
});

test('dashboard salary expenses stay in their payroll period while expenditure uses payment date', () => {
  const { operations, data, row } = fixture();
  let payroll = reviewSalary(data, month, row, { actualHours: 184, extras: {
    ...noSalaryExtras, bonus: decimal(2000), previous: decimal(1000), deduction: decimal(1000),
  } }, today);
  const metrics = salaryMonthMetrics(payroll, month);
  assert.equal(metrics.regular, decimal(88000));
  assert.equal(metrics.overtime, decimal(5000));
  assert.equal(metrics.additions, decimal(2000));
  assert.equal(metrics.deductions, decimal(1000));
  assert.equal(metrics.expense, decimal(94000));
  assert.equal(metrics.pending, decimal(95000));
  assert.equal(payrollCashByMonth(payroll).size, 0);

  payroll = payConfirmedSalary(payroll, month, row.id, decimal(95000), 'Cash', 'salary-cash', today, operations, '2026-12-05');
  assert.equal(salaryMonthMetrics(payroll, month).settled, 1);
  assert.equal(salaryMonthMetrics(payroll, month).pending, 0);
  assert.equal(salaryMonthMetrics(payroll, '2026-12').expense, 0);
  assert.deepEqual(payrollCashByMonth(payroll).get('2026-12'), { salaries: decimal(95000), outsourced: 0 });
});

test('empty workspaces and imported operations remove demo data while preserving real records and settings', () => {
  const operations = projectWorkspace();
  const real = staff('actual-person');
  const tagged = staff('tagged-example', { isDemo: true });
  const legacy = staff('emp_rafi');
  const realProject = operations.projects[0];
  const demoProject = { ...realProject, id: 'proj_pulsepay' };
  operations.employees.push(real, tagged, legacy);
  operations.projects.push(demoProject);
  operations.settings = { ...operations.settings, companyName: 'My Company', workingDays: [1, 3, 5] };
  realProject.history.development.assignedEmployeeIds = [real.id, tagged.id, legacy.id];
  const assignment = {
    id: 'real-assignment', projectId: realProject.id, employeeId: real.id, stage: 'development' as const,
    estimatedHours: 5, remainingHours: 5, queuePosition: 0, executionMode: 'sequential' as const,
    assignedDate: '2026-11-01', status: 'queued' as const,
  };
  operations.assignments = [assignment, { ...assignment, id: 'sample-related', projectId: demoProject.id },
    { ...assignment, id: 'sample-assignee', employeeId: tagged.id }, { ...assignment, id: 'flagged', isDemo: true }];
  const maintenance = { id: 'real-maintenance', projectId: realProject.id, developerIds: [real.id, tagged.id], startDate: '2026-11-01',
    endDate: '2026-12-01', durationType: 'calendar_months' as const, durationValue: 1, status: 'active' as const };
  operations.maintenanceRecords = [maintenance, { ...maintenance, id: 'removed-maintenance', projectId: demoProject.id }];
  operations.dismissedNotificationIds = ['maint_started_real-maintenance', 'maint_today_removed-maintenance_2026-12-01'];
  const cleaned = removeDemoOperations(operations);
  assert.deepEqual(cleaned, parseImportedState(JSON.stringify(operations)));
  assert.deepEqual(cleaned.settings, operations.settings);
  assert.deepEqual(cleaned.employees.map((item) => item.id), ['contractor', real.id]);
  assert.deepEqual(cleaned.projects.map((item) => item.id), [realProject.id]);
  assert.deepEqual(cleaned.projects[0].history.development.assignedEmployeeIds, [real.id]);
  assert.deepEqual(cleaned.assignments, [assignment]);
  assert.deepEqual(cleaned.maintenanceRecords, [{ ...maintenance, developerIds: [real.id] }]);
  assert.deepEqual(cleaned.dismissedNotificationIds, ['maint_started_real-maintenance']);
  assert.deepEqual(removeDemoOperations(createEmptyState()), createEmptyState());
});

test('payroll cleanup removes seeded-only months and sample relationships while preserving mixed-month records', () => {
  const { operations, data, row } = fixture();
  operations.employees.push(staff('custom-demo', { isDemo: true }));
  const sample = { ...row, id: month + '/emp_rafi', employeeId: 'emp_rafi' };
  const legacyMonth = '2026-10';
  data.demoSeeded = true;
  data.settings.payDay = 22;
  data.compensation.emp_rafi = defaultCompensation();
  data.periods[month].rows.push(sample);
  data.periods[legacyMonth] = { ...data.periods[month], month: legacyMonth, rows: [{ ...sample, id: legacyMonth + '/emp_rafi' }] };
  data.payments = [payment(row, 1000), payment(sample, 2000, { id: sample.id + '/sample-payment' }),
    payment(row, 3000, { id: 'removed-project-payment', salaryId: undefined, outsourcedPaymentId: 'sample-project-payout' })];
  data.outsourcedPayables = [{
    id: 'sample-project-payout', employeeId: row.employeeId, name: row.name, role: row.role,
    projectId: 'proj_pulsepay', project: 'Former project', amount: 3000, notes: '', createdDate: month + '-01',
  }];
  data.loans = [{ id: 'sample-loan', kind: 'Advance', employeeId: 'custom-demo', name: 'Example', date: month + '-01', amount: 3000, monthly: 1000, notes: '' }];
  data.audit = [{ action: 'Loaded fictional payroll examples', subject: 'Demonstration data', date: month + '-01' },
    { action: 'Confirmed salary', subject: row.name, date: month + '-01' }];
  const cleaned = removeDemoPayroll(data, demoReferences(operations));
  assert.deepEqual(Object.keys(cleaned.periods), [month]);
  assert.deepEqual(cleaned.periods[month].rows, [row]);
  assert.equal(cleaned.settings.payDay, 22);
  assert.deepEqual(Object.keys(cleaned.compensation), ['alpha']);
  assert.deepEqual(cleaned.payments, [data.payments[0]]);
  assert.deepEqual(cleaned.audit, [data.audit[1]]);
  assert.deepEqual(cleaned.loans, []);
  assert.deepEqual(cleaned.outsourcedPayables, []);
  assert.equal(cleaned.demoSeeded, undefined);
  assert.strictEqual(removeDemoPayroll(cleaned), cleaned);
  assert.strictEqual(removeDemoPayroll(emptyPayroll()).payments.length, 0);
});

function fixtureStorage(values: Record<string, string>) {
  return {
    getItem: (key: string) => values[key] ?? null,
    setItem: (key: string, value: string) => { values[key] = value; },
    removeItem: (key: string) => { delete values[key]; },
  };
}

test('retires the old sample workspace, including sample payroll, settings and mode flags', () => {
  const operations = projectWorkspace();
  const worker = { ...staff('sample-person-5'), name: 'Example employee' };
  const project = { ...operations.projects[0], id: 'sample-development-0' };
  operations.employees = [worker];
  operations.projects = [project];
  operations.settings = { ...operations.settings, companyName: 'Xavinex Sample Workspace',
    holidays: [{ date: '2026-12-14', label: 'Annual planning day' }] };
  const payroll = createPeriod(emptyPayroll(), operations, month, 160);
  const row = rowForMonth(payroll, month);
  payroll.compensation[worker.id] = defaultCompensation();
  payroll.payments = [payment(row, 1000)];
  payroll.audit = [{ action: 'Confirmed salary', subject: 'Example employee · 2026-11', date: '2026-11-25' }];
  const actualOperations = JSON.stringify(projectWorkspace());
  const actualPayroll = JSON.stringify(emptyPayroll());
  const values = {
    [workspaceKeys.operations]: actualOperations,
    [workspaceKeys.payroll]: actualPayroll,
    xavinex_sample_operations_v1: JSON.stringify(operations),
    xavinex_sample_payroll_v1: JSON.stringify(payroll),
    xavinex_sample_content_version: '3',
    xavinex_workspace_preference_v1: 'company',
  };
  const tab = { xavinex_workspace_mode_v2: 'sample', xavinex_sample_workspace: 'sample' };
  retireSampleWorkspace(fixtureStorage(values), fixtureStorage(tab));
  assert.deepEqual(values, { [workspaceKeys.operations]: actualOperations, [workspaceKeys.payroll]: actualPayroll });
  assert.deepEqual(tab, {});
  retireSampleWorkspace(fixtureStorage(values), fixtureStorage(tab));
  assert.deepEqual(values, { [workspaceKeys.operations]: actualOperations, [workspaceKeys.payroll]: actualPayroll });
});

test('cleanup preserves genuine records and settings when current sample IDs were imported', () => {
  const { operations, data, row } = fixture();
  operations.employees.push({ ...staff('sample-person-5'), name: 'Example staff' });
  operations.settings = { ...operations.settings, companyName: 'My Company',
    holidays: [{ date: '2026-12-14', label: 'Office closure' }] };
  const fake = { ...row, employeeId: 'sample-person-5', id: month + '/sample-person-5', name: 'Example staff' };
  data.periods[month].rows.push(fake);
  data.payments = [payment(row, 3000), payment(fake, 8000, { id: 'sample-transfer' }),
    payment(row, 5000, { id: 'restored-demo-payment', salaryId: undefined, outsourcedPaymentId: 'sample-invoice-4-2026-11' })];
  data.audit = [{ action: 'Confirmed salary', subject: row.name, date: month + '-01' },
    { action: 'Confirmed salary', subject: 'Example staff · 2026-11', date: month + '-01' }];
  const cleaned = removeDemoPayroll(data, demoReferences(operations));
  assert.deepEqual(cleaned.payments, [data.payments[0]]);
  assert.deepEqual(cleaned.audit, [data.audit[0]]);
  assert.deepEqual(cleaned.periods[month].rows, [row]);
  assert.deepEqual(removeDemoOperations(operations).settings, operations.settings);
  assert.deepEqual(removeDemoOperations(operations).employees.map((employee) => employee.id), [row.employeeId]);
});

test('retirement keeps independent unmarked records from a former sample store recoverable', () => {
  const operations = projectWorkspace();
  const sampleWorker = staff('sample-person-3');
  operations.employees.push(sampleWorker);
  const values: Record<string, string> = { xavinex_sample_operations_v1: JSON.stringify(operations) };
  retireSampleWorkspace(fixtureStorage(values));
  assert.deepEqual(JSON.parse(values.xavinex_sample_operations_v1).employees, [operations.employees[0]]);
  assert.equal(JSON.parse(values.xavinex_sample_operations_v1).projects.length, 1);
  assert.equal(values[workspaceKeys.operations], undefined);
});
