'use client';

import type { Compensation, PayrollSettings } from '../../lib/payroll';
import type { EmploymentType } from '../../lib/types';
import { control, Field } from './PayrollUI';

export function CompensationFields({ value, update, employment, settings }: {
  value: Compensation; update: (patch: Partial<Compensation>) => void;
  employment: EmploymentType; settings: PayrollSettings;
}) {
  const monthly = employment === 'in_house' || value.mode === 'monthly';
  return <fieldset className="grid gap-3 rounded-xl border border-blue-200 bg-blue-50/50 p-3 sm:grid-cols-2 xl:grid-cols-4 dark:border-blue-900 dark:bg-blue-950/30">
    <legend className="px-2 font-semibold">Payroll compensation · PKR · fictional data only</legend>
    {employment === 'outsourced' && <>
      <Field label="Default compensation type"><select className={control} value={value.mode} onChange={(event) => update({ mode: event.target.value as Compensation['mode'] })}>
        <option value="project">Project-based</option><option value="monthly">Monthly compensation</option>
      </select></Field>
      <Field label="Agreed project amount (PKR)"><input className={control} type="number" min="0" max="1000000000" step=".01" value={value.projectAmount / 100} onChange={(event) => update({ projectAmount: Math.round(Number(event.target.value) * 100) })} /></Field>
      <Field label="Default payment terms"><input className={control} value={value.paymentTerms ?? ''} onChange={(event) => update({ paymentTerms: event.target.value })} /></Field>
    </>}
    {monthly && <>
      <Field label="Basic monthly salary (PKR)"><input className={control} type="number" min="0" max="1000000000" step=".01" value={value.monthlySalary / 100} onChange={(event) => update({ monthlySalary: Math.round(Number(event.target.value) * 100) })} /></Field>
      <Field label="Payroll hours per day"><input className={control} type="number" min=".01" max="24" step=".01" placeholder={String(settings.dailyHours)} value={value.dailyHours ?? ''} onChange={(event) => update({ dailyHours: event.target.value ? Number(event.target.value) : undefined })} /></Field>
      <Field label="Overtime multiplier"><input className={control} type="number" min=".01" max="10" step=".01" placeholder={String(settings.overtimeMultiplier)} value={value.multiplier ?? ''} onChange={(event) => update({ multiplier: event.target.value ? Number(event.target.value) : undefined })} /></Field>
      <Field label="Salary start date"><input className={control} type="date" value={value.startDate ?? ''} onChange={(event) => update({ startDate: event.target.value || undefined })} /></Field>
      <label className="flex items-center gap-2"><input type="checkbox" checked={value.overtime} onChange={(event) => update({ overtime: event.target.checked })} /> Eligible for overtime</label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={value.useTeamWorkingDays ?? false} onChange={(event) => update({ useTeamWorkingDays: event.target.checked })} /> Use member’s working days</label>
    </>}
    <Field label="Preferred payment method"><select className={control} value={value.paymentMethod} onChange={(event) => update({ paymentMethod: event.target.value })}>
      <option value="">Company default</option>
      {Array.from(new Set([...settings.methods, value.paymentMethod])).filter(Boolean).map((method) => <option key={method}>{method}</option>)}
    </select></Field>
    <Field label="Fictional bank details (optional)"><input className={control} autoComplete="off" maxLength={160} value={value.bankAccount ?? ''} onChange={(event) => update({ bankAccount: event.target.value })} /></Field>
  </fieldset>;
}
