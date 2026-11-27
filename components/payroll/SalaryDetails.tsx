'use client';

import { useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { usePayroll } from '../../context/PayrollContext';
import { editSalary, isoDate, loanBalance, positive, salaryBalance, type PayrollPeriod, type SalaryRow } from '../../lib/payroll';
import { secondaryButton } from '../views/PlanningUI';
import { control, Field, InlineNumber, monthLabel, pkr, table } from './PayrollUI';

export default function SalaryDetails({ period, row }: { period: PayrollPeriod; row: SalaryRow }) {
  const { payroll, change } = usePayroll();
  const { todayIso, pushToast } = useOperations();
  const [isOpening, setIsOpening] = useState(false);
  const [entryType, setEntryType] = useState<'addition' | 'deduction'>();
  const edit = (action: string, transform: (row: SalaryRow) => SalaryRow) =>
    change(action, `${row.name} · ${period.month}`, (data) => editSalary(data, period.month, row.id, transform));
  const writable = period.status === 'Draft';
  const result = salaryBalance(payroll, period, row);
  const loans = payroll.loans.filter((loan) => loan.employeeId === row.employeeId && loan.date.slice(0, 7) <= period.month);
  const dates = payroll.payments.filter((payment) => payment.salaryId === row.id).map((payment) => payment.date).sort();

  async function addEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? '').trim();
    try {
      const entry = {
        id: crypto.randomUUID(), category: value('category'), description: value('description'),
        amount: positive(value('amount')), date: value('date'), notes: value('notes'),
      };
      if (!entry.description || !isoDate(entry.date)) throw new Error('Enter a description and a valid date.');
      const saved = await edit(entryType === 'addition' ? 'Added salary addition' : 'Added salary deduction', (current) =>
        entryType === 'addition'
          ? { ...current, additions: [...current.additions, { ...entry, approved: form.has('approved') }] }
          : { ...current, deductions: [...current.deductions, entry] });
      if (saved) setEntryType(undefined);
    } catch (error) {
      pushToast({ type: 'error', title: (error as Error).message });
    }
  }

  const hourFields = [
    { key: 'leave', label: 'Paid leave hours' },
    { key: 'paidAdjustment', label: 'Approved adjustment hours' },
    { key: 'multiplier', label: 'Overtime multiplier' },
  ] as const;
  const stats = [
    ['Total logged hours', result.totalHours], ['Eligible regular hours', result.eligibleHours],
    ['Normal hourly rate', pkr(result.normalRate)], ['Overtime hourly rate', pkr(result.overtimeRate)],
    ['Earned regular salary', pkr(result.regular)], ['Overtime payment', pkr(result.overtime)],
    ['Bonuses & incentives', pkr(result.bonuses)], ['Other additions', pkr(result.additions - result.bonuses - result.opening)],
    ['Prior balance included', pkr(result.carried + result.opening)], ['Gross pay', pkr(result.gross)],
    ['Deductions', pkr(result.deductions)], ['Carried to later payroll', pkr(result.moved)],
  ];

  return <div className="grid gap-4 rounded-xl border border-blue-200 bg-blue-50/50 p-4 dark:border-blue-900 dark:bg-blue-950/25">
    <div className="flex flex-wrap items-end gap-3">
      {hourFields.map(({ key, label }) => <div key={key} className="grid gap-1">
        <span className="text-[11px] font-bold">{label}</span>
        {writable ? <InlineNumber label={`${row.name}: ${label}`} value={row[key]} min={key === 'multiplier' ? .01 : 0} max={key === 'multiplier' ? 10 : 1000}
          onCommit={(value) => edit(key === 'multiplier' ? 'Changed overtime multiplier' : 'Updated paid hours', (current) => ({ ...current, [key]: value }))} />
          : <span>{row[key]}</span>}
      </div>)}
      <label className="flex items-center gap-2 rounded-lg px-2 py-2 font-semibold">
        <input type="checkbox" checked={row.overtimeApproved && row.overtimeEligible} disabled={!writable || !row.overtimeEligible}
          onChange={(event) => { const checked = event.target.checked; void edit('Updated overtime approval', (current) => ({ ...current, overtimeApproved: checked })); }} />
        {row.overtimeEligible ? 'Overtime approved' : 'Ineligible for overtime'}
      </label>
    </div>
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      {stats.map(([label, value]) => <div key={label} className="rounded-lg bg-white p-2.5 dark:bg-slate-900"><dt className="text-[11px] text-slate-500">{label}</dt><dd className="mt-1 font-bold tabular-nums">{value}</dd></div>)}
    </dl>
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-extrabold">Additions & deductions</h3>
        {writable && <div className="flex gap-2">
          <button type="button" className={secondaryButton} onClick={() => { setIsOpening(payroll.settings.categories[0] === 'Previous outstanding salary'); setEntryType('addition'); }}><Plus size={13} /> Addition</button>
          <button type="button" className={secondaryButton} onClick={() => { setIsOpening(false); setEntryType('deduction'); }}><Plus size={13} /> Deduction</button>
        </div>}
      </div>
      {entryType && writable && <form className="grid gap-2 rounded-lg bg-white p-3 sm:grid-cols-2 lg:grid-cols-4 dark:bg-slate-900" onSubmit={addEntry}>
        <Field label="Category"><select key={entryType} name="category" className={control}
          onChange={(event) => setIsOpening(entryType === 'addition' && event.target.value === 'Previous outstanding salary')}>
          {(entryType === 'addition' ? payroll.settings.categories : payroll.settings.deductionCategories).map((category) => <option key={category}>{category}</option>)}
        </select></Field>
        <Field label="Description"><input name="description" className={control} required maxLength={120} /></Field>
        <Field label="Amount (PKR)"><input name="amount" className={control} type="number" min=".01" step=".01" required /></Field>
        <Field label={isOpening ? "Original payroll date" : "Date"}><input key={String(isOpening)} name="date" className={control} type="date" defaultValue={isOpening ? "" : todayIso} required /></Field>
        <Field label="Notes (optional)"><input name="notes" className={control} maxLength={400} /></Field>
        {isOpening && <p className="text-xs text-slate-500 lg:col-span-2">Use this category for balances from before payroll was recorded here. Carry balances from existing periods using their salary rows.</p>}
        {entryType === 'addition' && <label className="flex items-center gap-2"><input type="checkbox" name="approved" defaultChecked /> Approved for payroll</label>}
        <div className="flex items-end gap-2"><button className={secondaryButton}>Save {entryType}</button><button type="button" className={secondaryButton} onClick={() => setEntryType(undefined)}>Cancel</button></div>
      </form>}
      {(row.additions.length > 0 || row.deductions.length > 0) && <div className="overflow-x-auto rounded-lg bg-white dark:bg-slate-900">
        <table className={table}><thead><tr><th>Category</th><th>Details</th><th>Date</th><th>Amount</th><th>Approval</th>{writable && <th>Actions</th>}</tr></thead><tbody>
          {[...row.additions, ...row.deductions].map((entry) => {
            const addition = 'approved' in entry;
            return <tr key={entry.id}>
              <td>{entry.category}</td><td>{entry.description}{entry.notes && <span className="block text-slate-500">{entry.notes}</span>}</td>
              <td>{entry.date}</td><td className="whitespace-nowrap">{addition ? '+' : '−'}{pkr(entry.amount)}</td>
              <td>{addition && <label className="flex items-center gap-2"><input type="checkbox" disabled={!writable} checked={Boolean(entry.approved)}
                aria-label={`Approve ${entry.description}`}
                onChange={(event) => { const approved = event.target.checked; void edit('Changed addition approval', (current) => ({ ...current, additions: current.additions.map((item) => item.id === entry.id ? { ...item, approved } : item) })); }} />
                {entry.approved ? 'Approved' : 'Pending'}</label>}</td>
              {writable && <td><button type="button" aria-label={`Remove ${entry.description}`} className={secondaryButton}
                onClick={() => edit(addition ? 'Removed salary addition' : 'Removed salary deduction', (current) =>
                  addition ? { ...current, additions: current.additions.filter((item) => item.id !== entry.id) }
                    : { ...current, deductions: current.deductions.filter((item) => item.id !== entry.id) })}><Trash2 size={14} /></button></td>}
            </tr>;
          })}
        </tbody></table>
      </div>}
      {row.carries.map((carry) => <div key={carry.from} className="flex flex-wrap items-center gap-3">
        <span>{pkr(carry.amount)} from {monthLabel(carry.from.slice(0, 7))}</span>
        {writable && <button type="button" className={secondaryButton} onClick={() => edit('Removed carried balance', (current) => ({
          ...current, carries: current.carries.filter((item) => item.from !== carry.from),
        }))}>Return to original period</button>}
      </div>)}
      {dates.length > 0 && <p className="text-slate-500">Payment dates · {Array.from(new Set(dates)).join(', ')}</p>}
    </div>
    {loans.length > 0 && <section className="grid gap-2"><h3 className="text-sm font-extrabold">Advance & loan deductions</h3>
      {loans.map((loan) => {
        const available = loan.amount - loanBalance(payroll, loan, period.month).reserved;
        const entry = row.repayments.find((item) => item.loanId === loan.id);
        const defaultAmount = Math.min(available, loan.monthly);
        return <div key={loan.id} className="flex flex-wrap items-center gap-3">
          <span>{loan.kind} issued {loan.date} · {pkr(available)} available</span>
          {writable && !period.recoveredPreviously ? <>
            <label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(entry)} disabled={!entry && defaultAmount <= 0}
              onChange={(event) => {
                const checked = event.target.checked;
                void edit('Updated repayment deduction', (current) => ({ ...current, repayments: [
                  ...current.repayments.filter((item) => item.loanId !== loan.id),
                  ...(checked ? [{ loanId: loan.id, amount: defaultAmount }] : []),
                ] }));
              }} /> Deduct this month</label>
            {entry && <InlineNumber label={`${row.name}: repayment amount`} min={.01} max={available / 100} value={entry.amount} moneyValue
              onCommit={(amount) => edit('Changed repayment amount', (current) => ({ ...current, repayments: current.repayments.map((item) => item.loanId === loan.id ? { ...item, amount } : item) }))} />}
          </> : entry && <strong>{pkr(entry.amount)}</strong>}
        </div>;
      })}
    </section>}
  </div>;
}
