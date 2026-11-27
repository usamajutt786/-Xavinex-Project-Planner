'use client';

import { useState } from 'react';
import { useOperations } from '../../context/OperationsContext';
import { usePayroll } from '../../context/PayrollContext';
import { sum } from '../../lib/payroll';
import type { ReportRows } from '../../lib/payroll-exports';
import { panel } from '../views/PlanningUI';
import { Badge, control, Empty, Field, pkr, table } from './PayrollUI';
import ExportButtons from './ExportButtons';

export default function PaymentHistory({ month }: { month: string }) {
  const { payroll } = usePayroll();
  const { state } = useOperations();
  const [employee, setEmployee] = useState('');
  const [method, setMethod] = useState('');
  const [category, setCategory] = useState('');
  const [scope, setScope] = useState('month');
  const people = new Map([...payroll.payments.map((payment) => [payment.employeeId, payment.name] as const),
    ...state.employees.map((person) => [person.id, person.name] as const)]);
  const methods = Array.from(new Set([...payroll.settings.methods, ...payroll.payments.map((item) => item.method)]));
  const entries = payroll.payments.filter((payment) =>
    (scope === 'all' || (scope === 'month' ? payment.date.slice(0, 7) === month : payment.period === month))
    && (!employee || payment.employeeId === employee) && (!method || payment.method === method)
    && (!category || (category === 'salary' ? !!payment.salaryId : !payment.salaryId)))
    .sort((a, b) => b.date.localeCompare(a.date));
  const totals = new Map<string, number>();
  for (const entry of entries) {
    const key = entry.date.slice(0, 7);
    totals.set(key, (totals.get(key) ?? 0) + entry.amount);
  }
  const report: ReportRows = [['Transaction date', 'Employee', 'Category', 'Payroll month', 'Project', 'Amount (PKR)', 'Method', 'Reference', 'Transaction ID', 'Notes', 'Proof filename'],
    ...entries.map((entry) => [entry.date, entry.name, entry.salaryId ? 'Salary' : entry.standaloneOutsourced ? 'Outsourced payment' : 'Outsourced project', entry.period ?? '',
      entry.project ?? '', entry.amount / 100, entry.method, entry.reference, entry.transaction, entry.notes, entry.proof?.name ?? ''])];

  return <section className={panel}>
    <header className="flex flex-wrap justify-between gap-3 border-b border-slate-200 p-4 sm:p-5 dark:border-slate-800">
      <div><h2 className="font-display text-xl font-extrabold">Payment history</h2><p className="mt-1 text-xs text-slate-500">Confirmed salary and outsourced transactions.</p></div>
      <div className="rounded-xl bg-emerald-50 px-4 py-2 dark:bg-emerald-950">
        <span className="block text-xs font-semibold text-emerald-700 dark:text-emerald-300">Filtered total</span>
        <strong className="text-lg text-emerald-800 dark:text-emerald-200">{pkr(sum(entries, (item) => item.amount))}</strong>
      </div>
    </header>
    <div className="flex flex-wrap items-end justify-between gap-3 p-4 sm:px-5">
      <div className="flex flex-wrap gap-2">
        <Field label="Period filter"><select className={control} value={scope} onChange={(event) => setScope(event.target.value)}>
          <option value="month">Payment date in selected month</option><option value="payroll">Related payroll month</option><option value="all">All dates</option>
        </select></Field>
        <Field label="Employee or resource"><select className={control} value={employee} onChange={(event) => setEmployee(event.target.value)}>
          <option value="">Everyone</option>{Array.from(people).sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></Field>
        <Field label="Payment type"><select className={control} value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="">All types</option><option value="salary">Salary</option><option value="project">Outsourced</option>
        </select></Field>
        <Field label="Payment method"><select className={control} value={method} onChange={(event) => setMethod(event.target.value)}>
          <option value="">All methods</option>{methods.map((item) => <option key={item}>{item}</option>)}
        </select></Field>
      </div>
      <ExportButtons name={`xavinex-payment-ledger-${scope === 'all' ? 'all' : month}`} rows={report} />
    </div>
    {entries.length === 0 ? <Empty>No confirmed transactions match these filters.</Empty> : <>
      {totals.size > 1 && <div className="flex flex-wrap gap-2 px-4 pb-4 sm:px-5">{Array.from(totals, ([key, amount]) =>
        <span key={key} className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs dark:bg-slate-800">{key} · <strong>{pkr(amount)}</strong></span>)}</div>}
      <div className="overflow-x-auto"><table className={table}>
        <thead><tr><th>Transaction date</th><th>Payee</th><th>Category</th><th>Payroll month</th><th>Project</th><th>Amount</th><th>Method</th><th>Reference / transaction ID</th><th>Notes / proof</th></tr></thead>
        <tbody>{entries.map((entry) => <tr key={entry.id}>
          <td className="whitespace-nowrap">{entry.date}</td><td className="whitespace-nowrap font-bold">{entry.name}</td>
          <td><Badge status={entry.salaryId ? 'Salary' : entry.standaloneOutsourced ? 'Outsourced payment' : 'Outsourced project'} /></td><td>{entry.period ?? '—'}</td><td className="min-w-28">{entry.project ?? '—'}</td>
          <td className="whitespace-nowrap font-extrabold text-emerald-700 dark:text-emerald-300">{pkr(entry.amount)}</td><td className="whitespace-nowrap">{entry.method}</td>
          <td>{entry.reference || '—'}{entry.transaction && <span className="block text-slate-500">{entry.transaction}</span>}</td>
          <td className="min-w-32">{entry.notes || '—'}{entry.proof && <a href={entry.proof.data} download={entry.proof.name}
            className="block font-bold text-brand-link underline dark:text-brand-light-blue">Download proof</a>}</td>
        </tr>)}</tbody>
      </table></div>
    </>}
  </section>;
}
