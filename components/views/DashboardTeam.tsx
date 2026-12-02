'use client';

import { useMemo, useState } from 'react';
import { ChevronRight, UsersRound } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { buildCapacityOutlook, type CapacityHours, type CapacityPerson } from '../../lib/capacity-outlook';
import { CATEGORY_META, formatShortDate } from '../../lib/theme-helpers';
import { StatusBadge } from './OperationsOverview';
import { departments, departmentStyle } from './PlanningUI';
import { DashboardEmpty, DashboardLink, dashboardPanel, dashboardTitle } from './DashboardUI';

const segments = [
  { key: 'projects', label: 'Project work', color: 'bg-brand-blue' },
  { key: 'maintenance', label: 'Maintenance', color: 'bg-brand-light-orange' },
  { key: 'open', label: 'Open time', color: 'bg-emerald-500' },
] as const;

const availability = {
  available: { label: 'Available', tone: 'green' },
  busy: { label: 'Fully booked', tone: 'blue' },
  off: { label: 'Off schedule', tone: 'slate' },
} as const;

const hourFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const hours = (value: number) => value > 0 && value < 0.05 ? '<0.1h' : `${hourFormat.format(value)}h`;

function WorkBar({ data, scale = data.staffed }: { data: CapacityHours; scale?: number }) {
  return <div className="flex h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
    role="img" aria-label={`${hours(data.projects)} project work, ${hours(data.maintenance)} maintenance, ${hours(data.open)} open time`}>
    {scale > 0 && segments.map(({ key, color }) =>
      <span key={key} aria-hidden="true" className={color} style={{ width: `${100 * data[key] / scale}%` }} />)}
  </div>;
}

export default function DashboardTeam() {
  const { state, schedule, todayIso, navigateWithFilter, openEmployeeDrawer } = useOperations();
  const [filter, setFilter] = useState<CapacityPerson['status'] | null>(null);
  const { people } = useMemo(() => buildCapacityOutlook(schedule, state.settings, todayIso, 1), [schedule, state.settings, todayIso]);
  const counts = { available: 0, busy: 0, off: 0 };
  const totals: CapacityHours = { staffed: 0, projects: 0, maintenance: 0, open: 0 };
  const departmentTotals = {
    designers: { ...totals },
    developers: { ...totals },
    qa: { ...totals },
  };
  for (const person of people) {
    counts[person.status]++;
    const team = departmentTotals[person.department];
    for (const key of ['staffed', 'projects', 'maintenance', 'open'] as const) {
      totals[key] += person.today[key];
      team[key] += person.today[key];
    }
  }
  const listed = filter ? people.filter(({ status }) => status === filter)
    .sort((a, b) => (a.nextOpen?.date ?? '9999').localeCompare(b.nextOpen?.date ?? '9999') ||
      b.today.open - a.today.open || a.employee.name.localeCompare(b.employee.name)) : [];
  const booked = totals.projects + totals.maintenance;
  const peakDepartmentHours = Math.max(...departments.map((category) => departmentTotals[category].staffed));

  return (
    <section aria-labelledby="dashboard-team" className={`${dashboardPanel} flex h-full flex-col p-4 sm:p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div>
          <h2 id="dashboard-team" className={dashboardTitle}>Team workload</h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Today’s capacity across {people.length} delivery {people.length === 1 ? 'team member' : 'team members'}</p>
        </div>
        <DashboardLink onClick={() => navigateWithFilter('capacity')}>Capacity forecast</DashboardLink>
      </div>
      <div className="mt-4 rounded-xl border border-blue-200/65 bg-blue-50/55 px-3.5 py-3 dark:border-blue-900 dark:bg-blue-950/45">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
          <p className="text-xs text-slate-600 dark:text-slate-300"><strong className="mr-1 font-display text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums dark:text-white">{hours(booked)}</strong> booked</p>
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{hours(totals.open)} open</p>
        </div>
        <div className="mt-2"><WorkBar data={totals} /></div>
      </div>
      <div role="group" aria-label="Today's employee availability" className="mt-3 grid grid-cols-3 gap-1.5">
        {(Object.keys(availability) as Array<keyof typeof availability>).map((status) => (
          <button key={status} type="button" aria-pressed={filter === status} aria-controls="dashboard-team-detail"
            onClick={() => setFilter(filter === status ? null : status)}
            className={`rounded-lg border px-1.5 py-2 text-center text-xs font-medium transition-colors sm:px-2 ${filter === status
              ? 'border-brand-blue bg-blue-50 dark:bg-blue-950'
              : 'border-slate-200 hover:border-brand-blue dark:border-slate-800 dark:hover:border-brand-blue'}`}>
            <strong className={`block font-display text-lg leading-tight font-extrabold tabular-nums ${status === 'available' ? 'text-emerald-700 dark:text-emerald-300' : ''}`}>{counts[status]}</strong>
            <span className="text-slate-600 dark:text-slate-300">{availability[status].label}</span>
          </button>
        ))}
      </div>
      <div id="dashboard-team-detail" className="mt-3">
        {filter ? (
          listed.length ? <ul className="max-h-46 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
            {listed.map((person) => (
              <li key={person.employee.id}>
                <button type="button" onClick={() => openEmployeeDrawer(person.employee.id)}
                  className="flex w-full items-center gap-2 rounded-lg px-1 py-2 text-left hover:bg-blue-50 dark:hover:bg-blue-950">
                  <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-blue-50 text-[10px] font-extrabold text-brand-link dark:bg-blue-950 dark:text-brand-light-blue">{person.employee.initials}</span>
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate text-sm">{person.employee.name}</strong>
                    <span className="block text-xs text-slate-600 dark:text-slate-300">
                      {CATEGORY_META[person.department].label}
                      {schedule.employeeSummaries[person.employee.id]?.status === 'on_leave' && ' · On leave'}
                    </span>
                  </span>
                  <span className="max-w-36 shrink-0 text-right text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {person.today.open > 0
                      ? <StatusBadge tone="green">{hours(person.today.open)} open</StatusBadge>
                      : person.nextOpen ? `Next free ${person.nextOpen.date === todayIso ? 'today' : formatShortDate(person.nextOpen.date)}` : 'No opening forecast'}
                  </span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-slate-400" />
                </button>
              </li>
            ))}
          </ul> : <DashboardEmpty>No team members in this availability group.</DashboardEmpty>
        ) : people.length ? (
          <>
            <ul aria-label="Today's capacity by department" className="space-y-2.5">
              {departments.map((category) => {
                const data = departmentTotals[category];
                const { icon: Icon, tone } = departmentStyle[category];
                return <li key={category} className="flex items-center gap-2.5 text-xs">
                  <span className="flex w-28 shrink-0 items-center gap-1.5 font-bold">
                    <span className={`grid size-6 shrink-0 place-items-center rounded-md ${tone}`}><Icon aria-hidden="true" className="size-3.5" /></span>{CATEGORY_META[category].label}
                  </span>
                  <WorkBar data={data} scale={peakDepartmentHours} />
                  <span className="min-w-13 text-right text-slate-600 tabular-nums dark:text-slate-300">{hours(data.staffed)}</span>
                </li>;
              })}
            </ul>
            <ul aria-label="Workload legend" className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
              {segments.map(({ key, label, color }) => <li key={key} className="flex items-center gap-1.5"><span aria-hidden="true" className={`size-2 rounded-sm ${color}`} />{label}</li>)}
            </ul>
          </>
        ) : (
          <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-4 text-sm text-slate-600 dark:bg-slate-950/60 dark:text-slate-300"><UsersRound aria-hidden="true" className="size-4" />No active delivery staff.</div>
        )}
      </div>
    </section>
  );
}
