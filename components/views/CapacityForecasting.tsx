'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { addDays, format, parseISO } from 'date-fns';
import { ArrowUpRight, CalendarDays, CircleAlert, Clock3, Gauge, UsersRound } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { buildCapacityOutlook, type CapacityHours, type CapacityPerson } from '../../lib/capacity-outlook';
import { CATEGORY_META, STAGE_META } from '../../lib/theme-helpers';
import type { EmployeeCategory } from '../../lib/types';
import { departments, departmentStyle, field, panel, StaffAvatar } from './PlanningUI';

const ranges = [2, 4, 8] as const;
const stages = ['designing', 'development', 'qa'] as const;
const segments = [
  { key: 'projects', label: 'Project work', color: 'bg-brand-blue' },
  { key: 'maintenance', label: 'Maintenance', color: 'bg-brand-light-orange' },
  { key: 'open', label: 'Open capacity', color: 'bg-emerald-400' },
] as const;
const hoursFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const hours = (value: number) => value > 0 && value < 0.05 ? '<0.1h' : hoursFormat.format(value) + 'h';
const dateLabel = (date: string) => format(parseISO(date), 'd MMM');
const weekLabel = (start: string, end: string) => `${dateLabel(start)} – ${dateLabel(end)}`;
const utilization = ({ staffed, open }: CapacityHours) => staffed ? Math.round(100 * (1 - open / staffed)) : 0;

type Outlook = ReturnType<typeof buildCapacityOutlook>;
type Range = (typeof ranges)[number];
type Filter = 'all' | 'available' | 'busy' | 'risk' | 'soon' | 'off';

const availability = {
  available: { label: 'Available', className: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' },
  busy: { label: 'Fully booked', className: 'bg-blue-50 text-brand-link dark:bg-blue-950 dark:text-brand-light-blue' },
  off: { label: 'Off schedule', className: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' },
};
const filterLabels: Record<Filter, string> = {
  all: 'All team members', available: 'Available today', busy: 'Fully booked today',
  risk: 'Overloaded', soon: 'Opening in the next 7 days', off: 'Off schedule today',
};

function SplitBar({ data, className = '' }: { data: CapacityHours; className?: string }) {
  return (
    <div aria-hidden="true" className={`flex h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800 ${className}`}>
      {data.staffed > 0 && segments.map(({ key, color }) => (
        <span key={key} className={color} style={{ width: `${100 * data[key] / data.staffed}%` }} />
      ))}
    </div>
  );
}

function PanelHeader({ id, title, detail, children }: { id: string; title: string; detail?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 sm:px-5 dark:border-slate-800">
      <div>
        <h2 id={id} className="font-display text-base font-extrabold tracking-tight sm:text-lg">{title}</h2>
        {detail && <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{detail}</p>}
      </div>
      {children}
    </div>
  );
}

function WorkloadForecast({ weeks, totals, weekIndex, range, onWeek, onRange }: {
  weeks: Outlook['weeks']; totals: CapacityHours; weekIndex: number; range: Range;
  onWeek: (index: number) => void; onRange: (range: Range) => void;
}) {
  const selected = weeks[weekIndex];
  const peak = Math.max(...weeks.map((week) => week.hours.staffed));
  const interval = Math.max(1, Math.ceil(peak / 30) * 10);
  const axisMax = interval * 3;
  return (
    <section className={`${panel} min-w-0 overflow-hidden shadow-sm`} aria-labelledby="forecast-heading">
      <PanelHeader id="forecast-heading" title="Weekly workload forecast" detail="Select a week to inspect capacity by department and person.">
        <div role="group" aria-label="Forecast range" className="inline-flex gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-950">
          {ranges.map((option) => <button type="button" key={option} aria-pressed={range === option} onClick={() => onRange(option)}
            className={`min-h-8 rounded-md px-2.5 text-xs font-bold ${range === option ? 'bg-white text-brand-link shadow-sm dark:bg-slate-800 dark:text-brand-light-blue' : 'text-slate-600 dark:text-slate-300'}`}>{option} weeks</button>)}
        </div>
      </PanelHeader>
      <div className="p-4 sm:px-5">
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
          {segments.map(({ key, label, color }) => <span key={key} className="flex items-center gap-1.5"><span aria-hidden="true" className={`size-2 rounded-sm ${color}`} />{label}</span>)}
        </div>
        {peak > 0 ? (
          <div className="overflow-x-auto" role="region" aria-label="Forecast chart" tabIndex={0}>
            <div className="relative pt-3 pl-10" style={{ minWidth: `${40 + weeks.length * 40}px` }}>
              <div className="pointer-events-none absolute inset-x-0 top-3 h-36" aria-hidden="true">
                {[3, 2, 1, 0].map((tick) => <div key={tick} className="absolute inset-x-0 flex items-center gap-1" style={{ bottom: `calc(${tick / 3 * 100}% - .375rem)` }}>
                  <span className="w-9 shrink-0 text-right text-[10px] text-slate-500 tabular-nums dark:text-slate-300">{hours(tick * interval)}</span>
                  <span className="w-full border-t border-dashed border-slate-200 dark:border-slate-700" />
                </div>)}
              </div>
              <div className="relative grid gap-1" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0,1fr))` }}>
                {weeks.map((week, index) => <button type="button" key={week.start} onClick={() => onWeek(index)} aria-pressed={weekIndex === index}
                  aria-controls="department-capacity team-workload" aria-label={`${weekLabel(week.start, week.end)}, ${hours(week.hours.projects)} project work, ${hours(week.hours.maintenance)} maintenance, ${hours(week.hours.open)} open`}
                  className={`group min-w-0 rounded-lg outline-offset-1 ${weekIndex === index ? 'bg-blue-50/65 ring-1 ring-inset ring-blue-200 dark:bg-blue-950/70 dark:ring-blue-900' : 'hover:bg-slate-50 dark:hover:bg-slate-950'}`}>
                  <span className="flex h-36 items-end justify-center px-1" aria-hidden="true">
                    {week.hours.staffed > 0 && <span className="flex w-4/5 max-w-11 flex-col-reverse overflow-hidden rounded-t-md" style={{ height: `${100 * week.hours.staffed / axisMax}%` }}>
                      {segments.map(({ key, color }) => <span key={key} className={color} style={{ height: `${100 * week.hours[key] / week.hours.staffed}%` }} />)}
                    </span>}
                  </span>
                  <span className={`block py-1.5 text-[10px] sm:text-xs ${weekIndex === index ? 'font-extrabold text-brand-link dark:text-brand-light-blue' : 'font-semibold text-slate-600 dark:text-slate-300'}`}>{dateLabel(week.start)}</span>
                </button>)}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0,1fr))` }}>
            {weeks.map((week, index) => <button type="button" key={week.start} onClick={() => onWeek(index)} aria-pressed={weekIndex === index}
              className={`min-h-9 rounded-md text-[10px] font-bold ${index === weekIndex ? 'bg-blue-50 text-brand-link dark:bg-blue-950 dark:text-brand-light-blue' : 'bg-slate-50 dark:bg-slate-950'}`}>{dateLabel(week.start)}</button>)}
          </div>
        )}
        <div className="mt-3 space-y-1 rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-slate-950">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="font-semibold" aria-live="polite">{weekLabel(selected.start, selected.end)}</span>
            <span className="text-slate-600 dark:text-slate-300">{hours(totals.open)} open across {range} weeks</span>
          </div>
          <p className="text-slate-600 dark:text-slate-300">{hours(selected.hours.projects)} projects · {hours(selected.hours.maintenance)} maintenance · <strong className="text-emerald-700 dark:text-emerald-300">{hours(selected.hours.open)} open</strong></p>
        </div>
      </div>
    </section>
  );
}

function DepartmentCapacity({ week }: { week: Outlook['weeks'][number] }) {
  return (
    <section id="department-capacity" className={`${panel} overflow-hidden shadow-sm`} aria-labelledby="department-heading">
      <PanelHeader id="department-heading" title="Department capacity" detail={weekLabel(week.start, week.end)} />
      <ul className="divide-y divide-slate-200 px-4 sm:px-5 dark:divide-slate-800">
        {departments.map((category) => {
          const data = week.departments[category];
          const { icon: Icon, tone } = departmentStyle[category];
          return (
            <li key={category} className="space-y-2.5 py-3">
              <div className="flex items-center gap-2">
                <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${tone}`}><Icon aria-hidden="true" className="size-4" /></span>
                <span className="flex-1 text-sm font-bold">{CATEGORY_META[category].label}</span>
                <strong className={`text-xs tabular-nums ${data.open > 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-600 dark:text-slate-300'}`}>
                  {data.staffed ? `${hours(data.open)} open` : 'No staffed hours'}
                </strong>
              </div>
              <SplitBar data={data} />
              <p className="text-xs text-slate-600 dark:text-slate-300">{hours(data.projects)} projects · {hours(data.maintenance)} maintenance</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function TeamWorkload({ people, filter, department, selectedWeek, weekIndex, showAll, today, onDepartment, onExpand, onReset, onEmployee }: {
  people: CapacityPerson[]; filter: Filter; department: EmployeeCategory | 'all'; selectedWeek: Outlook['weeks'][number];
  weekIndex: number; showAll: boolean; today: string; onDepartment: (category: EmployeeCategory | 'all') => void;
  onExpand: () => void; onReset: () => void; onEmployee: (id: string) => void;
}) {
  return (
    <section id="team-workload" className={`${panel} min-w-0 overflow-hidden shadow-sm`} aria-labelledby="team-workload-heading">
      <PanelHeader id="team-workload-heading" title="Team workload" detail={`${filterLabels[filter]} · Week of ${dateLabel(selectedWeek.start)}`}>
        <div className="flex items-center gap-2">
          {filter !== 'all' && <button type="button" onClick={onReset} className="min-h-9 px-1 text-xs font-bold text-brand-link hover:underline dark:text-brand-light-blue">Clear status</button>}
          <select aria-label="Filter team by department" value={department} onChange={(event) => onDepartment(event.target.value as EmployeeCategory | 'all')} className={field}>
            <option value="all">All departments</option>
            {departments.map((category) => <option key={category} value={category}>{CATEGORY_META[category].label}</option>)}
          </select>
        </div>
      </PanelHeader>
      <div aria-hidden="true" className="hidden grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,.8fr)_minmax(0,.75fr)_minmax(0,.8fr)] items-center gap-3 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-600 sm:grid sm:px-5 dark:bg-slate-950 dark:text-slate-300">
        <span>Team member</span><span>Status today</span><span>Week booked</span><span>Assigned</span><span>First opening</span>
      </div>
      <ul className="divide-y divide-slate-200 dark:divide-slate-800">
        {(showAll ? people : people.slice(0, 5)).map((person) => {
          const { employee, status, assignedHours, nextOpen, deadlineRisk } = person;
          const week = person.weeks[weekIndex];
          return (
            <li key={employee.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 px-4 py-2 sm:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,.8fr)_minmax(0,.75fr)_minmax(0,.8fr)] sm:gap-x-3 sm:px-5">
              <button type="button" onClick={() => onEmployee(employee.id)} className="group flex min-w-0 items-center gap-2 text-left">
                <StaffAvatar employee={employee} className="!size-8" />
                <span className="min-w-0"><strong className="block text-sm leading-tight wrap-anywhere group-hover:text-brand-link dark:group-hover:text-brand-light-blue">{employee.name}</strong><span className="text-[11px] text-slate-500 dark:text-slate-300">{CATEGORY_META[person.department].label}</span></span>
              </button>
              <div className="flex flex-wrap gap-1">
                <span className={`rounded-md px-1.5 py-1 text-[11px] leading-tight font-bold ${availability[status].className}`}>{availability[status].label}</span>
                {deadlineRisk > 0 && <span className="rounded-md bg-red-50 px-1.5 py-1 text-[11px] leading-tight font-bold text-red-700 dark:bg-red-950 dark:text-red-300" title={`${deadlineRisk} assigned ${deadlineRisk === 1 ? 'project' : 'projects'} forecast past deadline`}>Overloaded</span>}
              </div>
              <div className="min-w-0 text-xs text-slate-600 dark:text-slate-300">
                <span className="sm:hidden">Week booked · </span>{week.staffed ? `${utilization(week)}%` : '—'}
                <SplitBar data={week} className="mt-1 max-w-24" />
              </div>
              <p className="text-xs font-semibold tabular-nums"><span className="sm:hidden">Assigned · </span>{hours(assignedHours)}</p>
              <p className="col-span-2 text-xs font-semibold text-brand-link tabular-nums sm:col-span-1 dark:text-brand-light-blue">
                <span className="sm:hidden">First opening · </span>{nextOpen ? nextOpen.date === today ? `${hours(person.today.open)} today` : dateLabel(nextOpen.date) : '—'}
              </p>
            </li>
          );
        })}
      </ul>
      {people.length === 0 && <p className="px-4 py-5 text-sm text-slate-600 sm:px-5 dark:text-slate-300">No team members match this view.</p>}
      {people.length > 5 && <button type="button" onClick={onExpand} aria-expanded={showAll} className="w-full border-t border-slate-200 px-4 py-2.5 text-xs font-bold text-brand-link hover:bg-blue-50 sm:px-5 dark:border-slate-800 dark:text-brand-light-blue dark:hover:bg-blue-950">
        {showAll ? 'Show fewer people' : `Show all ${people.length} people`}
      </button>}
    </section>
  );
}

function UpcomingOpenings({ people, onEmployee }: { people: CapacityPerson[]; onEmployee: (id: string) => void }) {
  return (
    <section className={`${panel} min-w-0 overflow-hidden shadow-sm`} aria-labelledby="openings-heading">
      <PanelHeader id="openings-heading" title="Next openings" detail="First open dates in the next 7 days" />
      {people.length ? <ul className="divide-y divide-slate-200 px-4 sm:px-5 dark:divide-slate-800">
        {people.slice(0, 5).map(({ employee, nextOpen }) => nextOpen && <li key={employee.id}>
          <button type="button" onClick={() => onEmployee(employee.id)} className="group flex min-h-12 w-full items-center gap-2 text-left">
            <span className="shrink-0 rounded-md bg-emerald-50 px-2 py-1.5 text-xs font-extrabold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">{dateLabel(nextOpen.date)}</span>
            <span className="min-w-0 flex-1 text-sm font-bold wrap-anywhere group-hover:text-brand-link dark:group-hover:text-brand-light-blue">{employee.name}</span>
            {nextOpen.hours !== undefined && <span className="shrink-0 text-xs font-semibold text-slate-600 dark:text-slate-300">{hours(nextOpen.hours)}</span>}
            <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-slate-400" />
          </button>
        </li>)}
      </ul> : <p className="px-4 py-5 text-sm text-slate-600 sm:px-5 dark:text-slate-300">No new openings in the next 7 days.</p>}
    </section>
  );
}

function ProjectDemand({ demand }: { demand: Outlook['workRemaining'] }) {
  const columns = [
    { key: 'assigned', label: 'Assigned', color: 'bg-brand-blue' },
    { key: 'unstaffed', label: 'Unassigned', color: 'bg-brand-light-orange' },
    { key: 'paused', label: 'Paused', color: 'bg-slate-400' },
  ] as const;
  return (
    <section id="project-work-remaining" className={`${panel} overflow-hidden shadow-sm`} aria-labelledby="demand-heading">
      <PanelHeader id="demand-heading" title="Project work remaining" detail="Estimated hours in current stages, across all dates" />
      <div className="overflow-x-auto px-4 sm:px-5">
        <table className="w-full text-left text-xs">
          <thead className="text-slate-600 dark:text-slate-300"><tr>
            <th scope="col" className="py-2.5 font-semibold">Stage</th>
            {columns.map(({ key, label, color }) => <th key={key} scope="col" className="py-2.5 pl-1 text-right font-semibold"><span aria-hidden="true" className={`mr-1 hidden size-2 rounded-sm sm:inline-block ${color}`} />{label}</th>)}
          </tr></thead>
          <tbody className="tabular-nums">
            {stages.map((stage) => <tr key={stage} className="border-t border-slate-200 dark:border-slate-800">
              <th scope="row" className="py-2.5 pr-1 font-bold">{STAGE_META[stage].label}</th>
              {columns.map(({ key }) => <td key={key} className="py-2.5 pl-1 text-right">{hours(demand[stage][key])}</td>)}
            </tr>)}
          </tbody>
          <tfoot className="border-t border-slate-200 font-extrabold tabular-nums dark:border-slate-800"><tr>
            <th scope="row" className="py-2.5">Total</th>
            {columns.map(({ key }) => <td key={key} className="py-2.5 pl-1 text-right">{hours(stages.reduce((total, stage) => total + demand[stage][key], 0))}</td>)}
          </tr></tfoot>
        </table>
      </div>
    </section>
  );
}

export default function CapacityForecasting() {
  const { state: { settings }, schedule, todayIso, openEmployeeDrawer } = useOperations();
  const [range, setRange] = useState<Range>(4);
  const [weekIndex, setWeekIndex] = useState(0);
  const [department, setDepartment] = useState<EmployeeCategory | 'all'>('all');
  const [filter, setFilter] = useState<Filter>('all');
  const [showAll, setShowAll] = useState(false);
  const { totals, weeks, people, workRemaining } = useMemo(() => buildCapacityOutlook(schedule, settings, todayIso, range), [schedule, settings, todayIso, range]);
  const soonEnd = format(addDays(parseISO(todayIso), 7), 'yyyy-MM-dd');
  const openings = people.filter(({ nextOpen }) => nextOpen && nextOpen.date > todayIso && nextOpen.date <= soonEnd)
    .sort((a, b) => (a.nextOpen?.date ?? '').localeCompare(b.nextOpen?.date ?? '') || a.employee.name.localeCompare(b.employee.name));
  const statuses = {
    available: people.filter((person) => person.status === 'available'),
    busy: people.filter((person) => person.status === 'busy'),
    risk: people.filter((person) => person.deadlineRisk > 0),
    soon: openings,
    off: people.filter((person) => person.status === 'off'),
  };
  const visiblePeople = (filter === 'all' ? people : statuses[filter]).filter((person) => department === 'all' || department === person.department);
  if (filter !== 'soon') visiblePeople.sort((a, b) => Number(b.deadlineRisk > 0) - Number(a.deadlineRisk > 0) || a.employee.name.localeCompare(b.employee.name));
  const assigned = stages.reduce((total, stage) => total + workRemaining[stage].assigned, 0);
  const unassigned = stages.reduce((total, stage) => total + workRemaining[stage].unstaffed, 0);
  const cards = [
    { id: 'available', label: 'Available today', detail: `${hours(statuses.available.reduce((total, item) => total + item.today.open, 0))} open`, icon: UsersRound, tone: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' },
    { id: 'busy', label: 'Fully booked today', detail: 'Project work or maintenance', icon: Clock3, tone: 'bg-blue-50 text-brand-link dark:bg-blue-950 dark:text-brand-light-blue' },
    { id: 'risk', label: 'Overloaded', detail: 'Work forecast past a deadline', icon: CircleAlert, tone: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300' },
    { id: 'soon', label: 'Opening soon', detail: 'Next 7 days', icon: CalendarDays, tone: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300' },
  ] as const;
  const toggleFilter = (next: Filter) => { setFilter((current) => current === next ? 'all' : next); setDepartment('all'); setShowAll(false); };

  return (
    <div className="mx-auto max-w-[1360px] space-y-4">
      <section aria-labelledby="staffing-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-brand-ink px-4 py-3.5 text-white sm:px-5">
          <div className="flex items-center gap-2.5">
            <Gauge aria-hidden="true" className="size-5 shrink-0 text-brand-light-blue" />
            <div><h2 id="staffing-heading" className="font-display text-lg font-extrabold tracking-tight">Staffing at a glance</h2><p className="text-xs text-blue-200">{format(parseISO(todayIso), 'EEEE, d MMMM')}</p></div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a href="#project-work-remaining" className="flex min-h-8 flex-wrap items-center gap-x-2 rounded-lg px-2 text-xs text-blue-200 hover:bg-white/10">
              <span><strong className="text-white tabular-nums">{hours(assigned)}</strong> assigned</span>
              <span><strong className="text-white tabular-nums">{hours(unassigned)}</strong> unassigned</span>
            </a>
            <button type="button" aria-pressed={filter === 'off'} aria-controls="team-workload" onClick={() => toggleFilter('off')}
              className={`min-h-8 rounded-lg border border-white/20 px-2.5 text-xs font-semibold ${filter === 'off' ? 'bg-white text-brand-ink' : 'text-blue-200 hover:bg-white/10'}`}>{statuses.off.length} off schedule</button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
          {cards.map(({ id, label, detail, icon: Icon, tone }) => (
            <button type="button" key={id} aria-pressed={filter === id} aria-controls="team-workload" onClick={() => toggleFilter(id)}
              className={`${panel} min-w-0 space-y-1.5 p-3 text-left shadow-sm transition hover:border-brand-blue sm:px-4 ${filter === id ? 'ring-2 ring-brand-blue' : ''}`}>
              <span className="flex items-center justify-between gap-1"><span className="text-xs font-bold sm:text-sm">{label}</span><span className={`grid size-7 shrink-0 place-items-center rounded-lg sm:size-8 ${tone}`}><Icon aria-hidden="true" className="size-4" /></span></span>
              <span className="block font-display text-2xl font-extrabold tracking-tight tabular-nums sm:text-3xl">{statuses[id].length}</span>
              <span className="block text-[11px] leading-snug text-slate-600 sm:text-xs dark:text-slate-300">{detail}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <TeamWorkload people={visiblePeople} filter={filter} department={department} selectedWeek={weeks[weekIndex]} weekIndex={weekIndex} showAll={showAll} today={todayIso}
            onDepartment={(next) => { setDepartment(next); setShowAll(false); }} onExpand={() => setShowAll(!showAll)} onReset={() => { setFilter('all'); setShowAll(false); }} onEmployee={openEmployeeDrawer} />
          <WorkloadForecast weeks={weeks} totals={totals} weekIndex={weekIndex} range={range} onWeek={setWeekIndex}
            onRange={(next) => { setRange(next); setWeekIndex((index) => Math.min(index, next - 1)); }} />
        </div>
        <div className="min-w-0 space-y-4">
          <DepartmentCapacity week={weeks[weekIndex]} />
          <UpcomingOpenings people={openings} onEmployee={openEmployeeDrawer} />
        </div>
      </div>
      <ProjectDemand demand={workRemaining} />
    </div>
  );
}
