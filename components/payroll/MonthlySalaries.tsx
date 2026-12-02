'use client';

import { useRef, useState, type FormEvent } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { usePayroll } from '../../context/PayrollContext';
import {
  actualWorkingHours, calculateSalary, decimal, isPendingSupplementalSalary, isSalaryConfirmed, noSalaryExtras, positive,
  salaryBalance, sum, withActualWorkingHours, type PayrollPeriod, type SalaryRow,
} from '../../lib/payroll';
import { panel, secondaryButton } from '../views/PlanningUI';
import { Badge, control, Empty, Field, monthLabel, PayrollDialog, pkr, primary, table } from './PayrollUI';
import RecordPaymentDialog from './RecordPaymentDialog';
import PayrollMonthPicker from './PayrollMonthPicker';

const extraFields = [
  ['subscription', 'Subscription Reimbursement'], ['incentive', 'Extra Project Payment'], ['bonus', 'Performance Bonus'],
  ['recognition', 'Employee of the Month Bonus'], ['previous', 'Previous Outstanding Amount'], ['otherAddition', 'Other Additional Payments'],
  ['deduction', 'Advance or Loan Deduction'], ['otherDeduction', 'Other Deductions'],
] as const;

function SalaryEditor({ period, row, close }: { period: PayrollPeriod; row: SalaryRow; close: () => void }) {
  const { payroll, change } = usePayroll();
  const { pushToast } = useOperations();
  const [actual, setActual] = useState(() => String(actualWorkingHours(row)));
  const [extras, setExtras] = useState(() => Object.fromEntries(extraFields.map(([key]) => [key, String((row.extras?.[key] ?? 0) / 100)])));
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const recorded = salaryBalance(payroll, period, row);
  const readOnly = (period.status === 'Finalized' && !isPendingSupplementalSalary(row)) || recorded.transferred > 0 || recorded.moved > 0;
  function values() {
    return {
      actualHours: decimal(actual || 0) / 100,
      extras: extraFields.reduce((items, [key]) => ({ ...items, [key]: decimal(extras[key] || 0) }), noSalaryExtras),
    };
  }
  let preview = recorded;
  try {
    if (!readOnly) {
      const input = values();
      preview = { ...recorded, ...calculateSalary(withActualWorkingHours({ ...row, extras: input.extras }, input.actualHours), period.rounding) };
    }
  } catch { /* Keep the saved total visible while a number is being edited. */ }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || readOnly) return;
    busy.current = true;
    setSaving(true);
    try {
      const input = values();
      if (await change('Confirmed salary', row.name + ' · ' + period.month, { type: 'review', month: period.month, original: row, ...input })) close();
    } catch (error) {
      pushToast({ type: 'error', title: (error as Error).message });
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return <PayrollDialog title={row.name + ' · ' + monthLabel(period.month)} close={close}>
    <form onSubmit={submit} className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div><dt className="text-xs text-slate-500">Basic Salary</dt><dd className="font-bold">{pkr(row.basic)}</dd></div>
        <div><dt className="text-xs text-slate-500">Expected Working Hours</dt><dd className="font-bold">{row.expected} h</dd></div>
      </dl>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Total Actual Working Hours"><input autoFocus className={control} type="number" min="0" max="1000" step=".01" value={actual}
          readOnly={readOnly} onChange={(event) => setActual(event.target.value)} required /></Field>
        <Field label="Regular Working Hours"><input className={control} type="number" value={preview.regularHours} readOnly /></Field>
        <Field label="Overtime Hours"><input className={control} type="number" value={preview.overtimeHours} readOnly /></Field>
        <Field label="Shortfall Hours"><input className={control} type="number" value={preview.shortfallHours} readOnly /></Field>
      </div>
      <fieldset className="grid gap-3 sm:grid-cols-2" disabled={readOnly}>
        <legend className="mb-2 text-sm font-bold">Salary adjustments (PKR)</legend>
        {extraFields.map(([key, label]) => <Field key={key} label={label}><input className={control} type="number" min="0" max="9999999999.99" step=".01"
          value={extras[key]} onChange={(event) => setExtras({ ...extras, [key]: event.target.value })} /></Field>)}
      </fieldset>
      {row.carries.length > 0 && <p className="text-xs text-slate-500">Includes {pkr(recorded.carried)} carried from earlier payroll.</p>}
      {(row.additions.length > 0 || row.deductions.length > 0 || row.repayments.length > 0) && <details className="text-xs text-slate-500">
        <summary className="cursor-pointer">Earlier adjustments included in this salary</summary>
        {[...row.additions.filter((item) => item.approved), ...row.deductions].map((item) => <p key={item.id}>{item.category} · {item.description} · {pkr(item.amount)}</p>)}
        {row.repayments.map((item) => <p key={item.loanId}>Advance or loan repayment · {pkr(item.amount)}</p>)}
      </details>}
      {recorded.transferred > 0 && <p className="text-xs text-slate-500">Payments · {payroll.payments.filter((payment) => payment.salaryId === row.id)
        .map((payment) => payment.date + ' · ' + payment.method + ' · ' + pkr(payment.amount)).join(' / ')}</p>}
      <dl className="grid gap-2 rounded-xl bg-blue-50 p-3 text-sm dark:bg-blue-950 sm:grid-cols-3" aria-live="polite">
        <div><dt className="text-xs text-slate-600 dark:text-slate-300">Normal Hourly Rate</dt><dd className="font-bold">{pkr(preview.normalRate)}</dd></div>
        <div><dt className="text-xs text-slate-600 dark:text-slate-300">Overtime Hourly Rate</dt><dd className="font-bold">{pkr(preview.overtimeRate)}</dd></div>
        <div><dt className="text-xs text-slate-600 dark:text-slate-300">Calculated Regular Salary</dt><dd className="font-bold">{pkr(preview.regular)}</dd></div>
        <div><dt className="text-xs text-slate-600 dark:text-slate-300">Overtime Pay{!readOnly && ' (1.25×)'}</dt><dd className="font-bold">{pkr(preview.overtime)}</dd></div>
        <div><dt className="text-xs text-slate-600 dark:text-slate-300">Final Payable Salary</dt><dd className="font-extrabold text-brand-link dark:text-brand-light-blue">{pkr(preview.net)}</dd></div>
      </dl>
      {!readOnly && <div className="flex justify-end"><button className={primary + ' disabled:opacity-50'} disabled={saving}>Save &amp; Confirm Salary</button></div>}
    </form>
  </PayrollDialog>;
}

export default function MonthlySalaries({ month, selectMonth }: { month: string; selectMonth: (month: string) => void }) {
  const { saving: workspaceSaving, pushToast } = useOperations();
  const { payroll, change } = usePayroll();
  const [modal, setModal] = useState<{ type: 'edit' | 'pay'; row: SalaryRow; amount: number }>();
  const [hoursDialog, setHoursDialog] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const period = payroll.periods[month];
  const locked = payroll.payments.some((payment) => payment.salaryId && payment.period === month);
  const entries = period?.rows.map((row) => {
    const balance = salaryBalance(payroll, period, row);
    const confirmed = isSalaryConfirmed(period, row);
    const paymentStatus = balance.status === 'Paid' ? 'Paid' : balance.status === 'Carried Forward' ? 'Carried Forward' : balance.transferred ? 'Partially Paid' : 'Unpaid';
    return { row, balance, confirmed, paymentStatus };
  }) ?? [];
  const total = sum(entries.filter((item) => item.confirmed), (item) => item.balance.net);
  const paid = sum(entries, (item) => item.balance.transferred);
  const unpaid = sum(entries.filter((item) => item.confirmed), (item) => item.balance.outstanding);

  async function saveHours(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const hours = positive(String(new FormData(event.currentTarget).get('hours'))) / 100;
      const saved = await change(period ? 'Updated monthly expected hours' : 'Generated monthly payroll', month,
        { type: period ? 'expectedHours' : 'generate', month, hours });
      if (saved) setHoursDialog(false);
    } catch (error) {
      pushToast({ type: 'error', title: (error as Error).message });
    } finally { setSaving(false); }
  }

  async function syncEmployees() {
    if (syncing || workspaceSaving) return;
    setSyncing(true);
    try {
      if (await change('Synced payroll employees', month, { type: 'addEligible', month })) {
        pushToast({ type: 'success', title: 'Employees synced', description: `All eligible in-house employees are listed for ${monthLabel(month)}.` });
      }
    } finally {
      setSyncing(false);
    }
  }

  function actions(entry: typeof entries[number]) {
    const { row, balance, confirmed } = entry;
    return <div className="flex flex-wrap gap-2">
      <button type="button" className={secondaryButton} onClick={() => setModal({ type: 'edit', row, amount: 0 })}>
        {(period?.status === 'Finalized' && !isPendingSupplementalSalary(row)) || balance.transferred || balance.moved ? 'View Payroll' : 'Edit Payroll'}
      </button>
      {confirmed && balance.outstanding > 0 && <button type="button" className={primary}
        onClick={() => setModal({ type: 'pay', row, amount: balance.outstanding })}>Record Payment</button>}
    </div>;
  }

  return <div className="space-y-4">
    <PayrollMonthPicker title="Monthly Salaries" month={month} selectMonth={selectMonth}
      populatedMonths={Object.keys(payroll.periods)} marker="Payroll generated" />
    <section className={panel}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-800 sm:p-5">
        <div><h3 className="font-display text-lg font-extrabold">{monthLabel(month)}</h3>
          {period && <p className="text-xs text-slate-500">{entries.length} employees{period.expectedOverride ? ' · ' + period.expectedOverride + ' expected hours' : ''}</p>}
        </div>
        {!period && <button type="button" className={primary} onClick={() => setHoursDialog(true)}><Plus size={15} /> Generate Payroll</button>}
        {period && <div className="flex flex-wrap gap-2">
          {!locked && <button type="button" className={secondaryButton} onClick={() => setHoursDialog(true)}>Update Expected Hours</button>}
          <button type="button" className={`${secondaryButton} disabled:opacity-50`} disabled={syncing || workspaceSaving} onClick={syncEmployees}>
            <RefreshCw size={15} aria-hidden="true" className={syncing ? 'motion-safe:animate-spin' : undefined} />
            {syncing ? 'Syncing Employees…' : 'Sync Employees'}
          </button>
        </div>}
      </header>
      {!period ? <Empty>Payroll hasn’t been generated for this month.</Empty> : <>
        <dl className="grid grid-cols-3 gap-3 bg-slate-50 px-4 py-3 dark:bg-slate-950 sm:px-5">
          {[['Calculated total', total], ['Paid', paid], ['Unpaid', unpaid]].map(([label, amount]) =>
            <div key={label}><dt className="text-xs text-slate-500">{label}</dt><dd className="break-words text-sm font-bold">{pkr(Number(amount))}</dd></div>)}
        </dl>
        <ul className="space-y-2 p-3 lg:hidden">
          {entries.map((entry) => <li key={entry.row.id} className="space-y-3 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" className="text-left text-sm font-extrabold" onClick={() => setModal({ type: 'edit', row: entry.row, amount: 0 })}>
                {entry.row.name}<span className="block text-xs font-medium text-slate-500">{entry.row.role}</span>
              </button>
              <div className="flex flex-wrap gap-1"><Badge status={entry.confirmed ? 'Calculated' : 'Pending Adjustment'} /><Badge status={entry.paymentStatus} /></div>
            </div>
            <dl className="grid grid-cols-2 gap-2">
              <div><dt className="text-slate-500">Basic Salary</dt><dd>{pkr(entry.row.basic)}</dd></div>
              <div><dt className="text-slate-500">Expected / Actual Hours</dt><dd>{entry.row.expected} / {entry.balance.totalHours} h</dd></div>
              <div><dt className="text-slate-500">Calculated Salary</dt><dd className="font-bold">{entry.confirmed ? pkr(entry.balance.net) : '—'}</dd></div>
            </dl>
            {actions(entry)}
          </li>)}
        </ul>
        <div className="hidden overflow-x-auto lg:block">
          <table className={table}>
            <thead><tr>{['Employee Name', 'Role', 'Basic Salary', 'Expected Hours', 'Actual Hours', 'Calculated Salary', 'Adjustment Status', 'Payment Status', 'Actions'].map((label) =>
              <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{entries.map((entry) => <tr key={entry.row.id}>
              <td><button type="button" className="text-left font-bold hover:text-brand-link" onClick={() => setModal({ type: 'edit', row: entry.row, amount: 0 })}>{entry.row.name}</button></td>
              <td>{entry.row.role}</td><td className="whitespace-nowrap">{pkr(entry.row.basic)}</td><td>{entry.row.expected}</td>
              <td>{entry.confirmed || entry.balance.totalHours ? entry.balance.totalHours : '—'}</td>
              <td className="whitespace-nowrap font-bold">{entry.confirmed ? pkr(entry.balance.net) : '—'}</td>
              <td><Badge status={entry.confirmed ? 'Calculated' : 'Pending Adjustment'} /></td><td><Badge status={entry.paymentStatus} /></td><td>{actions(entry)}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </>}
    </section>
    {hoursDialog && <PayrollDialog title={period ? 'Update Expected Hours' : 'Generate Payroll'} close={() => setHoursDialog(false)}>
      <form className="space-y-4" onSubmit={saveHours}>
        <Field label="What are the expected working hours for this month?"><input autoFocus className={control} type="number" name="hours" min=".01" max="1000" step=".01"
          placeholder="e.g. 168" defaultValue={period?.expectedOverride ?? period?.rows[0]?.expected} required /></Field>
        <div className="flex justify-end"><button className={primary + ' disabled:opacity-50'} disabled={saving}>{period ? 'Save Expected Hours' : 'Generate Payroll'}</button></div>
      </form>
    </PayrollDialog>}
    {period && modal?.type === 'edit' && <SalaryEditor period={period} row={modal.row} close={() => setModal(undefined)} />}
    {modal?.type === 'pay' && <RecordPaymentDialog name={modal.row.name} month={month} amount={modal.amount} close={() => setModal(undefined)}
      record={(method, date, id) => change('Recorded salary payment', modal.row.name + ' · ' + month, { type: 'salaryPayment', month, rowId: modal.row.id, amount: modal.amount, method, id, date })} />}
  </div>;
}
