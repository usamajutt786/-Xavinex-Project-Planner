'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useOperations } from '../../context/OperationsContext';
import { usePayroll } from '../../context/PayrollContext';
import { positive, recordPayment, type Payment } from '../../lib/payroll';
import { control, Field, PayrollDialog, pkr, primary } from './PayrollUI';

export interface PaymentTarget {
  salaryId?: string;
  agreementId?: string;
  installmentId?: string;
  employeeId: string;
  name: string;
  role: string;
  project?: string;
  period?: string;
  remaining: number;
  method: string;
}

export default function PaymentDialog({ target, close }: { target: PaymentTarget; close: () => void }) {
  const { todayIso, state, pushToast } = useOperations();
  const { payroll, change } = usePayroll();
  const id = useRef(crypto.randomUUID());
  const submitting = useRef(false);
  const [amount, setAmount] = useState(String(target.remaining / 100));
  const [saving, setSaving] = useState(false);
  const methods = Array.from(new Set([target.method, ...payroll.settings.methods])).filter(Boolean);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setSaving(true);
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? '').trim();
    try {
      const proof = form.get('proof');
      let attachment: Payment['proof'];
      if (proof instanceof File && proof.size) {
        if (proof.size > 750_000 || !['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(proof.type)) {
          throw new Error('Choose a PDF, PNG, JPEG or WebP proof under 750 KB.');
        }
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('Payment proof could not be read.'));
          reader.readAsDataURL(proof);
        });
        attachment = { name: proof.name, data };
      }
      const payment: Payment = {
        id: id.current, salaryId: target.salaryId, agreementId: target.agreementId, installmentId: target.installmentId,
        employeeId: target.employeeId, name: target.name, role: target.role, project: target.project, period: target.period,
        amount: positive(amount), date: value('date'), method: value('method'), reference: value('reference'),
        transaction: value('transaction'), notes: value('notes'), proof: attachment,
      };
      if (await change('Confirmed payment', `${target.name} · ${pkr(payment.amount)} · ${payment.date}`, (data) => recordPayment(data, payment, state, todayIso))) {
        pushToast({ type: 'success', title: 'Payment recorded in the ledger' });
        close();
      }
    } catch (error) {
      pushToast({ type: 'error', title: (error as Error).message });
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return <PayrollDialog title={`Record payment · ${target.name}`} close={close}>
    <p className="mb-4 text-sm text-slate-500">{pkr(target.remaining)} remaining. Record a transfer that has already been made.</p>
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      <Field label="Amount (PKR)"><input autoFocus className={control} type="number" min=".01" max={target.remaining / 100} step=".01" value={amount} onChange={(event) => setAmount(event.target.value)} required /></Field>
      <Field label="Payment date"><input className={control} name="date" type="date" max={todayIso} defaultValue={todayIso} required /></Field>
      <Field label="Payment method"><select className={control} name="method" defaultValue={target.method}>{methods.map((method) => <option key={method}>{method}</option>)}</select></Field>
      <Field label="Transfer reference"><input className={control} name="reference" maxLength={100} /></Field>
      <Field label="Transaction ID"><input className={control} name="transaction" maxLength={100} /></Field>
      <Field label="Payment proof (optional)"><input className={control + ' py-1'} name="proof" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" /></Field>
      <div className="sm:col-span-2"><Field label="Notes"><textarea className={control + ' py-2'} name="notes" rows={2} maxLength={500} /></Field></div>
      <div className="flex justify-end sm:col-span-2"><button className={primary + ' disabled:opacity-50'} disabled={saving}>{saving ? 'Recording…' : 'Confirm recorded payment'}</button></div>
    </form>
  </PayrollDialog>;
}
