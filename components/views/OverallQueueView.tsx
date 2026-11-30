'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { addDays, format, parseISO } from 'date-fns';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CalendarDays,
  CalendarMinus,
  ListFilter,
  UserPlus,
} from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { StageBadge } from './OperationsOverview';
import { getDateGroupLabel } from '../../lib/scheduling-engine';
import {
  PRIORITY_META,
  MAINTENANCE_STATUS_META,
  formatHoursAsDuration,
  formatLongDate,
  formatShortDate,
} from '../../lib/theme-helpers';
import type {
  LifecycleStage,
  OperationalStage,
  PriorityLevel,
  Project,
  ProjectForecastSummary,
} from '../../lib/types';

type SchedulePerspective = 'stage_completion' | 'overall_delivery' | 'maintenance_expiry';
type QuickRange =
  | 'all'
  | 'today'
  | 'tomorrow'
  | 'next_7'
  | 'next_30'
  | 'overdue';

const PERSPECTIVES = [
  { id: 'stage_completion', label: 'Current stage', dateLabel: 'Stage completion' },
  { id: 'overall_delivery', label: 'Overall delivery', dateLabel: 'Expected delivery' },
  { id: 'maintenance_expiry', label: 'Maintenance expiry', dateLabel: 'Coverage ends' },
] as const;

const QUICK_RANGES = [
  { id: 'all', label: 'All dates' },
  { id: 'today', label: 'Today' },
  { id: 'tomorrow', label: 'Tomorrow' },
  { id: 'next_7', label: 'Next 7 days' },
  { id: 'next_30', label: 'Next 30 days' },
  { id: 'overdue', label: 'Overdue' },
] as const;

const CONTROL_CLASS = 'min-h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950 sm:text-sm';
const FILTER_CLASS = 'min-h-8 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold transition-colors';
const INACTIVE_FILTER = 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800';
const ROW_GRID = 'lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,0.65fr)_minmax(0,1.05fr)]';
const DATE_GRID = 'lg:grid-cols-[8rem_minmax(0,1fr)] xl:grid-cols-[9rem_minmax(0,1fr)]';

type QueueEntry = {
  project: Project;
  forecast: ProjectForecastSummary;
  targetDate?: string;
};

function QueueStatus({ project, forecast, targetDate }: QueueEntry) {
  if (forecast.isOverdue) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400">
        <AlertTriangle aria-hidden="true" className="size-3.5 shrink-0" /> Overdue
      </span>
    );
  }

  const maintenance = project.currentStage === 'maintenance' ? forecast.activeMaintenance : undefined;
  const assignments = forecast.currentStageAssignments;
  const paused = project.overallStatus === 'paused' || maintenance?.onHold ||
    (assignments.length > 0 && assignments.every((item) => item.status === 'paused'));
  const needsOwner = forecast.isUnassigned || project.currentStage === 'locked';
  const inProgress = assignments.some((item) => item.status === 'in_progress');
  const queued = assignments.some((item) => item.status === 'queued');
  const ready = assignments.length > 0 && assignments.every((item) => item.status === 'ready_for_next');

  if (paused) return <span className="text-xs font-medium text-amber-700 dark:text-amber-300">On hold</span>;
  if (needsOwner) return <span className="text-xs font-medium text-amber-700 dark:text-amber-300">Awaiting assignment</span>;
  if (maintenance) {
    const status = MAINTENANCE_STATUS_META[maintenance.status];
    return <span className={`text-xs ${status.textClass}`}>{maintenance.status === 'active' ? 'Active coverage' : status.label}</span>;
  }
  if (inProgress) return <span className="text-xs font-medium text-brand-link dark:text-brand-light-blue">In progress</span>;
  if (ready) return <span className="text-xs text-slate-500 dark:text-slate-400">Ready for next stage</span>;
  return <span className="text-xs text-slate-500 dark:text-slate-400">{queued ? 'Queued' : targetDate ? 'Scheduled' : 'No date scheduled'}</span>;
}

function QueueRow({
  entry,
  dailyHours,
  upNext,
  onOpen,
  onAssign,
}: {
  entry: QueueEntry;
  dailyHours: number;
  upNext?: boolean;
  onOpen: () => void;
  onAssign?: () => void;
}) {
  const { project, forecast, targetDate } = entry;
  const names = forecast.assignedEmployees.map((employee) => employee.name).join(', ');
  const daysLeft = forecast.maintenanceRemainingDays;
  const remaining = project.currentStage === 'maintenance'
    ? daysLeft === undefined ? null : daysLeft < 0 ? 'Coverage ended' : `${daysLeft} calendar ${daysLeft === 1 ? 'day' : 'days'} left`
    : `${formatHoursAsDuration(forecast.currentStageRemainingHours, dailyHours)} remaining`;
  const priority = PRIORITY_META[project.priority];

  return (
    <li className={`relative grid grid-cols-2 items-start gap-x-4 gap-y-3 px-4 py-4 lg:items-center ${ROW_GRID} ${upNext ? 'bg-blue-50/80 dark:bg-blue-950/45' : ''}`}>
      <div className="col-span-2 min-w-0 lg:col-span-1">
        {upNext && (
          <span className="mb-1 flex items-center gap-1 text-[11px] font-bold text-brand-link dark:text-brand-light-blue">
            <ArrowRight aria-hidden="true" className="size-3" /> Up next
          </span>
        )}
        <button type="button" onClick={onOpen} className="group inline-flex items-center gap-1 text-left text-sm font-bold leading-snug hover:text-brand-link dark:hover:text-brand-light-blue">
          <span className="min-w-0 break-words">{project.name}</span>
          <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-slate-400 group-hover:text-current" />
        </button>
        <p className="mt-1 break-words text-xs text-slate-500 dark:text-slate-400">{project.clientName}</p>
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <StageBadge stage={project.currentStage} />
        <QueueStatus {...entry} />
      </div>
      <div className="min-w-0">
        <span className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400 lg:sr-only">Assigned to</span>
        <span className={`break-words text-xs ${names ? 'font-medium' : 'text-slate-500 dark:text-slate-400'}`}>{names || 'Unassigned'}</span>
      </div>
      <div className="min-w-0">
        <span className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400 lg:sr-only">Priority</span>
        <span className={`inline-block rounded-md px-2 py-1 text-xs ${priority.textClass} ${
          project.priority === 'urgent' ? 'bg-red-50 dark:bg-red-950/60' :
          project.priority === 'high' ? 'bg-amber-50 dark:bg-amber-950/65' :
          project.priority === 'medium' ? 'bg-blue-50 dark:bg-blue-950/65' :
          'bg-slate-100 dark:bg-slate-800'
        }`}>{priority.label}</span>
      </div>
      {targetDate ? (
        <div className="min-w-0 text-xs">
          <div className="flex flex-wrap items-center gap-1 font-semibold tabular-nums">
            {forecast.currentStageStartDate && (
              <>
                <time dateTime={forecast.currentStageStartDate}>{formatShortDate(forecast.currentStageStartDate)}</time>
                <ArrowRight aria-hidden="true" className="size-3 text-slate-400" />
              </>
            )}
            <time dateTime={targetDate}>{formatShortDate(targetDate)}</time>
          </div>
          {remaining && <div className="mt-1 text-slate-500 dark:text-slate-400">{remaining}</div>}
        </div>
      ) : (
        <div>
          <button type="button" onClick={onAssign ?? onOpen} className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-brand-link hover:border-brand-blue dark:border-slate-700 dark:bg-slate-900 dark:text-brand-light-blue">
            {onAssign ? <UserPlus aria-hidden="true" className="size-3.5" /> : <CalendarClock aria-hidden="true" className="size-3.5" />}
            {onAssign ? 'Assign' : 'Schedule'}
          </button>
        </div>
      )}
    </li>
  );
}

export default function OverallQueueView() {
  const {
    state,
    schedule,
    todayIso,
    globalSearch,
    setGlobalSearch,
    overallFilterPreset,
    setOverallFilterPreset,
    openProjectDrawer,
    openAssignModal,
  } = useOperations();

  const [perspective, setPerspective] =
    useState<SchedulePerspective>('stage_completion');
  const [stageFilter, setStageFilter] = useState<LifecycleStage | 'all'>('all');
  const [employeeFilter, setEmployeeFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<PriorityLevel | 'all'>(
    'all'
  );
  const [quickRange, setQuickRange] = useState<QuickRange>('all');
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [queuedOnly, setQueuedOnly] = useState(false);

  useEffect(() => {
    if (overallFilterPreset) {
      queueMicrotask(() => {
        if (overallFilterPreset.stage) setStageFilter(overallFilterPreset.stage);
        if (overallFilterPreset.employeeId)
          setEmployeeFilter(overallFilterPreset.employeeId);
        if (overallFilterPreset.priority)
          setPriorityFilter(overallFilterPreset.priority);
        if (overallFilterPreset.quickRange)
          setQuickRange(overallFilterPreset.quickRange);
        setUnassignedOnly(Boolean(overallFilterPreset.unassignedOnly));
        setQueuedOnly(Boolean(overallFilterPreset.queuedOnly));
        setOverallFilterPreset(null);
      });
    }
  }, [overallFilterPreset, setOverallFilterPreset]);

  const tomorrowIso = useMemo(
    () => format(addDays(parseISO(todayIso), 1), 'yyyy-MM-dd'),
    [todayIso]
  );
  const plus7Iso = useMemo(
    () => format(addDays(parseISO(todayIso), 7), 'yyyy-MM-dd'),
    [todayIso]
  );
  const plus30Iso = useMemo(
    () => format(addDays(parseISO(todayIso), 30), 'yyyy-MM-dd'),
    [todayIso]
  );

  const query = globalSearch.trim().toLowerCase();

  const entries = useMemo(() => {
    const activeProjects = state.projects.filter(
      (p) => p.overallStatus !== 'archived' && p.currentStage !== 'completed'
    );

    return activeProjects
      .map((p) => {
        const forecast = schedule.projectForecasts[p.id];
        if (!forecast) return null;

        let targetDate: string | undefined;
        if (perspective === 'stage_completion') {
          targetDate = forecast.currentStageEndDate;
        } else if (perspective === 'overall_delivery') {
          targetDate = forecast.forecastOverallDeliveryDate;
        } else {
          if (p.currentStage !== 'maintenance') return null;
          targetDate = forecast.activeMaintenance?.endDate;
        }

        return {
          project: p,
          forecast,
          targetDate,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .filter(({ project, forecast, targetDate }) => {
        if (stageFilter !== 'all' && project.currentStage !== stageFilter)
          return false;
        if (priorityFilter !== 'all' && project.priority !== priorityFilter)
          return false;
        if (
          employeeFilter !== 'all' &&
          !forecast.assignedEmployees.some((e) => e.id === employeeFilter)
        ) {
          return false;
        }
        if (unassignedOnly && !forecast.isUnassigned && project.currentStage !== 'locked') {
          return false;
        }
        if (queuedOnly) {
          const isQueued = forecast.currentStageAssignments.some(
            (a) => a.status === 'queued'
          );
          if (!isQueued) return false;
        }

        if (quickRange === 'today' && targetDate !== todayIso) return false;
        if (quickRange === 'tomorrow' && targetDate !== tomorrowIso)
          return false;
        if (
          quickRange === 'next_7' &&
          (!targetDate || targetDate < todayIso || targetDate > plus7Iso)
        ) {
          return false;
        }
        if (
          quickRange === 'next_30' &&
          (!targetDate || targetDate < todayIso || targetDate > plus30Iso)
        ) {
          return false;
        }
        if (quickRange === 'overdue' && !forecast.isOverdue) return false;

        if (query) {
          const empNames = forecast.assignedEmployees
            .map((e) => e.name)
            .join(' ');
          const hay =
            `${project.name} ${project.clientName} ${empNames}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }

        return true;
      });
  }, [
    state.projects,
    schedule,
    perspective,
    stageFilter,
    priorityFilter,
    employeeFilter,
    unassignedOnly,
    queuedOnly,
    quickRange,
    todayIso,
    tomorrowIso,
    plus7Iso,
    plus30Iso,
    query,
  ]);

  const { scheduledGroups, unscheduled, nextEntry, snapshot } = useMemo(() => {
    const dateMap = new Map<string, QueueEntry[]>();
    const scheduled = entries
      .filter((entry): entry is QueueEntry & { targetDate: string } => Boolean(entry.targetDate))
      .sort((a, b) => a.targetDate.localeCompare(b.targetDate));
    const withoutDates = entries.filter((entry) => !entry.targetDate);

    for (const entry of scheduled) {
      const group = dateMap.get(entry.targetDate) ?? [];
      group.push(entry);
      dateMap.set(entry.targetDate, group);
    }

    return {
      scheduledGroups: Array.from(dateMap, ([date, items]) => ({ date, items })),
      unscheduled: withoutDates,
      nextEntry: scheduled.find((entry) => entry.targetDate >= todayIso),
      snapshot: [
        { label: 'Past date', value: scheduled.filter((entry) => entry.targetDate < todayIso).length, color: 'bg-error' },
        { label: 'Due today', value: dateMap.get(todayIso)?.length ?? 0, color: 'bg-brand-orange' },
        { label: 'Upcoming', value: scheduled.filter((entry) => entry.targetDate > todayIso).length, color: 'bg-brand-blue' },
        { label: 'No date', value: withoutDates.length, color: 'bg-slate-400' },
      ],
    };
  }, [entries, todayIso]);

  const dateLabel = PERSPECTIVES.find((item) => item.id === perspective)!.dateLabel;
  const hasFilters = stageFilter !== 'all' || employeeFilter !== 'all' || priorityFilter !== 'all' ||
    quickRange !== 'all' || unassignedOnly || queuedOnly || Boolean(query);

  const clearFilters = () => {
    setStageFilter('all');
    setEmployeeFilter('all');
    setPriorityFilter('all');
    setQuickRange('all');
    setUnassignedOnly(false);
    setQueuedOnly(false);
    setGlobalSearch('');
  };

  const renderRow = (entry: QueueEntry) => {
    const { id, currentStage } = entry.project;
    const operational = currentStage === 'designing' || currentStage === 'development' || currentStage === 'qa';
    return (
      <QueueRow
        key={id}
        entry={entry}
        dailyHours={state.settings.defaultDailyWorkingHours}
        upNext={id === nextEntry?.project.id}
        onOpen={() => openProjectDrawer(id)}
        onAssign={operational ? () => openAssignModal({ projectId: id, stage: currentStage }) : undefined}
      />
    );
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 lg:space-y-6">
      <div className="grid gap-4 lg:grid-cols-5">
        <section aria-labelledby="queue-next-heading" className="relative isolate overflow-hidden rounded-2xl border border-blue-200 bg-linear-to-br from-blue-50 via-white to-brand-light-blue/20 p-5 dark:border-blue-900 dark:from-blue-950 dark:via-slate-900 dark:to-blue-950 lg:col-span-3 sm:p-6">
          <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-24 -z-10 size-64 rounded-full border-[28px] border-brand-blue/10" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -right-12 -z-10 size-44 rounded-full border-[16px] border-brand-orange/15" />
          <h2 id="queue-next-heading" className="flex w-fit items-center gap-1.5 rounded-md bg-brand-blue/15 px-2.5 py-1 text-xs font-bold text-brand-link dark:text-brand-light-blue">
            <CalendarClock aria-hidden="true" className="size-4" /> Up next
          </h2>
          {nextEntry ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-4">
              <div className="min-w-0 flex-1 basis-52">
                <button type="button" onClick={() => openProjectDrawer(nextEntry.project.id)} className="group inline-flex items-start gap-1.5 text-left font-display text-2xl font-bold leading-tight tracking-tight hover:text-brand-link dark:hover:text-brand-light-blue sm:text-[1.75rem]">
                  <span className="min-w-0 break-words">{nextEntry.project.name}</span>
                  <ArrowUpRight aria-hidden="true" className="mt-1 size-4 shrink-0 text-brand-link dark:text-brand-light-blue" />
                </button>
                <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
                  <StageBadge stage={nextEntry.project.currentStage} />
                  <span className="text-sm text-slate-600 dark:text-slate-300">{nextEntry.project.clientName}</span>
                </div>
              </div>
              <div className="rounded-xl border border-brand-blue/25 bg-white/75 px-3.5 py-2.5 dark:border-brand-blue/25 dark:bg-slate-900/80">
                <span className="block text-xs font-semibold text-brand-link dark:text-brand-light-blue">{dateLabel}</span>
                <time dateTime={nextEntry.targetDate} className="mt-0.5 block font-display text-lg font-bold">
                  {nextEntry.targetDate === todayIso ? 'Today' : nextEntry.targetDate === tomorrowIso ? 'Tomorrow' : formatLongDate(nextEntry.targetDate)}
                </time>
                {(nextEntry.targetDate === todayIso || nextEntry.targetDate === tomorrowIso) && (
                  <span className="block text-xs text-slate-500 dark:text-slate-400">{formatLongDate(nextEntry.targetDate)}</span>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-3">
              <p className="font-display text-xl font-bold">No upcoming project</p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">No matching project has a date today or later.</p>
            </div>
          )}
        </section>

        <section aria-labelledby="queue-snapshot-heading" className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-2 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-1">
            <h2 id="queue-snapshot-heading" className="font-display text-sm font-bold">Schedule snapshot</h2>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{entries.length} matching {entries.length === 1 ? 'project' : 'projects'}</p>
          </div>
          <div aria-hidden="true" className="my-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            {snapshot.filter(({ value }) => value > 0).map(({ label, value, color }) => (
              <span key={label} style={{ flex: value }} className={color} />
            ))}
          </div>
          <dl className="grid grid-cols-2 gap-x-2 gap-y-3 min-[380px]:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
            {snapshot.map(({ label, value, color }) => (
              <div key={label} className="min-w-0">
                <dt className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${color}`} />
                  {label}
                </dt>
                <dd className="mt-0.5 font-display text-xl font-bold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <section aria-labelledby="queue-filters-heading" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="queue-filters-heading" className="flex items-center gap-2 text-sm font-bold">
            <ListFilter aria-hidden="true" className="size-4 text-brand-link dark:text-brand-light-blue" /> Queue filters
          </h2>
          {hasFilters && (
            <button type="button" onClick={clearFilters} className="text-xs font-semibold text-brand-link hover:underline dark:text-brand-light-blue">Clear filters</button>
          )}
        </div>

        <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
          <div className="min-w-0 xl:flex-1">
            <p id="queue-perspective-label" className="mb-1 text-xs font-medium text-slate-600 dark:text-slate-300">Show dates for</p>
            <div role="group" aria-labelledby="queue-perspective-label" className="flex flex-wrap gap-0.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-950 sm:w-fit">
              {PERSPECTIVES.map((item) => (
                <button key={item.id} type="button" aria-pressed={perspective === item.id} onClick={() => setPerspective(item.id)} className={`${FILTER_CLASS} ${perspective === item.id ? 'bg-white text-brand-link shadow-xs dark:bg-blue-950 dark:text-brand-light-blue' : INACTIVE_FILTER}`}>
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid min-w-0 grid-cols-2 gap-2.5 min-[480px]:grid-cols-3 xl:flex-1">
            <label className="col-span-2 min-w-0 text-xs font-medium text-slate-600 dark:text-slate-300 min-[480px]:col-span-1">
              <span className="mb-1 block">Stage</span>
              <select value={stageFilter} onChange={(event) => setStageFilter(event.target.value as LifecycleStage | 'all')} className={CONTROL_CLASS}>
                <option value="all">All stages</option>
                <option value="designing">Designing</option>
                <option value="development">Development</option>
                <option value="qa">QA &amp; Testing</option>
                <option value="maintenance">Maintenance</option>
                <option value="locked">Project Locked</option>
              </select>
            </label>
            <label className="min-w-0 text-xs font-medium text-slate-600 dark:text-slate-300">
              <span className="mb-1 block">Assignee</span>
              <select value={employeeFilter} onChange={(event) => setEmployeeFilter(event.target.value)} className={CONTROL_CLASS}>
                <option value="all">All employees</option>
                {state.employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
              </select>
            </label>
            <label className="min-w-0 text-xs font-medium text-slate-600 dark:text-slate-300">
              <span className="mb-1 block">Priority</span>
              <select value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value as PriorityLevel | 'all')} className={CONTROL_CLASS}>
                <option value="all">All priorities</option>
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
          <div role="group" aria-label="Date range" className="flex flex-wrap gap-1">
            {QUICK_RANGES.map((range) => (
              <button key={range.id} type="button" aria-pressed={quickRange === range.id} onClick={() => setQuickRange(range.id)} className={`${FILTER_CLASS} ${quickRange === range.id ? 'action-primary' : INACTIVE_FILTER}`}>
                {range.label}
              </button>
            ))}
          </div>
          <div role="group" aria-label="Assignment filters" className="flex flex-wrap gap-1.5">
            <button type="button" aria-pressed={unassignedOnly} onClick={() => setUnassignedOnly((value) => !value)} className={`${FILTER_CLASS} border ${unassignedOnly ? 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300' : `border-slate-200 dark:border-slate-700 ${INACTIVE_FILTER}`}`}>
              Unassigned only
            </button>
            <button type="button" aria-pressed={queuedOnly} onClick={() => setQueuedOnly((value) => !value)} className={`${FILTER_CLASS} border ${queuedOnly ? 'border-blue-200 bg-blue-50 text-brand-link dark:border-blue-900 dark:bg-blue-950 dark:text-brand-light-blue' : `border-slate-200 dark:border-slate-700 ${INACTIVE_FILTER}`}`}>
              Queued only
            </button>
          </div>
        </div>
      </section>

      {entries.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <CalendarMinus aria-hidden="true" className="mx-auto mb-3 size-6 text-slate-400" />
          <h2 className="font-display text-base font-bold">No matching projects</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{hasFilters ? 'Change your filters to see more of the queue.' : 'Projects will appear here as they enter this view.'}</p>
          {hasFilters && <button type="button" onClick={clearFilters} className="action-primary mt-4 min-h-9 rounded-lg px-3 text-xs font-semibold">Clear filters</button>}
        </section>
      ) : (
        <section aria-labelledby="queue-timeline-heading" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="queue-timeline-heading" className="flex items-center gap-2 font-display text-lg font-bold">
              <CalendarDays aria-hidden="true" className="size-[18px] text-brand-link dark:text-brand-light-blue" /> Schedule timeline
            </h2>
            {scheduledGroups.length > 0 && (
              <span className="flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                <ArrowDown aria-hidden="true" className="size-3.5" /> Earliest dates first
              </span>
            )}
          </div>
          <div aria-hidden="true" className={`hidden items-center gap-5 text-xs font-semibold text-slate-500 dark:text-slate-400 lg:grid ${DATE_GRID}`}>
            <span className="pl-1">Date</span>
            <div className={`grid gap-4 px-4 ${ROW_GRID}`}>
              <span>Project</span><span>Stage and status</span><span>Assigned to</span><span>Priority</span><span>Timing</span>
            </div>
          </div>

          <div className="relative space-y-3">
            <div aria-hidden="true" className="absolute bottom-5 left-32 top-5 hidden w-px bg-blue-200 dark:bg-blue-900 lg:block xl:left-36" />
            {scheduledGroups.map(({ date, items }) => {
              const timeGroup = getDateGroupLabel(date, todayIso);
              const past = date < todayIso;
              const next = nextEntry?.targetDate === date;
              return (
                <section key={date} aria-labelledby={`queue-date-${date}`} className={`grid gap-2 lg:gap-5 ${DATE_GRID}`}>
                  <div className="relative flex items-center justify-between gap-2 px-1 lg:block lg:py-3 lg:pr-4">
                    <span aria-hidden="true" className={`absolute -right-[5px] top-5 hidden size-[11px] rounded-full ring-[3px] ring-slate-50 dark:ring-slate-950 lg:block ${past ? 'bg-error' : next ? 'bg-brand-blue' : 'bg-brand-dark-blue/55'}`} />
                    <h3 id={`queue-date-${date}`} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 lg:block">
                      <time dateTime={date} className="font-display text-base font-bold">
                        {formatShortDate(date)} <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{date.slice(0, 4)}</span>
                      </time>
                      <span className={`text-xs font-medium lg:mt-1 lg:block ${past ? 'text-red-600 dark:text-red-400' : next ? 'text-brand-link dark:text-brand-light-blue' : 'text-slate-500 dark:text-slate-400'}`}>
                        {past ? 'Past date' : timeGroup}
                      </span>
                    </h3>
                    <p className="shrink-0 text-xs text-slate-500 dark:text-slate-400 lg:mt-1">{items.length} {items.length === 1 ? 'project' : 'projects'}</p>
                  </div>
                  <ul className={`min-w-0 divide-y divide-slate-200 overflow-hidden rounded-xl border bg-white dark:divide-slate-800 dark:bg-slate-900 ${past ? 'border-red-200 dark:border-red-900' : next ? 'border-blue-200 dark:border-blue-900' : 'border-slate-200 dark:border-slate-800'}`}>
                    {items.map(renderRow)}
                  </ul>
                </section>
              );
            })}

            {unscheduled.length > 0 && (
              <section aria-labelledby="queue-unscheduled-heading" className={`grid gap-2 lg:gap-5 ${DATE_GRID}`}>
                <div className="relative flex items-center justify-between gap-2 px-1 lg:block lg:py-3 lg:pr-4">
                  <span aria-hidden="true" className="absolute -right-[5px] top-5 hidden size-[11px] rounded-full bg-brand-orange ring-[3px] ring-slate-50 dark:ring-slate-950 lg:block" />
                  <h3 id="queue-unscheduled-heading" className="font-display text-sm font-bold text-amber-700 dark:text-amber-300">Unscheduled</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 lg:mt-1">{unscheduled.length} {unscheduled.length === 1 ? 'project' : 'projects'}</p>
                </div>
                <ul className="min-w-0 divide-y divide-slate-200 overflow-hidden rounded-xl border border-amber-200 bg-white dark:divide-slate-800 dark:border-amber-900 dark:bg-slate-900">
                  {unscheduled.map(renderRow)}
                </ul>
              </section>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
