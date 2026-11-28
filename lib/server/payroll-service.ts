import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { employeeRole } from '../employee-roles';
import {
  addEligibleEmployees, addOutsourcedPayable, carrySalary, changeOutsourcedPayable, changePeriodStatus, createPeriod, editSalary, payConfirmedSalary,
  payOutsourcedPayable, projectCompletionDate, recordPayment, reviewSalary, updatePeriodHours, type PayrollData,
} from '../payroll';
import type { PayrollCommand } from '../payroll-command';
import type { OperationsState } from '../types';
import { HttpError } from './http';
import { agreement, date, extras, id, loan, money, month, monthlyHours, payableInput, payment, paymentMethod, payrollSettings, salary } from './schemas';

const positiveHours = monthlyHours.min(0.01);
export const commandSchema: z.ZodType<PayrollCommand> = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('generate'), month, hours: positiveHours }),
  z.strictObject({ type: z.literal('expectedHours'), month, hours: positiveHours }),
  z.strictObject({ type: z.literal('review'), month, original: salary, regular: monthlyHours, overtime: monthlyHours, extras }),
  z.strictObject({ type: z.literal('salaryPayment'), month, rowId: id, amount: money.min(1), method: paymentMethod, id, date }),
  z.strictObject({ type: z.enum(['createPayable', 'editPayable']), payment: payableInput }),
  z.strictObject({ type: z.literal('removePayable'), payableId: id }),
  z.strictObject({ type: z.literal('payPayable'), payableId: id, id, method: paymentMethod, date }),
  z.strictObject({ type: z.literal('payment'), payment }),
  z.strictObject({ type: z.literal('settings'), settings: payrollSettings }),
  z.strictObject({ type: z.literal('createLoan'), loan }),
  z.strictObject({ type: z.literal('editLoan'), id, monthly: money.min(1) }),
  z.strictObject({ type: z.literal('editSalary'), month, row: salary }),
  z.strictObject({ type: z.literal('saveAgreement'), agreement, original: agreement.optional() }),
  z.strictObject({ type: z.literal('reachMilestone'), agreementId: id, installmentId: id }),
  z.strictObject({ type: z.literal('addEligible'), month }),
  z.strictObject({ type: z.literal('periodStatus'), month, status: z.enum(['Draft', 'Ready for Payment', 'Finalized']) }),
  z.strictObject({ type: z.literal('carry'), month, rowId: id, target: month }),
]);

function same(left: unknown, right: unknown) {
  return isDeepStrictEqual(JSON.parse(JSON.stringify(left)), JSON.parse(JSON.stringify(right)));
}

export function applyPayrollCommand(data: PayrollData, ops: OperationsState, today: string, command: PayrollCommand): PayrollData {
  try {
    switch (command.type) {
      case 'generate': return createPeriod(data, ops, command.month, command.hours);
      case 'expectedHours': return updatePeriodHours(data, command.month, command.hours);
      case 'review': {
        const current = data.periods[command.month]?.rows.find((row) => row.id === command.original.id);
        if (!current || !same(current, command.original)) throw new Error('This salary changed. Reopen it to see the latest amounts.');
        return reviewSalary(data, command.month, current, {
          expected: current.expected, regular: command.regular, overtime: command.overtime, extras: command.extras,
        }, today);
      }
      case 'salaryPayment': return payConfirmedSalary(data, command.month, command.rowId, command.amount,
        command.method, command.id, today, ops, command.date);
      case 'createPayable': return addOutsourcedPayable(data, ops, command.payment, today);
      case 'editPayable': return changeOutsourcedPayable(data, ops, command.payment.id, command.payment);
      case 'removePayable': return changeOutsourcedPayable(data, ops, command.payableId);
      case 'payPayable': return payOutsourcedPayable(data, command.payableId, command.id, command.method, command.date, today, ops);
      case 'payment': {
        const entry = command.payment;
        if (entry.salaryId && entry.period) {
          const row = data.periods[entry.period]?.rows.find((row) => row.id === entry.salaryId);
          if (!row) throw new Error('This salary is unavailable.');
          return recordPayment(data, { ...entry, employeeId: row.employeeId, name: row.name, role: row.role }, ops, today);
        }
        if (entry.agreementId) {
          const item = data.agreements.find((item) => item.id === entry.agreementId);
          if (!item) throw new Error('This agreement is unavailable.');
          return recordPayment(data, { ...entry, employeeId: item.employeeId,
            name: item.name, role: item.role, project: item.projectName }, ops, today);
        }
        throw new Error('Use the outsourced payment workflow to record this payment.');
      }
      case 'settings': return { ...data, settings: command.settings };
      case 'createLoan': {
        const item = command.loan;
        if (data.loans.some((loan) => loan.id === item.id)) return data;
        const employee = ops.employees.find((employee) => employee.id === item.employeeId && employee.employmentType !== 'outsourced');
        if (!employee || item.date > today) throw new Error('Choose an in-house employee and a valid issue date.');
        return { ...data, loans: [...data.loans, { ...item, name: employee.name }] };
      }
      case 'editLoan': {
        const item = data.loans.find((loan) => loan.id === command.id);
        if (!item || command.monthly > item.amount) throw new Error('Check the loan amount and monthly deduction.');
        return { ...data, loans: data.loans.map((loan) => loan.id === item.id ? { ...loan, monthly: command.monthly } : loan) };
      }
      case 'editSalary': {
        const edit = command.row;
        return editSalary(data, command.month, edit.id, (row) => ({
          ...row, leave: edit.leave, paidAdjustment: edit.paidAdjustment, multiplier: edit.multiplier,
          overtimeApproved: edit.overtimeApproved, additions: edit.additions, deductions: edit.deductions,
          repayments: edit.repayments, carries: row.carries.filter((carry) => edit.carries.some((item) => item.from === carry.from)),
        }));
      }
      case 'saveAgreement': {
        const input = command.agreement;
        const current = data.agreements.find((item) => item.employeeId === input.employeeId && item.projectId === input.projectId);
        const employee = ops.employees.find((item) => item.id === input.employeeId && item.employmentType === 'outsourced');
        const project = ops.projects.find((item) => item.id === input.projectId);
        if (!project || !employee) throw new Error('Choose an outsourced team member and project.');
        if ((current && (!command.original || !same(current, command.original) || current.id !== input.id))
          || (!current && (command.original || data.agreements.some((item) => item.id === input.id)))) {
          throw new Error('This agreement changed. Reopen it to review the latest version.');
        }
        if (current && data.payments.some((entry) => entry.agreementId === current.id)
          && (current.amount !== input.amount || current.arrangement !== input.arrangement || !same(current.installments, input.installments))) {
          throw new Error('The installment schedule is locked after a payment.');
        }
        const item = { ...input, name: employee.name, role: employeeRole(employee), projectName: project.name };
        return { ...data, agreements: current ? data.agreements.map((entry) => entry.id === item.id ? item : entry) : [...data.agreements, item] };
      }
      case 'reachMilestone': {
        const agreement = data.agreements.find((item) => item.id === command.agreementId);
        if (!agreement?.installments.some((item) => item.id === command.installmentId && item.trigger === 'milestone')) {
          throw new Error('This milestone is unavailable.');
        }
        return { ...data, agreements: data.agreements.map((item) => item.id !== agreement.id ? item : {
          ...item, installments: item.installments.map((part) => part.id === command.installmentId
            ? { ...part, reachedDate: part.reachedDate ?? today } : part),
        }) };
      }
      case 'addEligible': return addEligibleEmployees(data, ops, command.month);
      case 'periodStatus': return changePeriodStatus(data, command.month, command.status, new Date().toISOString());
      case 'carry': return carrySalary(data, command.month, command.rowId, command.target);
    }
  } catch (error) {
    if (error instanceof Error) throw new HttpError(422, error.message);
    throw error;
  }
}

export function applyCompletedMilestones(data: PayrollData, operations: OperationsState): PayrollData {
  let changed = false;
  const agreements = data.agreements.map((agreement) => {
    const reachedDate = projectCompletionDate(operations, agreement.projectId)?.slice(0, 10);
    if (!reachedDate || !agreement.installments.some((item) => item.trigger === 'completion' && !item.reachedDate)) return agreement;
    changed = true;
    return { ...agreement, installments: agreement.installments.map((item) => item.trigger === 'completion' && !item.reachedDate
      ? { ...item, reachedDate } : item) };
  });
  return changed ? { ...data, agreements } : data;
}
