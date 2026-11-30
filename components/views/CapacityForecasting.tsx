'use client';

import { useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { ArrowRight, CalendarRange, CirclePause, UserRoundPlus } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { buildCapacityOutlook, type CapacityHours } from '../../lib/capacity-outlook';
import { CATEGORY_META, STAGE_META } from '../../lib/theme-helpers';
import { departments, departmentStyle, panel } from './PlanningUI';

const ranges = [2, 4, 8] as const;
const stages = ['designing', 'development', 'qa'] as const;
const hoursFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const segments = [
  { key: 'projects', label: 'Project work', color: 'bg-brand-blue' },
  { key: 'maintenance', label: 'Maintenance', color: 'bg-brand-light-orange' },
  { key: 'open', label: 'Open capacity', color: 'bg-emerald-400' },
] as const;

const hoursLabel = (hours: number) => hours > 0 && hours < 0.05 ? '<0.1h' : hoursFormat.format(hours) + 'h';
const periodLabel = (start: string, end: string) => format(parseISO(start), 'd MMM') + ' – ' + format(parseISO(end), 'd MMM');

function CapacityBar({ hours, scale = hours.staffed, className = '' }: { hours: CapacityHours; scale?: number; className?: string }) {
  return (
    <div aria-hidden="true" className={`flex overflow-hidden rounded-full ${className}`}>
      {segments.map(({ key, color }) => scale > 0 && hours[key] > 0 && (
        <span key={key} className={color} style={{ width: (hours[key] / scale) * 100 + '%' }} />
      ))}
    </div>
  );
}

export default function CapacityForecasting() {
  const { state: { settings }, schedule, todayIso } = useOperations();
  const [range, setRange] = useState<(typeof ranges)[number]>(4);
  const [weekIndex, setWeekIndex] = useState(0);
  const { totals, weeks, unscheduled } = useMemo(
    () => buildCapacityOutlook(schedule, settings, todayIso, range),
    [schedule, settings, todayIso, range],
  );
  const selected = weeks[weekIndex];
  const maxStaffed = Math.max(...weeks.map((week) => week.hours.staffed));
  const hasUnscheduledWork = stages.some((stage) => unscheduled[stage].unstaffed > 0 || unscheduled[stage].paused > 0);
  const openShare = totals.staffed ? Math.round(totals.open / totals.staffed * 100) : 0;

  return (
    <div className="mx-auto max-w-[1320px] space-y-5">
      <section className="overflow-hidden rounded-3xl bg-brand-ink text-white shadow-sm" aria-labelledby="outlook-heading">
        <div className="border-b border-white/15 px-5 py-4 sm:flex sm:items-center sm:justify-between sm:gap-4 sm:px-7">
          <div className="flex items-center gap-2.5">
            <CalendarRange aria-hidden="true" className="size-5 shrink-0 text-brand-light-blue" />
            <h2 id="outlook-heading" className="font-display text-xl font-extrabold tracking-tight">Capacity outlook</h2>
          </div>
          <div role="group" aria-label="Forecast range" className="mt-3 inline-flex gap-1 rounded-xl bg-white/10 p-1 sm:mt-0">
            {ranges.map((weeks) => (
              <button type="button" key={weeks} aria-pressed={range === weeks}
                onClick={() => { setRange(weeks); setWeekIndex((index) => Math.min(index, weeks - 1)); }}
                className={`min-h-9 rounded-lg px-3 text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${range === weeks ? 'bg-white text-brand-ink' : 'text-blue-200 hover:bg-white/10'}`}>
                {weeks} weeks
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-5 px-5 py-5 sm:px-7 sm:py-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-center lg:gap-10">
          <div>
            <p className="text-sm font-semibold text-blue-200">Open capacity</p>
            <p className="mt-1 font-display text-4xl font-extrabold tracking-tight text-white tabular-nums sm:text-5xl">{hoursLabel(totals.open)}</p>
            <p className="mt-2 text-sm text-blue-200">
              {totals.staffed ? `of ${hoursLabel(totals.staffed)} staffed` : 'No staffed hours in this range'}
              {' · '}{periodLabel(weeks[0].start, weeks[weeks.length - 1].end)}
            </p>
          </div>
          <div>
            <CapacityBar hours={totals} className="h-3 bg-white/15" />
            <dl className="mt-4 grid grid-cols-3 gap-2 sm:gap-4">
              {segments.map(({ key, color, label }) => (
                <div key={key} className="min-w-0">
                  <dt className="flex items-baseline gap-1.5 text-xs font-medium text-blue-200">
                    <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${color}`} />{label}
                  </dt>
                  <dd className="mt-1 font-display text-lg font-bold tabular-nums">{key === 'open' ? `${openShare}%` : hoursLabel(totals[key])}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(19rem,1fr)]">
        <section className={`${panel} min-w-0 overflow-hidden`} aria-labelledby="weekly-capacity-heading">
          <div className="border-b border-slate-200 px-4 py-4 sm:px-5 dark:border-slate-800">
            <h2 id="weekly-capacity-heading" className="font-display text-lg font-extrabold tracking-tight">Capacity by week</h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Staffed hours account for working days, holidays, and leave.</p>
          </div>
          <ul className="space-y-1 p-2.5 sm:p-3" aria-label="Forecast weeks">
            {weeks.map((week, index) => {
              const label = periodLabel(week.start, week.end);
              return (
                <li key={week.start}>
                  <button type="button" onClick={() => setWeekIndex(index)} aria-pressed={index === weekIndex}
                    aria-controls="department-capacity"
                    aria-label={`${label}, ${hoursLabel(week.hours.projects)} project work, ${hoursLabel(week.hours.maintenance)} maintenance, ${hoursLabel(week.hours.open)} open`}
                    className={`grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 gap-y-2 rounded-xl border px-3 py-2.5 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-dark-blue sm:grid-cols-[7.5rem_minmax(1rem,1fr)_5.25rem_auto] sm:gap-x-3 ${index === weekIndex ? 'border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950' : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-950'}`}>
                    <span className="text-xs font-bold">{label}</span>
                    <CapacityBar hours={week.hours} scale={maxStaffed} className="col-span-full row-start-2 h-2.5 bg-slate-200/60 sm:col-span-1 sm:row-start-auto dark:bg-slate-800" />
                    <span className="text-right text-xs font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">{week.hours.staffed ? hoursLabel(week.hours.open) + ' open' : 'No capacity'}</span>
                    <ArrowRight aria-hidden="true" className={`size-3.5 shrink-0 ${index === weekIndex ? 'text-brand-link dark:text-brand-light-blue' : 'text-slate-400'}`} />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section id="department-capacity" className={`${panel} min-w-0 overflow-hidden`} aria-labelledby="department-capacity-heading">
          <div className="border-b border-slate-200 px-4 py-4 sm:px-5 dark:border-slate-800">
            <h2 id="department-capacity-heading" className="font-display text-lg font-extrabold tracking-tight">Department breakdown</h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300" aria-live="polite">{periodLabel(selected.start, selected.end)}</p>
          </div>
          <div className="overflow-x-auto px-4 sm:px-5">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="text-slate-500 dark:text-slate-300">
                <tr>
                  <th scope="col" className="py-3 pr-2 font-medium">Department</th>
                  <th scope="col" className="px-1 py-3 text-right font-medium">Projects</th>
                  <th scope="col" className="px-1 py-3 text-right font-medium">Maintenance</th>
                  <th scope="col" className="py-3 pl-1 text-right font-medium">Open</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {departments.map((category) => {
                  const { icon: Icon, tone } = departmentStyle[category];
                  const hours = selected.departments[category];
                  return (
                    <tr key={category} className="border-t border-slate-100 dark:border-slate-800">
                      <th scope="row" className="py-3 pr-2 font-bold">
                        <span className="flex items-center gap-2">
                          <span className={`hidden size-7 shrink-0 place-items-center rounded-lg sm:grid ${tone}`}><Icon aria-hidden="true" className="size-3.5" /></span>
                          {CATEGORY_META[category].label}
                        </span>
                      </th>
                      <td className="px-1 py-3 text-right">{hoursLabel(hours.projects)}</td>
                      <td className="px-1 py-3 text-right">{hoursLabel(hours.maintenance)}</td>
                      <td className="py-3 pl-1 text-right font-bold text-emerald-700 dark:text-emerald-300">{hoursLabel(hours.open)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="border-t border-slate-200 px-4 py-3 text-xs text-slate-500 sm:px-5 dark:border-slate-800 dark:text-slate-300">
            Staff with multiple roles are counted once, under one department.
          </p>
        </section>
      </div>

      <section className={`${panel} overflow-hidden`} aria-labelledby="unplanned-work-heading">
        <div className="border-b border-slate-200 px-4 py-4 sm:px-5 dark:border-slate-800">
          <h2 id="unplanned-work-heading" className="font-display text-lg font-extrabold tracking-tight">Work outside the forecast</h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Remaining current-stage hours awaiting an active owner or a restart.</p>
        </div>
        {hasUnscheduledWork ? (
          <div className="overflow-x-auto px-4 sm:px-5">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="text-slate-500 dark:text-slate-300">
                <tr>
                  <th scope="col" className="py-3 font-medium">Stage</th>
                  <th scope="col" className="px-2 py-3 text-right font-medium"><span className="inline-flex items-center gap-1.5"><UserRoundPlus aria-hidden="true" className="hidden size-3.5 sm:block" />Unstaffed</span></th>
                  <th scope="col" className="py-3 pl-2 text-right font-medium"><span className="inline-flex items-center gap-1.5"><CirclePause aria-hidden="true" className="hidden size-3.5 sm:block" />Paused</span></th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {stages.map((stage) => (
                  <tr key={stage} className="border-t border-slate-100 dark:border-slate-800">
                    <th scope="row" className="py-3 font-bold">{STAGE_META[stage].label}</th>
                    <td className="px-2 py-3 text-right">{hoursLabel(unscheduled[stage].unstaffed)}</td>
                    <td className="py-3 pl-2 text-right">{hoursLabel(unscheduled[stage].paused)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="px-4 py-4 text-sm text-slate-600 sm:px-5 dark:text-slate-300">No paused or unstaffed hours.</p>}
      </section>
    </div>
  );
}
