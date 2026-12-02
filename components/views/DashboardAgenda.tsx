'use client';

import { useState } from 'react';
import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import { ArrowUpRight, CalendarDays, X } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { formatLongDate, formatShortDate, STAGE_META } from '../../lib/theme-helpers';
import type { Project } from '../../lib/types';
import { DashboardEmpty, DashboardLink, DashboardToggle, dashboardPanel, dashboardTitle, segmentedControl } from './DashboardUI';

export type DashboardMilestone = { date: string; project: Project };
export type AgendaFilter = { source: 'stage' | 'target'; date?: string };

export default function DashboardAgenda({ milestones, targets, filter, onFilter }: {
  milestones: DashboardMilestone[];
  targets: DashboardMilestone[];
  filter: AgendaFilter;
  onFilter: (filter: AgendaFilter) => void;
}) {
  const { todayIso, schedule, navigateWithFilter, openProjectDrawer } = useOperations();
  const [days, setDays] = useState<7 | 14 | 30>(14);
  const [expanded, setExpanded] = useState(false);
  const today = parseISO(todayIso);
  const end = format(addDays(today, days - 1), 'yyyy-MM-dd');
  const entries = (filter.source === 'stage' ? milestones : targets).filter(({ date }) => filter.date ? date === filter.date : date <= end);

  return (
    <section id="dashboard-agenda-panel" aria-labelledby="dashboard-agenda" className={`${dashboardPanel} flex h-full flex-col overflow-hidden xl:col-span-3`}>
      <div className="px-4 pt-4 sm:px-5 sm:pt-5">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <div>
            <h2 id="dashboard-agenda" tabIndex={-1} className={dashboardTitle}>Upcoming deadlines</h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300" aria-live="polite">
              {entries.length} {filter.source === 'stage' ? (entries.length === 1 ? 'scheduled stage finish' : 'scheduled stage finishes')
                : (entries.length === 1 ? 'delivery target' : 'delivery targets')}
            </p>
          </div>
          <DashboardLink onClick={() => navigateWithFilter('timeline')}>Full timeline</DashboardLink>
        </div>
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label="Deadline type" className={segmentedControl}>
            <DashboardToggle pressed={filter.source === 'stage'} onClick={() => onFilter({ source: 'stage' })}>Stage finishes</DashboardToggle>
            <DashboardToggle pressed={filter.source === 'target'} onClick={() => onFilter({ source: 'target' })}>Delivery targets</DashboardToggle>
          </div>
          {filter.date ? (
            <button type="button" onClick={() => onFilter({ source: filter.source })} aria-label={`Clear date filter for ${formatLongDate(filter.date)}`}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-blue-50 px-2.5 text-xs font-bold text-brand-link hover:bg-blue-200 dark:bg-blue-950 dark:text-brand-light-blue">
              <CalendarDays aria-hidden="true" className="size-3.5" />{formatShortDate(filter.date)}<X aria-hidden="true" className="size-3.5" />
            </button>
          ) : <div role="group" aria-label="Deadline window" className={segmentedControl}>
            {([7, 14, 30] as const).map((option) => (
              <DashboardToggle key={option} pressed={days === option} onClick={() => setDays(option)}>{option} days</DashboardToggle>
            ))}
          </div>}
        </div>
      </div>
      <div className="mt-3 border-t border-slate-100 p-3 sm:px-5 dark:border-slate-800">
        {entries.length ? (
          <ul id="dashboard-deadline-list" className={`divide-y divide-slate-100 xl:grid xl:grid-cols-2 xl:gap-x-6 xl:divide-y-0 dark:divide-slate-800 ${expanded ? 'max-h-72 overflow-y-auto' : ''}`}>
            {(expanded ? entries : entries.slice(0, 4)).map(({ project, date }) => {
              const offset = differenceInCalendarDays(parseISO(date), today);
              const forecast = schedule.projectForecasts[project.id]?.forecastOverallDeliveryDate;
              const forecastLate = filter.source === 'target' && Boolean(forecast && forecast > date);
              return <li key={project.id}>
                <button type="button" onClick={() => openProjectDrawer(project.id)}
                  className="flex w-full items-center gap-2.5 rounded-lg px-1 py-2 text-left hover:bg-blue-50/70 dark:hover:bg-blue-950/65">
                  <time dateTime={date} className={`grid size-10 shrink-0 place-content-center rounded-lg text-center ${offset === 0
                    ? 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                    : 'bg-blue-50 text-brand-link dark:bg-blue-950 dark:text-brand-light-blue'}`}>
                    <strong className="font-display text-base leading-none tabular-nums">{format(parseISO(date), 'd')}</strong>
                    <span className="mt-0.5 text-[10px] leading-none font-bold uppercase">{format(parseISO(date), 'MMM')}</span>
                  </time>
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate text-sm">{project.name}</strong>
                    <span className="block truncate text-xs text-slate-600 dark:text-slate-300">{STAGE_META[project.currentStage].label} · {project.clientName}</span>
                  </span>
                  <span className={`shrink-0 text-right text-xs font-semibold ${forecastLate ? 'text-red-700 dark:text-red-300' : 'text-slate-600 dark:text-slate-300'}`}>
                    {forecastLate ? <>Forecast late<span className="block">{formatShortDate(forecast)}</span></> : offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : `In ${offset} days`}
                  </span>
                  <ArrowUpRight aria-hidden="true" className="hidden size-4 shrink-0 text-slate-400 sm:block" />
                </button>
              </li>;
            })}
          </ul>
        ) : <DashboardEmpty>
          {filter.source === 'stage' ? 'No stage finishes scheduled' : 'No delivery targets'} {filter.date ? 'for this day.' : 'in this date range.'}
        </DashboardEmpty>}
      </div>
      {entries.length > 4 && <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 px-4 py-2 text-xs text-slate-600 sm:px-5 dark:border-slate-800 dark:text-slate-300">
        <span>Showing {expanded ? entries.length : 4} of {entries.length}</span>
        <button type="button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded} aria-controls="dashboard-deadline-list"
          className="min-h-7 font-bold text-brand-link hover:underline dark:text-brand-light-blue">{expanded ? 'Show fewer' : 'Show all deadlines'}</button>
      </div>}
    </section>
  );
}
