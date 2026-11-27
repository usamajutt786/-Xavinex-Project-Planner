'use client';

import { useState, type FormEvent } from 'react';
import { useOperations } from '../../context/OperationsContext';
import { usePayroll } from '../../context/PayrollContext';
import { positive } from '../../lib/payroll';
import { secondaryButton } from '../views/PlanningUI';
import { control, Field, PayrollDialog, primary } from './PayrollUI';

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function SettingsDialog({ close }: { close: () => void }) {
  const { payroll, change } = usePayroll();
  const { pushToast } = useOperations();
  const settings = payroll.settings;
  const [mode, setMode] = useState(settings.hoursMode);
  const [saving, setSaving] = useState(false);
  const [days, setDays] = useState(settings.workingDays);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? '');
    const list = (key: string) => Array.from(new Set(value(key).split('\n').map((item) => item.trim()).filter(Boolean)));
    try {
      const next = {
        ...settings, workingDays: days, hoursMode: mode, dailyHours: positive(value('dailyHours')) / 100,
        overtimeMultiplier: positive(value('multiplier')) / 100, manualHours: positive(value('manualHours')) / 100,
        payDay: Number(value('payDay')), rounding: value('rounding') === 'rupee' ? 'rupee' as const : 'paisa' as const,
        methods: list('methods'), categories: list('categories'), deductionCategories: list('deductions'),
      };
      if (!days.length || !next.methods.length || !next.categories.length || !next.deductionCategories.length
        || next.dailyHours > 24 || next.overtimeMultiplier > 10 || next.manualHours > 1000
        || !Number.isInteger(next.payDay) || next.payDay < 1 || next.payDay > 31) throw new Error('Check the payroll defaults and supply at least one option in each list.');
      if (await change('Updated payroll settings', 'Company payroll', (data) => ({ ...data, settings: next }))) close();
    } catch (error) {
      pushToast({ type: 'error', title: (error as Error).message });
    } finally {
      setSaving(false);
    }
  }

  return <PayrollDialog title="Payroll settings" close={close}>
    <p className="mb-4 text-sm text-slate-500">Defaults apply to new payroll periods. Amounts are recorded in Pakistani rupees (PKR).</p>
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={save}>
      <Field label="Hours calculation"><select className={control} value={mode} onChange={(event) => setMode(event.target.value as typeof mode)}>
        <option value="calendar">Working days × daily hours</option><option value="manual">Fixed monthly hours</option>
      </select></Field>
      <Field label="Default hours per day"><input className={control} name="dailyHours" type="number" min=".01" max="24" step=".01" defaultValue={settings.dailyHours} required /></Field>
      <Field label="Default manual monthly hours"><input className={control} name="manualHours" type="number" min=".01" max="1000" step=".01" defaultValue={settings.manualHours} required /></Field>
      <Field label="Default overtime multiplier"><input className={control} name="multiplier" type="number" min=".01" max="10" step=".01" defaultValue={settings.overtimeMultiplier} required /></Field>
      <Field label="Salary payment day of month"><input className={control} name="payDay" type="number" min="1" max="31" defaultValue={settings.payDay} required /></Field>
      <Field label="Net salary rounding"><select className={control} name="rounding" defaultValue={settings.rounding}><option value="paisa">Nearest paisa</option><option value="rupee">Nearest rupee</option></select></Field>
      <fieldset className="flex flex-wrap gap-2 sm:col-span-2"><legend className="mb-1 text-xs font-semibold">Working days</legend>
        {weekdays.map((label, day) => <button className={days.includes(day) ? primary : secondaryButton} key={day} aria-pressed={days.includes(day)} type="button"
          onClick={() => setDays((current) => current.includes(day) ? current.filter((item) => item !== day) : [...current, day])}>{label}</button>)}
      </fieldset>
      <Field label="Addition categories, one per line"><textarea className={control + ' py-2'} name="categories" rows={6} defaultValue={settings.categories.join('\n')} required /></Field>
      <Field label="Deduction categories, one per line"><textarea className={control + ' py-2'} name="deductions" rows={6} defaultValue={settings.deductionCategories.join('\n')} required /></Field>
      <Field label="Payment methods, one per line"><textarea className={control + ' py-2'} name="methods" rows={4} defaultValue={settings.methods.join('\n')} required /></Field>
      <div className="flex items-end justify-end"><button className={primary} disabled={saving}>Save settings</button></div>
    </form>
  </PayrollDialog>;
}
