'use client';

import { useState } from 'react';
import { CalendarDays, ChartNoAxesCombined, ShieldAlert, Wallet } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { usePayroll } from '../../context/PayrollContext';
import { isoMonth } from '../../lib/payroll';
import MonthlySalaries from '../payroll/MonthlySalaries';
import ExternalPayments from '../payroll/ExternalPayments';
import PayrollOverview from '../payroll/PayrollOverview';

const views = [
  { id: 'dashboard', label: 'Payroll Dashboard', icon: ChartNoAxesCombined },
  { id: 'salaries', label: 'Monthly Salaries', icon: CalendarDays },
  { id: 'outsourced', label: 'Outsourced Payments', icon: Wallet },
] as const;

export default function PayrollView() {
  const { todayIso } = useOperations();
  const { ready, storageError, assignmentLink, clearAssignmentLink } = usePayroll();
  const [month, setMonth] = useState(todayIso.slice(0, 7));
  const [view, setView] = useState<typeof views[number]['id']>(assignmentLink ? 'outsourced' : 'dashboard');
  const active = assignmentLink ? 'outsourced' : view;
  const selectMonth = (value: string) => { if (isoMonth(value)) setMonth(value); };
  return <div className="mx-auto max-w-[1440px] space-y-4">
    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-slate-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-slate-200" role="note">
      <ShieldAlert size={16} className="shrink-0 text-brand-dark-orange dark:text-brand-light-orange" />
      <p><strong>Local storage.</strong> Payroll records are stored in this browser.</p>
    </div>
    {storageError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{storageError}</p>}
    {ready && <>
      <nav aria-label="Payroll views" className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900">
        {views.map(({ id, label, icon: Icon }) => <button key={id} type="button" aria-current={active === id ? 'page' : undefined}
          className={'flex min-h-9 items-center gap-2 rounded-lg px-3 text-left text-xs font-bold ' + (active === id ? 'bg-brand-ink text-white' : 'text-slate-600 hover:bg-blue-50 dark:text-slate-200 dark:hover:bg-blue-950')}
          onClick={() => { clearAssignmentLink(); setView(id); }}><Icon size={15} /> {label}</button>)}
      </nav>
      {active === 'dashboard' && <PayrollOverview month={month} selectMonth={selectMonth} viewOutsourced={() => setView('outsourced')} />}
      {active === 'salaries' && <MonthlySalaries key={month} month={month} selectMonth={selectMonth} />}
      {active === 'outsourced' && <ExternalPayments month={month} selectMonth={selectMonth} />}
    </>}
  </div>;
}
