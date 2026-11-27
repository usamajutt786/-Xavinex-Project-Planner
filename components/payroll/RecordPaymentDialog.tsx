'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useOperations } from '../../context/OperationsContext';
import { payrollId, simplePaymentMethods } from '../../lib/payroll';
import { control, Field, monthLabel, PayrollDialog, pkr, primary } from './PayrollUI';

export default function RecordPaymentDialog({ name, month, project, amount, record, close }: {
  name: string; month?: string; project?: string; amount: number; close: () => void;
  record: (method: (typeof simplePaymentMethods)[number], date: string, id: string) => Promise<boolean>;
}) {
  const { todayIso } = useOperations();
  const [id] = useState(payrollId);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    const fields = new FormData(event.currentTarget);
    const method = fields.get('method') === 'Cash' ? 'Cash' : 'Bank Transfer';
    try {
      if (await record(method, String(fields.get('date')), id)) close();
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }
  return <PayrollDialog title="Record Payment" close={close}>
    <form className="space-y-4" onSubmit={submit}>
      <dl className="grid grid-cols-2 gap-3 rounded-xl bg-blue-50 p-4 text-sm dark:bg-blue-950">
        <div><dt className="text-xs text-slate-500">{month ? 'Employee Name' : 'Team Member'}</dt><dd className="font-bold">{name}</dd></div>
        {month && <div><dt className="text-xs text-slate-500">Payroll Month</dt><dd className="font-bold">{monthLabel(month)}</dd></div>}
        {project && <div><dt className="text-xs text-slate-500">Project</dt><dd className="font-bold">{project}</dd></div>}
        <div><dt className="text-xs text-slate-500">{month ? 'Final Payable Salary' : 'Payment Amount'}</dt><dd className="font-extrabold">{pkr(amount)}</dd></div>
      </dl>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Payment Method"><select className={control} name="method" autoFocus>
          {simplePaymentMethods.map((method) => <option key={method}>{method}</option>)}
        </select></Field>
        <Field label="Payment Date"><input className={control} name="date" type="date" defaultValue={todayIso} max={todayIso} required /></Field>
      </div>
      <p className="text-xs text-slate-500">Record a payment that has already been made.</p>
      <div className="flex justify-end"><button className={primary + ' disabled:opacity-50'} disabled={saving}>Confirm Payment</button></div>
    </form>
  </PayrollDialog>;
}
