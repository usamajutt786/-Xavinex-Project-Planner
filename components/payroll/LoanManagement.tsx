'use client';

import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { usePayroll } from '../../context/PayrollContext';
import { isoDate, loanBalance, positive, type Loan } from '../../lib/payroll';
import { panel, secondaryButton } from '../views/PlanningUI';
import { Badge, control, Empty, Field, InlineNumber, monthLabel, PayrollDialog, pkr, primary, table } from './PayrollUI';

export default function LoanManagement() {
  const { state, todayIso, pushToast } = useOperations();
  const { payroll, change } = usePayroll();
  const [open, setOpen] = useState(false);
  const [showForm, setShowForm] = useState(false);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? '').trim();
    try {
      const employee = state.employees.find((item) => item.id === value('employee') && item.active && item.employmentType !== 'outsourced');
      if (!employee) throw new Error('Choose an active in-house employee.');
      const loan: Loan = {
        id: crypto.randomUUID(), employeeId: employee.id, name: employee.name,
        kind: value('kind') === 'Loan' ? 'Loan' : 'Advance', date: value('date'),
        amount: positive(value('amount')), monthly: positive(value('monthly')), notes: value('notes'),
      };
      if (!isoDate(loan.date) || loan.date > todayIso || loan.monthly > loan.amount) throw new Error('Check the issue date and monthly deduction.');
      if (await change(`Issued employee ${loan.kind.toLowerCase()}`, employee.name, (data) => ({ ...data, loans: [...data.loans, loan] }))) setShowForm(false);
    } catch (error) {
      pushToast({ type: 'error', title: (error as Error).message });
    }
  }

  return <section className={panel}>
    <div className="flex flex-wrap items-center justify-between gap-2 p-4">
      <div><h2 className="font-display text-lg font-extrabold">Salary advances & loans</h2>
        <p className="text-xs text-slate-500">Review advance and loan balances and recorded repayments.</p></div>
      <div className="flex gap-2">
        <button type="button" className={secondaryButton} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'} balances</button>
        <button type="button" className={primary} onClick={() => { setOpen(true); setShowForm(true); }}><Plus size={14} /> Record advance or loan</button>
      </div>
    </div>
    {open && (payroll.loans.length ? <div className="overflow-x-auto"><table className={table}>
      <thead><tr><th>Employee</th><th>Issued</th><th>Principal</th><th>Recovered</th><th>Remaining</th><th>Monthly deduction</th><th>Status</th><th>Repayments</th></tr></thead>
      <tbody>{payroll.loans.map((loan) => {
        const balance = loanBalance(payroll, loan);
        return <tr key={loan.id}>
          <td className="font-bold">{loan.name}<span className="block font-normal text-slate-500">{loan.kind}{loan.notes && ' · ' + loan.notes}</span></td>
          <td>{loan.date}</td><td>{pkr(loan.amount)}</td><td>{pkr(balance.recovered)}</td><td>{pkr(balance.remaining)}</td>
          <td><InlineNumber label={`Monthly deduction for ${loan.name}`} value={loan.monthly} moneyValue min={.01} max={loan.amount / 100}
            onCommit={(monthly) => change('Adjusted monthly repayment amount', loan.name, (data) => ({ ...data, loans: data.loans.map((item) => item.id === loan.id ? { ...item, monthly } : item) }))} /></td>
          <td><Badge status={balance.remaining ? 'Outstanding' : 'Repaid'} /></td>
          <td>{balance.applied.length ? <details><summary className="cursor-pointer font-bold">{balance.applied.length} entries</summary>
            {balance.applied.map((entry) => <p key={entry.month} className="whitespace-nowrap">{monthLabel(entry.month)} · {pkr(entry.amount)} · {entry.recovered ? 'Recovered' : entry.reserved ? 'Reserved' : 'Draft'}</p>)}
          </details> : '—'}</td>
        </tr>;
      })}</tbody></table></div> : <Empty>No advances or loans recorded.</Empty>)}
    {showForm && <PayrollDialog title="Record a salary advance or loan" close={() => setShowForm(false)}>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={create}>
        <Field label="Employee"><select className={control} name="employee" required><option value="">Select employee</option>
          {state.employees.filter((employee) => employee.active && employee.employmentType !== 'outsourced').map((employee) => <option value={employee.id} key={employee.id}>{employee.name}</option>)}
        </select></Field>
        <Field label="Type"><select className={control} name="kind"><option>Advance</option><option>Loan</option></select></Field>
        <Field label="Principal (PKR)"><input className={control} name="amount" type="number" min=".01" step=".01" required /></Field>
        <Field label="Monthly deduction (PKR)"><input className={control} name="monthly" type="number" min=".01" step=".01" required /></Field>
        <Field label="Date issued"><input className={control} name="date" type="date" defaultValue={todayIso} max={todayIso} required /></Field>
        <Field label="Notes"><input className={control} name="notes" maxLength={400} /></Field>
        <div className="flex justify-end sm:col-span-2"><button className={primary}>Save advance or loan</button></div>
      </form>
    </PayrollDialog>}
  </section>;
}
