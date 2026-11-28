'use client';

import { useRef, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { usePayroll } from '../../context/PayrollContext';
import { payrollId, positive, sum, type OutsourcedPayable } from '../../lib/payroll';
import { outsourcedPaymentRows } from '../../lib/payroll-insights';
import { panel, secondaryButton } from '../views/PlanningUI';
import { Badge, control, Empty, Field, monthLabel, PayrollDialog, pkr, primary, table } from './PayrollUI';
import RecordPaymentDialog from './RecordPaymentDialog';
import PayrollMonthPicker from './PayrollMonthPicker';

export default function ExternalPayments({ month, selectMonth }: { month: string; selectMonth: (month: string) => void }) {
  const { todayIso, saving } = useOperations();
  const { payroll, change, assignmentLink, clearAssignmentLink } = usePayroll();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<OutsourcedPayable>();
  const [paying, setPaying] = useState<OutsourcedPayable>();
  const rows = outsourcedPaymentRows(payroll);
  const entries = rows.filter((row) => row.month === month).reverse()
    .sort((a, b) => (b.date ?? b.payable?.createdDate ?? '').localeCompare(a.date ?? a.payable?.createdDate ?? ''));
  const paid = entries.filter((row) => row.date);
  const pending = entries.filter((row) => !row.date);

  function closeAdd() {
    setOpen(false);
    setEditing(undefined);
    clearAssignmentLink();
  }

  function payableActions(payable: OutsourcedPayable) {
    return <div className="flex flex-wrap gap-1.5">
      <button type="button" className={primary} disabled={saving} onClick={() => setPaying(payable)}>Record Payment</button>
      <button type="button" className={secondaryButton} disabled={saving} onClick={() => setEditing(payable)}>Edit</button>
      <button type="button" className={secondaryButton} disabled={saving} onClick={() => {
        if (window.confirm('Delete this unpaid outsourced payment record?')) {
          void change('Deleted unpaid outsourced record', payable.name, { type: 'removePayable', payableId: payable.id });
        }
      }}>Delete</button>
    </div>;
  }

  return <div className="space-y-4">
    <PayrollMonthPicker title="Outsourced Payments" month={month} selectMonth={selectMonth}
      populatedMonths={rows.map((row) => row.month)} marker="Has payment records">
      <button type="button" className={primary} onClick={() => setOpen(true)}><Plus size={15} /> Add Outsourced Payment</button>
    </PayrollMonthPicker>
    <section className={panel}>
      <header className="flex flex-wrap justify-between gap-3 border-b border-slate-200 p-4 sm:p-5 dark:border-slate-800">
        <div>
          <h3 className="font-display text-lg font-extrabold">{monthLabel(month)}</h3>
          <p className="mt-1 text-xs text-slate-500">Paid records use the payment date. Open records use the date added.</p>
        </div>
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <div><dt className="text-xs text-slate-500">Paid this month</dt><dd className="font-extrabold tabular-nums">{pkr(sum(paid, (row) => row.amount))}</dd></div>
          <div><dt className="text-xs text-slate-500">Resources paid</dt><dd className="font-extrabold">{new Set(paid.map((row) => row.employeeId)).size}</dd></div>
          <div><dt className="text-xs text-slate-500">Open records added this month</dt><dd className="font-extrabold tabular-nums">{pkr(sum(pending, (row) => row.amount))}</dd></div>
        </dl>
      </header>
    {entries.length ? <>
      <ul className="space-y-2 p-3 lg:hidden">{entries.map((item) => <li key={item.id} className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
        <div className="flex items-start justify-between gap-2">
          <div><p className="text-sm font-bold">{item.name}</p><p className="text-xs text-slate-500">{item.project || '?'}</p></div>
          <Badge status={item.date ? 'Paid' : 'Unpaid'} />
        </div>
        <p className="text-sm font-bold">{pkr(item.amount)}</p>
        {item.notes && <p className="text-xs text-slate-500">{item.notes}</p>}
        {item.date && <p className="text-xs text-slate-500">{item.method} ? {item.date}</p>}
        {!item.date && item.payable && payableActions(item.payable)}
      </li>)}</ul>
      <div className="hidden overflow-x-auto lg:block"><table className={table}>
      <thead><tr>{['Team Member Name', 'Project Name', 'Payment Amount', 'Payment Status', 'Payment Method', 'Payment Date', 'Actions'].map((label) =>
        <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{entries.map((item) => {
        const payable = item.payable;
        return <tr key={item.id}>
          <td><strong>{item.name}</strong>{item.notes && <span className="mt-1 block text-slate-500">{item.notes}</span>}</td>
          <td>{item.project || '—'}</td>
          <td className="whitespace-nowrap font-bold">{pkr(item.amount)}</td>
          <td><Badge status={item.date ? 'Paid' : 'Unpaid'} /></td>
          <td>{item.method || '—'}</td><td className="whitespace-nowrap">{item.date || '—'}</td>
          <td>{!item.date && payable && payableActions(payable)}</td>
        </tr>;
      })}</tbody>
    </table></div></> : <Empty>No outsourced payment records for {monthLabel(month)}.</Empty>}
    </section>
    {(open || assignmentLink || editing) && <AddOutsourcedPayment existing={editing} close={closeAdd} onSaved={() => { if (!editing) selectMonth(todayIso.slice(0, 7)); closeAdd(); }} />}
    {paying && <RecordPaymentDialog name={paying.name} project={paying.project} amount={paying.amount} close={() => setPaying(undefined)}
      record={async (method, date, id) => {
        const saved = await change('Recorded outsourced payment', paying.name + ' · ' + paying.project, { type: 'payPayable', payableId: paying.id, method, date, id });
        if (saved) selectMonth(date.slice(0, 7));
        return saved;
      }} />}
  </div>;
}

function AddOutsourcedPayment({ close, onSaved, existing }: { close: () => void; onSaved: () => void; existing?: OutsourcedPayable }) {
  const { state, pushToast } = useOperations();
  const { assignmentLink, change } = usePayroll();
  const team = state.employees.filter((employee) => employee.employmentType === 'outsourced');
  const projects = [...state.projects].sort((a, b) => a.name.localeCompare(b.name));
  const [id] = useState(payrollId);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? '').trim();
    try {
      const payment = { id: existing?.id ?? id, employeeId: value('employee'), projectId: value('project'), amount: positive(value('amount')), notes: value('notes') };
      const name = team.find((employee) => employee.id === payment.employeeId)?.name ?? 'Outsourced team member';
      if (await change(existing ? 'Updated outsourced payment' : 'Added unpaid outsourced payment', name, { type: existing ? 'editPayable' : 'createPayable', payment })) onSaved();
    } catch (error) {
      pushToast({ type: 'error', title: (error as Error).message });
    } finally {
      setSaving(false);
      busy.current = false;
    }
  }
  return <PayrollDialog title={existing ? 'Edit Outsourced Payment' : 'Add Outsourced Payment'} close={close}>
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      <Field label="Outsourced Team Member"><select autoFocus className={control} name="employee" defaultValue={existing?.employeeId ?? assignmentLink?.employeeId ?? ''} required>
        <option value="" disabled>Select a team member</option>
        {team.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
      </select></Field>
      <Field label="Related Project"><select className={control} name="project" defaultValue={existing?.projectId ?? assignmentLink?.projectId ?? ''} required>
        <option value="" disabled>Select a project</option>
        {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
      </select></Field>
      <Field label="Payment Amount (PKR)"><input className={control} type="number" name="amount" defaultValue={existing ? existing.amount / 100 : undefined} min=".01" max="9999999999.99" step=".01" required /></Field>
      <Field label="Notes (Optional)"><input className={control} name="notes" defaultValue={existing?.notes} maxLength={300} /></Field>
      <div className="flex justify-end sm:col-span-2"><button className={primary + ' disabled:opacity-50'} disabled={saving || !team.length || !projects.length}>Save Payment Record</button></div>
    </form>
    {(!team.length || !projects.length) && <p className="mt-3 text-xs text-slate-500">Add an outsourced team member and a project to create a payment record.</p>}
  </PayrollDialog>;
}
