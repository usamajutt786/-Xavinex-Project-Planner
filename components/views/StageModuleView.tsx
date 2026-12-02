'use client';

import { canAssign } from '../../lib/employee-roles';

import React, { useMemo, useState } from 'react';
import {
  UserPlus,
  ArrowUp,
  ArrowDown,
  ArrowRight,
  RotateCcw,
  Pause,
  Play,
  ArrowLeftRight,
  Trash2,
  Wrench,
  ChevronDown,
  Plus,
  CalendarClock,
  ArrowUpRight,
  ListOrdered,
  Users,
  SlidersHorizontal,
  Columns3,
} from 'lucide-react';
import { getStageWorkEstimate } from '../../lib/project-intake';
import { getWorkflowLane } from '../../lib/project-workflow';
import { useOperations } from '../../context/OperationsContext';
import { canReorderQueueItems } from '../../lib/queue-order';
import {
  ASSIGNMENT_STATUS_LABEL,
  CATEGORY_META,
  STAGE_META,
  STAGE_ORDER,
  formatHoursAsDuration,
  formatShortDate,
} from '../../lib/theme-helpers';
import type {
  EmployeeCategory,
  OperationalStage,
  AssignmentStatus,
} from '../../lib/types';
import {
  ACTION, FIELD, getProjectStatus, PANEL, PriorityBadge, PrioritySelect,
  PROJECT_LINK, SECONDARY, StageBadge, StatusBadge, type Tone,
} from './OperationsOverview';
import WorkflowBoard from './WorkflowBoard';
import { WorkflowAvailability } from '../layout/ProjectWorkflow';

const ASSIGNMENT_TONE: Record<AssignmentStatus, Tone> = {
  in_progress: 'blue', queued: 'softBlue', paused: 'slate', ready_for_next: 'orange', completed: 'green',
};

interface StageModuleViewProps {
  stage: OperationalStage;
}

export default function StageModuleView({ stage }: StageModuleViewProps) {
  const {
    state,
    schedule,
    globalSearch,
    todayIso,
    openCreateModal,
    openProjectDrawer,
    openEmployeeDrawer,
    openAssignModal,
    openMaintenanceModal,
    moveQueueItem,
    changeProjectPriority,
    updateAssignment,
    removeAssignment,
    transitionProjectStage,
  } = useOperations();

  const [viewMode, setViewMode] = useState<'projects' | 'employees' | 'completion_queue'>(
    'projects'
  );
  const [expandedEmpIds, setExpandedEmpIds] = useState<Record<string, boolean>>(
    {}
  );
  const [managedAssignmentId, setManagedAssignmentId] = useState<string | null>(null);

  const category: EmployeeCategory =
    stage === 'designing'
      ? 'designers'
      : stage === 'development'
      ? 'developers'
      : 'qa';

  const stageMeta = STAGE_META[stage];
  const roleSingular = CATEGORY_META[category].singularLabel;
  const prevStage =
    stage === 'designing'
      ? 'locked'
      : stage === 'development'
      ? 'designing'
      : 'development';

  const query = globalSearch.trim().toLowerCase();

  const stageProjects = useMemo(
    () =>
      state.projects.filter(
        (p) =>
          p.currentStage === stage &&
          p.overallStatus !== 'archived' &&
          (!query ||
            p.name.toLowerCase().includes(query) ||
            p.clientName.toLowerCase().includes(query) ||
            schedule.projectForecasts[p.id]?.assignedEmployees.some(({ name }) => name.toLowerCase().includes(query)))
      ),
    [state.projects, stage, query, schedule]
  );

  const unassignedProjects = useMemo(
    () =>
      stageProjects.filter(
        (p) => schedule.projectForecasts[p.id]?.isUnassigned
      ),
    [stageProjects, schedule]
  );

  const categoryEmployees = useMemo(
    () =>
      state.employees.filter((e) => canAssign(e, category)),
    [state.employees, category]
  );

  const completionQueue = useMemo(() => {
    return stageProjects
      .filter((project) => !schedule.projectForecasts[project.id]?.isUnassigned)
      .map((project) => schedule.projectForecasts[project.id])
      .filter(Boolean)
      .sort((a, b) =>
        (a.currentStageEndDate || '9999').localeCompare(b.currentStageEndDate || '9999')
      );
  }, [stageProjects, schedule]);

  const upcoming = completionQueue.find((forecast) => {
    const lane = getWorkflowLane(forecast.project, forecast);
    return (lane === 'working' || lane === 'queued') && forecast.currentStageEndDate && forecast.currentStageEndDate >= todayIso;
  });
  const dailyHours = state.settings.defaultDailyWorkingHours;
  const renderAdvance = (projectId: string, current: OperationalStage = stage) => {
    const nextStage = STAGE_ORDER[STAGE_ORDER.indexOf(current) + 1];
    return <button type="button" onClick={() => nextStage === 'maintenance' ? openMaintenanceModal(projectId) : transitionProjectStage(projectId, nextStage)} className={`${ACTION} action-primary w-fit text-left`}>
      {nextStage === 'maintenance' ? <Wrench aria-hidden="true" className="size-3.5 shrink-0" /> : <ArrowRight aria-hidden="true" className="size-3.5 shrink-0" />}
      {nextStage === 'maintenance' ? 'Start Maintenance' : `Move to ${STAGE_META[nextStage].label}`}
    </button>;
  };

  return (
    <section aria-labelledby="stage-work-title" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h2 id="stage-work-title" className="font-display text-lg font-bold tracking-tight">Stage work</h2>
          <StatusBadge tone="slate">{stageProjects.length} {stageProjects.length === 1 ? 'project' : 'projects'}</StatusBadge>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Stage view" className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
            {([
              { id: 'projects', label: 'Board', icon: Columns3 },
              { id: 'employees', label: 'Team and queues', icon: Users },
              { id: 'completion_queue', label: 'Completion queue', icon: ListOrdered },
            ] as const).map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" aria-pressed={viewMode === id} onClick={() => setViewMode(id)}
                className={`${ACTION} ${viewMode === id ? 'bg-white text-brand-link shadow-xs dark:bg-blue-950 dark:text-brand-light-blue' : 'text-slate-600 hover:text-brand-link dark:text-slate-300'}`}>
                <Icon aria-hidden="true" className="size-4" />{label}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => openCreateModal(stage)} className={SECONDARY}><Plus aria-hidden="true" className="size-4" /> Add {stageMeta.shortLabel} project</button>
        </div>
      </div>

      {viewMode === 'projects' ? <WorkflowBoard projects={stageProjects} /> : viewMode === 'completion_queue' ? (
        <section aria-labelledby="stage-completion-heading" className={PANEL}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
            <h2 id="stage-completion-heading" className="flex items-center gap-2 font-display text-base font-bold"><CalendarClock aria-hidden="true" className="size-[18px] text-brand-link dark:text-brand-light-blue" /> Completion queue</h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">Earliest finish dates first</span>
          </div>
          {completionQueue.length === 0 ? (
            <p className="p-7 text-center text-sm text-slate-500 dark:text-slate-400">No scheduled projects in this stage.</p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {completionQueue.map((forecast) => {
                const { project } = forecast;
                const status = getProjectStatus(project, forecast);
                const next = upcoming?.project.id === project.id;
                return (
                  <li key={project.id} className={`grid grid-cols-2 items-start gap-x-3 gap-y-3 px-4 py-3.5 lg:grid-cols-[8rem_minmax(0,1.2fr)_minmax(0,1fr)_auto] lg:items-center ${forecast.isOverdue ? 'border-l-2 border-l-error bg-red-50/40 dark:bg-red-950/15' : next ? 'border-l-2 border-l-brand-blue bg-blue-50/80 dark:bg-blue-950/35' : ''}`}>
                    <div className="text-xs">
                      <p className="font-display text-base font-bold">{formatShortDate(forecast.currentStageEndDate)}</p>
                      <p className={`mt-0.5 ${forecast.isOverdue ? 'text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400'}`}>{next ? 'Up next' : forecast.isOverdue ? 'Overdue finish' : forecast.currentStageEndDate ? 'Forecast finish' : 'No finish date'}</p>
                    </div>
                    <div className="min-w-0">
                      <button type="button" onClick={() => openProjectDrawer(project.id)} className={`${PROJECT_LINK} text-sm`}><span className="wrap-anywhere">{project.name}</span><ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-slate-400" /></button>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{project.clientName}</p>
                      <div className="mt-1.5 flex flex-wrap gap-1"><StatusBadge tone={status.tone}>{status.label}</StatusBadge><PriorityBadge priority={project.priority} /></div>
                    </div>
                    <div className="min-w-0 space-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <p className="wrap-anywhere font-semibold text-slate-700 dark:text-slate-200">{forecast.assignedEmployees.map((employee) => employee.name).join(', ') || 'Unassigned'}</p>
                      <p>Start {formatShortDate(forecast.currentStageStartDate)} · {formatHoursAsDuration(forecast.currentStageRemainingHours, dailyHours)} remaining</p>
                      {project.targetDeliveryDate && <p>Delivery target {formatShortDate(project.targetDeliveryDate)}</p>}
                    </div>
                    <div>{renderAdvance(project.id)}</div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : (
        <>
          {unassignedProjects.length > 0 && (
            <section aria-labelledby="intake-heading" className="space-y-2.5">
              <h2 id="intake-heading" className="flex items-center gap-2 font-display text-base font-bold">
                <UserPlus aria-hidden="true" className="size-[18px] text-amber-700 dark:text-amber-300" /> Awaiting assignment
                <StatusBadge tone="orange">{unassignedProjects.length}</StatusBadge>
              </h2>
              <ul className={`grid gap-3 ${unassignedProjects.length > 1 ? 'lg:grid-cols-2 xl:grid-cols-3' : ''}`}>
                {unassignedProjects.map((project) => {
                  const history = project.history[stage];
                  const estimated = getStageWorkEstimate(project, stage);
                  const readySince = history.actualStartDate ?? (stage === 'designing' ? project.lockedDate : project.history[prevStage]?.actualCompletionDate);
                  return (
                    <li key={project.id} className={`flex min-w-0 flex-col justify-between gap-2 rounded-xl border border-amber-200 bg-white p-3.5 dark:border-amber-900 dark:bg-slate-900 ${unassignedProjects.length === 1 ? 'sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center sm:gap-4' : ''}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <button type="button" onClick={() => openProjectDrawer(project.id)} className={`${PROJECT_LINK} text-sm`}><span className="wrap-anywhere">{project.name}</span><ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-slate-400" /></button>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{project.clientName}</p>
                        </div>
                        <PriorityBadge priority={project.priority} />
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        <span>{formatHoursAsDuration(estimated, dailyHours)} {history.remainingHours === undefined ? 'estimated' : 'remaining'}</span>
                        {history.expectedCompletionDate && <span> · Expected {formatShortDate(history.expectedCompletionDate)}</span>}
                        {readySince && <span> · Ready since {formatShortDate(readySince)}</span>}
                        {project.targetDeliveryDate && <span> · Target {formatShortDate(project.targetDeliveryDate)}</span>}
                      </div>
                      <button type="button" onClick={() => openAssignModal({ projectId: project.id, stage })} className={`${SECONDARY} w-fit text-brand-link dark:text-brand-light-blue`}><UserPlus aria-hidden="true" className="size-3.5" /> Assign {stage === 'qa' ? 'QA employee' : roleSingular.toLowerCase()}</button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section aria-labelledby="team-queue-heading" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <h2 id="team-queue-heading" className="flex items-center gap-2 font-display text-base font-bold"><Users aria-hidden="true" className="size-[18px] text-brand-link dark:text-brand-light-blue" /> {CATEGORY_META[category].label} and their queues</h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">{categoryEmployees.length} {categoryEmployees.length === 1 ? 'team member' : 'team members'}</span>
            </div>
            {categoryEmployees.length === 0 && <p className={`${PANEL} p-5 text-sm text-slate-500 dark:text-slate-400`}>No active team members in this stage.</p>}
            <div className="space-y-3">
              {categoryEmployees.map((employee) => {
                const summary = schedule.employeeSummaries[employee.id];
                const allItems = summary?.allAssignments ?? [];
                const next = summary?.queuedAssignments.find((entry) => entry.project.overallStatus !== 'paused');
                const running = (summary?.activeAssignments ?? []).filter((entry) => entry.project.overallStatus !== 'paused');
                const queuedHours = (summary?.queuedAssignments ?? []).reduce((hours, entry) =>
                  hours + (entry.project.overallStatus === 'paused' ? 0 : entry.remainingHours), 0);
                const runningHours = running.reduce((hours, entry) => hours + entry.remainingHours, 0);
                const expanded = expandedEmpIds[employee.id] === true;
                const pausedHours = allItems.filter((entry) => entry.status === 'paused').reduce((sum, entry) => sum + entry.remainingHours, 0);
                return (
                  <article key={employee.id} aria-label={`${employee.name}'s queue`} className={PANEL}>
                    <div className="grid items-center gap-3 rounded-t-2xl bg-slate-50/50 px-4 py-3.5 dark:bg-slate-950/30 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)_auto]">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <button type="button" aria-label={`Open ${employee.name}'s profile`} onClick={() => openEmployeeDrawer(employee.id)} className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-xs font-bold text-brand-link hover:bg-blue-200 dark:bg-blue-950 dark:text-brand-light-blue">{employee.initials}</button>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button type="button" onClick={() => openEmployeeDrawer(employee.id)} className={`${PROJECT_LINK} font-display text-base`}>{employee.name}</button>
                          </div>
                          {running.length > 0 && <p className="mt-0.5 wrap-anywhere text-xs text-slate-500 dark:text-slate-400">Current · {running.map((entry) => entry.project.name).join(', ')}{summary?.currentProjectCompletionDate ? ` · Finishes ${formatShortDate(summary.currentProjectCompletionDate)}` : ''}</p>}
                          {next && <p className="mt-0.5 wrap-anywhere text-xs text-slate-600 dark:text-slate-300"><strong>Next</strong> · {next.project.name} · {formatShortDate(next.computedStartDate)}</p>}
                          {!running.length && !next && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{allItems.length > 0 ? 'No active or queued assignments' : 'Queue is empty'}</p>}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline justify-between gap-1 text-xs text-slate-500 dark:text-slate-400">
                          <span>Remaining workload</span>
                          <strong className="text-slate-800 dark:text-slate-100">{formatHoursAsDuration(summary?.totalRemainingHours ?? 0, employee.workingHoursPerDay)}</strong>
                        </div>
                        <div aria-hidden="true" className="mt-1.5 flex h-2 gap-0.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          {runningHours > 0 && <span className="bg-brand-blue" style={{ flex: runningHours }} />}
                          {queuedHours > 0 && <span className="bg-brand-dark-blue/65" style={{ flex: queuedHours }} />}
                          {pausedHours > 0 && <span className="bg-slate-400" style={{ flex: pausedHours }} />}
                        </div>
                        <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                          <span className="flex items-center gap-1"><span aria-hidden="true" className="size-1.5 rounded-full bg-brand-blue" />{running.length} active</span>
                          <span className="flex items-center gap-1"><span aria-hidden="true" className="size-1.5 rounded-full bg-brand-dark-blue/65" />{summary?.queuedAssignments.length ?? 0} queued</span>
                          {pausedHours > 0 && <span>{pausedHours}h paused</span>}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 lg:justify-end">
                        <div className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs dark:bg-slate-800">
                          <WorkflowAvailability summary={summary} today={todayIso} />
                          {summary?.busyUntilDate && <p className="mt-1 text-slate-500 dark:text-slate-400">Queue through <time dateTime={summary.busyUntilDate} className="font-semibold">{formatShortDate(summary.busyUntilDate)}</time></p>}
                        </div>
                        {allItems.length > 0 && (
                          <button type="button" onClick={() => setExpandedEmpIds((previous) => ({ ...previous, [employee.id]: !expanded }))} aria-label={`Toggle queue for ${employee.name}`} aria-expanded={expanded} className={SECONDARY}>
                            {expanded ? 'Hide queue' : 'Show queue'} <ChevronDown aria-hidden="true" className={`size-3.5 ${expanded ? 'rotate-180' : ''}`} />
                          </button>
                        )}
                      </div>
                    </div>

                    {expanded && allItems.length > 0 && (
                      <ol className="divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                        {allItems.map((entry) => {
                          const positions = allItems.filter((item) => item.id === entry.id || canReorderQueueItems(entry, entry.project, item, item.project)).map((item) => item.queuePosition);
                          const managed = managedAssignmentId === entry.id;
                          const isNext = next?.id === entry.id;
                          const paused = entry.status === 'paused' || entry.project.overallStatus === 'paused';
                          return (
                            <li key={entry.id} className={entry.isOverdue ? 'border-l-2 border-l-error bg-red-50/40 dark:bg-red-950/15' : isNext ? 'border-l-2 border-l-brand-blue bg-blue-50/50 dark:bg-blue-950/25' : ''}>
                              <div className="grid grid-cols-2 items-start gap-2.5 px-4 py-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] lg:items-center">
                                <div className="col-span-2 flex min-w-0 items-start gap-2.5 lg:col-span-1">
                                  <span aria-label={`Queue position ${entry.queuePosition}`} className={`grid size-7 shrink-0 place-items-center rounded-lg font-mono text-xs font-bold ${isNext ? 'bg-blue-200 text-brand-link dark:bg-blue-950 dark:text-brand-light-blue' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>{entry.queuePosition}</span>
                                  <div className="min-w-0">
                                    <button type="button" onClick={() => openProjectDrawer(entry.projectId)} className={`${PROJECT_LINK} text-sm`}><span className="wrap-anywhere">{entry.project.name}</span><ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-slate-400" /></button>
                                    <div className="mt-1 flex flex-wrap gap-1">
                                      <StatusBadge tone={paused ? 'slate' : ASSIGNMENT_TONE[entry.status]}>{paused ? 'Paused' : ASSIGNMENT_STATUS_LABEL[entry.status]}</StatusBadge>
                                      {entry.stage !== stage && <StageBadge stage={entry.stage} />}
                                      {isNext && <StatusBadge tone="blue">Next assignment</StatusBadge>}
                                      {entry.isOverdue && <StatusBadge tone="red">Overdue</StatusBadge>}
                                    </div>
                                  </div>
                                </div>
                                <div className="col-span-2 min-w-0 space-y-0.5 text-xs text-slate-500 dark:text-slate-400 sm:col-span-1">
                                  <p className={`flex flex-wrap items-center gap-1 font-semibold ${entry.isOverdue ? 'text-red-600 dark:text-red-400' : 'text-slate-800 dark:text-slate-100'}`}>
                                    <time dateTime={entry.computedStartDate}>{formatShortDate(entry.computedStartDate)}</time><ArrowRight aria-hidden="true" className="size-3" /><time dateTime={entry.computedEndDate}>{formatShortDate(entry.computedEndDate)}</time>
                                  </p>
                                  <p>{entry.remainingHours}h remaining · {entry.estimatedHours}h estimated</p>
                                  {entry.project.targetDeliveryDate && <p>Delivery target {formatShortDate(entry.project.targetDeliveryDate)}</p>}
                                </div>
                                <div className="col-span-2 flex flex-wrap items-center gap-1.5 sm:col-span-1 lg:justify-end">
                                  <PrioritySelect name={entry.project.name} priority={entry.project.priority} onChange={(priority) => changeProjectPriority(entry.projectId, priority)} />
                                  {renderAdvance(entry.projectId, entry.stage)}
                                  <button type="button" aria-label={`Queue actions for ${entry.project.name}`} aria-expanded={managed} onClick={() => setManagedAssignmentId(managed ? null : entry.id)} className={SECONDARY}><SlidersHorizontal aria-hidden="true" className="size-3.5" /> Manage</button>
                                </div>
                              </div>
                              {managed && (
                                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-950/45">
                                  <button type="button" onClick={() => moveQueueItem(employee.id, entry.id, 'up')} disabled={!positions.includes(entry.queuePosition - 1)} title="Move up among projects with the same priority and deadline" className={`${SECONDARY} disabled:opacity-40`}><ArrowUp aria-hidden="true" className="size-3.5" /> Up</button>
                                  <button type="button" onClick={() => moveQueueItem(employee.id, entry.id, 'down')} disabled={!positions.includes(entry.queuePosition + 1)} title="Move down among projects with the same priority and deadline" className={`${SECONDARY} disabled:opacity-40`}><ArrowDown aria-hidden="true" className="size-3.5" /> Down</button>
                                  <select aria-label="Queue position" disabled={positions.length < 2} value={entry.queuePosition} onChange={(event) => moveQueueItem(employee.id, entry.id, Number(event.target.value))} className={`${FIELD} disabled:opacity-50`}>
                                    {positions.map((position) => <option key={position} value={position}>#{position}</option>)}
                                  </select>
                                  <button type="button" disabled={entry.project.overallStatus === 'paused' || entry.status === 'ready_for_next'} onClick={() => updateAssignment(entry.id, { status: entry.status === 'paused' ? 'queued' : 'paused' })} className={SECONDARY}>
                                    {entry.status === 'paused' ? <Play aria-hidden="true" className="size-3.5" /> : <Pause aria-hidden="true" className="size-3.5" />}
                                    {entry.status === 'paused' ? 'Resume' : 'Pause'}
                                  </button>
                                  <button type="button" onClick={() => openAssignModal({ projectId: entry.projectId, stage: entry.stage, existingAssignmentId: entry.id })} className={SECONDARY}><ArrowLeftRight aria-hidden="true" className="size-3.5" /> Reassign</button>
                                  {entry.stage === 'qa' && <button type="button" onClick={() => transitionProjectStage(entry.projectId, 'development', { notes: 'Returned from QA for fixes' })} className={`${SECONDARY} text-amber-700 dark:text-amber-300`}><RotateCcw aria-hidden="true" className="size-3.5" /> Return for fixes</button>}
                                  <button type="button" onClick={() => removeAssignment(entry.id)} className={`${SECONDARY} text-red-600 dark:text-red-400`}><Trash2 aria-hidden="true" className="size-3.5" /> Remove assignment</button>
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        </>
      )}
    </section>
  );
}
