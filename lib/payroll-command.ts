import type { Agreement, Loan, OutsourcedPayable, Payment, PayrollPeriod, PayrollSettings, SalaryExtras, SalaryRow, simplePaymentMethods } from './payroll';

type Method = typeof simplePaymentMethods[number];
export type PayrollCommand =
  | { type: 'generate'; month: string; hours: number }
  | { type: 'expectedHours'; month: string; hours: number }
  | { type: 'review'; month: string; original: SalaryRow; regular: number; overtime: number; extras: SalaryExtras }
  | { type: 'salaryPayment'; month: string; rowId: string; amount: number; method: Method; id: string; date: string }
  | { type: 'createPayable' | 'editPayable'; payment: Pick<OutsourcedPayable, 'id' | 'employeeId' | 'projectId' | 'amount' | 'notes'> }
  | { type: 'removePayable'; payableId: string }
  | { type: 'payPayable'; payableId: string; id: string; method: Method; date: string }
  | { type: 'payment'; payment: Payment }
  | { type: 'settings'; settings: PayrollSettings }
  | { type: 'createLoan'; loan: Loan }
  | { type: 'editLoan'; id: string; monthly: number }
  | { type: 'editSalary'; month: string; row: SalaryRow }
  | { type: 'saveAgreement'; agreement: Agreement; original?: Agreement }
  | { type: 'reachMilestone'; agreementId: string; installmentId: string }
  | { type: 'addEligible'; month: string }
  | { type: 'periodStatus'; month: string; status: PayrollPeriod['status'] }
  | { type: 'carry'; month: string; rowId: string; target: string };

