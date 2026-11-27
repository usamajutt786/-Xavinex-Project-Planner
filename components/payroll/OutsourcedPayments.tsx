'use client';

import { useState, type FormEvent } from 'react';
import { BriefcaseBusiness, Plus, Wallet } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { usePayroll } from '../../context/PayrollContext';
import { employeeRole } from '../../lib/employee-roles';
import { arrangements, installmentBalance, isoDate, positive, sum, type Agreement, type Installment } from '../../lib/payroll';
import type { ReportRows } from '../../lib/payroll-exports';
import { panel, secondaryButton } from '../views/PlanningUI';
import { Badge, control, Empty, Field, PayrollDialog, pkr, primary, table } from './PayrollUI';
import ExportButtons from './ExportButtons';
import type { PaymentTarget } from './PaymentDialog';

type Link = { projectId: string; employeeId: string };
type ScheduleItem = Omit<Installment, 'amount'> & { amount: string };

function agreementKey(link: Link) { return link.projectId + '/' + link.employeeId; }
function newInstallment(expectedDate: string): ScheduleItem {
  return { id: crypto.randomUUID(), name: '', trigger: 'date', expectedDate, amount: '' };
}

function AgreementForm({ link, close }: { link?: Link; close: () => void }) {
  const { state } = useOperations();
  const { payroll } = usePayroll();
  const resources = new Map(state.employees.filter((employee) => employee.employmentType === 'outsourced').map((employee) => [employee.id, employee]));
  const projects = new Map(state.projects.map((project) => [project.id, project]));
  const choices = new Map<string, { link: Link; project: string; name: string; role: string }>();
  for (const assignment of state.assignments) {
    const employee = resources.get(assignment.employeeId);
    const project = projects.get(assignment.projectId);
    if (employee && project) choices.set(agreementKey(assignment), { link: assignment, project: project.name, name: employee.name, role: employeeRole(employee) });
  }
  for (const item of payroll.agreements) choices.set(agreementKey(item), { link: item, project: item.projectName, name: item.name, role: item.role });
  const [selection, setSelection] = useState(link ? agreementKey(link) : '');
  const selected = choices.get(selection);
  const existing = payroll.agreements.find((item) => agreementKey(item) === selection);
  return <PayrollDialog title={existing ? 'Project agreement' : 'Record an outsourced agreement'} close={close}>
    <Field label="Project assignment"><select autoFocus className={control} value={selection} onChange={(event) => setSelection(event.target.value)}>
      <option value="">Choose an outsourced assignment</option>
      {Array.from(choices, ([key, item]) => <option key={key} value={key}>{item.project} · {item.name}</option>)}
    </select></Field>
    {choices.size === 0 && <p className="mt-3 text-sm text-slate-500">Assign an outsourced team member to a project to record an agreement.</p>}
    {selected && <AgreementEditor key={selection} link={{ employeeId: selected.link.employeeId, projectId: selected.link.projectId }}
      projectName={selected.project} name={selected.name} role={selected.role} existing={existing} close={close} />}
  </PayrollDialog>;
}

function AgreementEditor({ link, projectName, name, role, existing, close }: {
  link: Link; projectName: string; name: string; role: string; existing?: Agreement; close: () => void;
}) {
  const { todayIso, pushToast } = useOperations();
  const { payroll, change } = usePayroll();
  const config = payroll.compensation[link.employeeId];
  const [arrangement, setArrangement] = useState<Agreement['arrangement']>(existing?.arrangement ?? arrangements[0]);
  const [amount, setAmount] = useState(String((existing?.amount ?? config?.projectAmount ?? 0) / 100));
  const [expected, setExpected] = useState(existing?.installments.at(-1)?.expectedDate ?? todayIso);
  const [advance, setAdvance] = useState(String((existing?.arrangement === arrangements[1] ? existing.installments[0].amount : 0) / 100));
  const [advanceDate, setAdvanceDate] = useState(existing?.installments[0].expectedDate ?? todayIso);
  const [items, setItems] = useState<ScheduleItem[]>(() => existing?.installments.map((item) => ({ ...item, amount: String(item.amount / 100) })) ?? [newInstallment(todayIso)]);
  const [saving, setSaving] = useState(false);
  const scheduleLocked = Boolean(existing && (existing.installments.some((item) => item.reachedDate)
    || payroll.payments.some((payment) => payment.agreementId === existing.id)));
  const manual = arrangement === 'Milestones' || arrangement === 'Custom installments';

  function setItem(id: string, patch: Partial<ScheduleItem>) {
    setItems((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? '').trim();
    try {
      const total = positive(amount);
      const completion: Installment = { id: crypto.randomUUID(), name: 'Project completion', trigger: 'completion', expectedDate: expected, amount: total };
      let installments = [completion];
      if (scheduleLocked && existing) installments = existing.installments;
      else if (manual) installments = items.map((item) => ({
        ...item, amount: positive(item.amount), name: item.name.trim(), trigger: arrangement === 'Milestones' ? 'milestone' : 'date',
      }));
      else if (arrangement === 'Advance and completion') {
        const paidUpfront = positive(advance);
        installments = [{
          id: crypto.randomUUID(), name: 'Advance', trigger: 'date', expectedDate: advanceDate, amount: paidUpfront,
        }, { ...completion, amount: total - paidUpfront }];
      }
      if (installments.some((item) => !item.name || !isoDate(item.expectedDate) || item.amount <= 0) || sum(installments, (item) => item.amount) !== total) {
        throw new Error('Enter valid installment names, dates and amounts. The installment total must match the agreement.');
      }
      const agreement: Agreement = {
        ...link, projectName, name, role, id: existing?.id ?? crypto.randomUUID(), arrangement,
        amount: total, terms: value('terms'), notes: value('notes'), method: value('method'), installments,
      };
      const saved = await change(existing ? 'Updated outsourced agreement' : 'Created outsourced agreement', `${name} · ${projectName}`, (data) => {
        const current = data.agreements.find((item) => agreementKey(item) === agreementKey(link));
        if (current && (!existing || JSON.stringify(current) !== JSON.stringify(existing))) throw new Error('This agreement changed. Reopen it to review the latest version.');
        if (!scheduleLocked && current && data.payments.some((payment) => payment.agreementId === current.id)) throw new Error('This agreement has payments. Reopen it to review the latest version.');
        return { ...data, agreements: existing ? data.agreements.map((item) => item.id === existing.id ? agreement : item) : [...data.agreements, agreement] };
      });
      if (saved) close();
    } catch (error) {
      pushToast({ type: 'error', title: (error as Error).message });
    } finally {
      setSaving(false);
    }
  }

  return <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
    <Field label="Agreed compensation (PKR)"><input className={control} type="number" step=".01" min=".01" required readOnly={scheduleLocked}
      value={amount} onChange={(event) => setAmount(event.target.value)} /></Field>
    <Field label="Arrangement"><select className={control} value={arrangement} disabled={scheduleLocked} onChange={(event) => setArrangement(event.target.value as Agreement['arrangement'])}>
      {arrangements.map((item) => <option key={item}>{item}</option>)}
    </select></Field>
    <Field label="Payment terms"><input className={control} name="terms" defaultValue={existing?.terms ?? config?.paymentTerms} maxLength={300} /></Field>
    <Field label="Preferred payment method"><select className={control} name="method" defaultValue={existing?.method || config?.paymentMethod || payroll.settings.methods[0]}>
      {Array.from(new Set([...payroll.settings.methods, existing?.method ?? config?.paymentMethod ?? ''])).filter(Boolean).map((item) => <option key={item}>{item}</option>)}
    </select></Field>
    {!scheduleLocked && !manual && <>
      <Field label="Expected completion payment date"><input className={control} type="date" required value={expected} onChange={(event) => setExpected(event.target.value)} /></Field>
      {arrangement === 'Advance and completion' && <>
        <Field label="Advance amount (PKR)"><input className={control} type="number" step=".01" min=".01" required value={advance} onChange={(event) => setAdvance(event.target.value)} /></Field>
        <Field label="Advance due date"><input className={control} type="date" required value={advanceDate} onChange={(event) => setAdvanceDate(event.target.value)} /></Field>
        <div className="self-end pb-2.5 text-xs font-bold">Remaining after advance · {pkr(Math.max(0, Math.round((Number(amount) - Number(advance)) * 100)))}</div>
      </>}
    </>}
    {!scheduleLocked && manual && <div className="space-y-2 rounded-lg border border-slate-200 p-3 sm:col-span-2 dark:border-slate-800">
      {items.map((item) => <div key={item.id} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
        <Field label={arrangement === 'Milestones' ? 'Milestone' : 'Installment'}><input className={control} value={item.name} required maxLength={100} onChange={(event) => setItem(item.id, { name: event.target.value })} /></Field>
        <Field label="Amount (PKR)"><input className={control} type="number" min=".01" step=".01" required value={item.amount} onChange={(event) => setItem(item.id, { amount: event.target.value })} /></Field>
        <Field label="Expected date"><input className={control} type="date" required value={item.expectedDate} onChange={(event) => setItem(item.id, { expectedDate: event.target.value })} /></Field>
        <button className={secondaryButton} type="button" disabled={items.length < 2} onClick={() => setItems((current) => current.filter((entry) => entry.id !== item.id))}>Remove</button>
      </div>)}
      <button type="button" className={secondaryButton} onClick={() => setItems((current) => [...current, newInstallment(todayIso)])}><Plus size={13} /> Add installment</button>
    </div>}
    {scheduleLocked && <p className="text-xs text-slate-500 sm:col-span-2">The schedule is locked because a milestone or payment has been recorded. Terms, payment method and notes can still be updated.</p>}
    <div className="sm:col-span-2"><Field label="Notes"><textarea className={control + ' py-2'} rows={2} name="notes" defaultValue={existing?.notes} maxLength={500} /></Field></div>
    <div className="flex justify-end sm:col-span-2"><button className={primary} disabled={saving}>Save agreement</button></div>
  </form>;
}

export default function OutsourcedPayments({ month, onPayment }: { month: string; onPayment: (target: PaymentTarget) => void }) {
  const { state, todayIso } = useOperations();
  const { payroll, change, assignmentLink, clearAssignmentLink } = usePayroll();
  const [form, setForm] = useState<Link | true | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'month' | 'due' | 'pending'>('all');
  const open = assignmentLink ?? form;
  const entries = payroll.agreements.map((agreement) => {
    const installments = agreement.installments.map((item) => ({ item, ...installmentBalance(payroll, agreement, item, state) }));
    const paid = sum(installments, (item) => item.transferred);
    const remaining = agreement.amount - paid;
    const due = installments.some((item) => item.outstanding > 0 && item.dueDate && item.dueDate <= todayIso);
    const status = !remaining ? 'Paid' : due ? 'Due' : paid ? 'Partially Paid' : 'Scheduled';
    const expected = installments.filter((item) => item.outstanding).map(({ item }) => item.expectedDate).sort()[0];
    const project = state.projects.find((item) => item.id === agreement.projectId);
    return { agreement, installments, paid, remaining, due, status, expected, projectStatus: (project?.overallStatus === 'active' ? project.currentStage : project?.overallStatus) ?? 'Unavailable' };
  }).filter(({ agreement, installments, due, remaining }) => (agreement.name + ' ' + agreement.projectName).toLowerCase().includes(query.trim().toLowerCase())
    && (filter === 'all' || (filter === 'due' && due) || (filter === 'pending' && remaining > 0) || (filter === 'month' &&
      (installments.some((item) => (item.dueDate || item.item.expectedDate).slice(0, 7) === month)
        || payroll.payments.some((item) => item.agreementId === agreement.id && item.date.slice(0, 7) === month)))));

  const report: ReportRows = [['Resource', 'Project', 'Project stage', 'Agreed (PKR)', 'Paid (PKR)', 'Outstanding (PKR)', 'Expected date', 'Status', 'Arrangement', 'Terms', 'Notes'],
    ...entries.map(({ agreement: a, paid, remaining, status, expected, projectStatus }) => [a.name, a.projectName, projectStatus,
      a.amount / 100, paid / 100, remaining / 100, expected ?? '', status, a.arrangement, a.terms, a.notes])];

  return <section className={panel}>
    <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-800 sm:p-5">
      <div><h2 className="font-display text-xl font-extrabold">Outsourced payments</h2>
        <p className="mt-1 text-xs text-slate-500">Project agreements, milestones and confirmed payments.</p></div>
      <button type="button" className={primary} onClick={() => setForm(true)}><Plus size={15} /> New agreement</button>
    </header>
    <div className="flex flex-wrap items-end justify-between gap-3 p-4 sm:px-5">
      <div className="flex flex-wrap gap-2">
        <Field label="Search projects or resources"><input className={control} type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></Field>
        <Field label="Show"><select className={control} value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)}>
          <option value="all">All agreements</option><option value="month">Selected month</option><option value="due">Due now</option><option value="pending">Outstanding only</option>
        </select></Field>
      </div>
      <ExportButtons name={`xavinex-outsourced-${filter === 'month' ? month : filter}`} rows={report} />
    </div>
    {entries.length === 0 ? <Empty>No agreements match these filters.</Empty> : <div className="overflow-x-auto">
      <table className={table}><thead><tr><th>Resource / project</th><th>Project stage</th><th>Agreed</th><th>Transferred</th><th>Remaining</th><th>Next expected</th><th>Status</th></tr></thead>
        <tbody>{entries.map(({ agreement, installments, paid, remaining, due, status, expected, projectStatus }) => <tr key={agreement.id} className="align-top">
          <td className="min-w-64"><details className="w-full">
            <summary className="cursor-pointer font-extrabold"><BriefcaseBusiness size={14} className="mx-1 inline text-brand-dark-blue" />{agreement.name}
              <span className="ml-5 block font-normal text-slate-500">{agreement.projectName}</span></summary>
            <p className="mb-2 mt-3 text-slate-500">{agreement.arrangement}{agreement.terms && ' · ' + agreement.terms}</p>
            {agreement.notes && <p className="mb-2 text-slate-500">{agreement.notes}</p>}
            {installments.map(({ item, transferred, outstanding, dueDate }) => <div key={item.id} className="my-2 min-w-52 rounded-lg bg-slate-50 p-2.5 dark:bg-slate-950">
              <div className="flex flex-wrap justify-between gap-2"><strong>{item.name}</strong><Badge status={!outstanding ? 'Paid' : dueDate && dueDate <= todayIso ? 'Due' : transferred ? 'Partially Paid' : 'Scheduled'} /></div>
              <p className="my-1 text-slate-500">{pkr(item.amount)} agreed · {pkr(outstanding)} remaining</p>
              <p className="text-slate-500">{dueDate ? 'Due ' + dueDate : 'Expected ' + item.expectedDate}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {item.trigger === 'milestone' && !item.reachedDate && <button type="button" className={secondaryButton} onClick={() =>
                  void change('Marked outsourced milestone reached', `${agreement.projectName} · ${item.name}`, (data) => ({ ...data, agreements: data.agreements.map((record) =>
                    record.id !== agreement.id ? record : { ...record, installments: record.installments.map((part) =>
                      part.id === item.id ? { ...part, reachedDate: part.reachedDate ?? todayIso } : part) }) }))}>Mark reached</button>}
                {outstanding > 0 && <button type="button" className={primary} onClick={() => onPayment({
                  agreementId: agreement.id, installmentId: item.id, employeeId: agreement.employeeId, name: agreement.name,
                  role: agreement.role, project: agreement.projectName, period: dueDate?.slice(0, 7), remaining: outstanding, method: agreement.method,
                })}><Wallet size={14} /> Record payment</button>}
              </div>
            </div>)}
            <button type="button" className={secondaryButton} onClick={() => setForm(agreement)}>Edit agreement</button>
          </details></td>
          <td className="capitalize">{projectStatus}</td><td className="whitespace-nowrap">{pkr(agreement.amount)}</td><td className="whitespace-nowrap">{pkr(paid)}</td>
          <td className="whitespace-nowrap font-bold">{pkr(remaining)}</td><td className="whitespace-nowrap">{expected ?? '—'}</td>
          <td><Badge status={status} />{due && paid > 0 && <span className="mt-1 block whitespace-nowrap text-slate-500">Partially paid</span>}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    {open && <AgreementForm link={open === true ? undefined : open} close={() => { setForm(null); clearAssignmentLink(); }} />}
  </section>;
}
