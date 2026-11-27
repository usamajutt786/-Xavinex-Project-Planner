'use client';

import { useId, type ReactNode } from 'react';
import { CalendarDays } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { panel } from '../views/PlanningUI';
import { control, Field } from './PayrollUI';

const months = Array.from({ length: 12 }, (_, index) => ({
  number: String(index + 1).padStart(2, '0'),
  title: new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2020, index, 1))),
}));

export default function PayrollMonthPicker({ title, month, selectMonth, populatedMonths, marker, children }: {
  title: string; month: string; selectMonth: (month: string) => void;
  populatedMonths: Iterable<string>; marker: string; children?: ReactNode;
}) {
  const { todayIso } = useOperations();
  const description = useId();
  const year = month.slice(0, 4);
  const populated = new Set(populatedMonths);
  const years = new Set([
    ...Array.from({ length: 21 }, (_, index) => String(Number(todayIso.slice(0, 4)) - 10 + index)),
    ...[...populated].map((key) => key.slice(0, 4)), year,
  ]);
  return <section className={panel + ' p-4 sm:p-5'}>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-display text-xl font-extrabold">{title}</h2>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Payroll Year"><select className={control} value={year} onChange={(event) => selectMonth(event.target.value + month.slice(4))}>
          {[...years].sort((a, b) => b.localeCompare(a)).map((value) => <option key={value}>{value}</option>)}
        </select></Field>
        {children}
      </div>
    </div>
    <span id={description} className="sr-only">{marker}</span>
    <div className="grid grid-cols-2 gap-2 min-[440px]:grid-cols-3 lg:grid-cols-6">
      {months.map(({ number, title }) => {
        const key = year + '-' + number;
        const active = month === key;
        return <button key={number} type="button" aria-pressed={active} aria-describedby={populated.has(key) ? description : undefined}
          onClick={() => selectMonth(key)}
          className={'flex min-h-12 min-w-0 items-center gap-2 rounded-xl border px-2.5 text-left text-xs font-bold sm:px-3 ' +
            (active ? 'border-brand-blue bg-blue-50 text-brand-link ring-1 ring-brand-blue dark:bg-blue-950 dark:text-brand-light-blue'
              : 'border-slate-200 bg-white hover:border-brand-blue dark:border-slate-800 dark:bg-slate-900')}>
          <CalendarDays size={14} className="shrink-0 text-brand-dark-blue" /><span>{title}</span>
          {populated.has(key) && <span aria-hidden="true" className="ml-auto size-1.5 shrink-0 rounded-full bg-brand-orange" title={marker} />}
        </button>;
      })}
    </div>
  </section>;
}
