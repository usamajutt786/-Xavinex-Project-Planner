'use client';

import React, { useMemo, useState } from 'react';
import {
  Search,
  Eye,
  UserPlus,
  ArrowRight,
  RotateCcw,
  Pause,
  Play,
  Archive,
  Wrench,
  ArrowUpRight,
  ChevronDown,
  ListFilter,
  Columns3,
  List,
} from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { getWorkflowRisk } from '../../lib/project-workflow';
import {
  MAINTENANCE_STATUS_META,
  STAGE_META,
  STAGE_ORDER,
  formatHoursAsDuration,
  formatShortDate,
} from '../../lib/theme-helpers';
import {
  ACTION, FIELD, getProjectStatus, PANEL, PrioritySelect,
  PROJECT_LINK, SECONDARY, StageBadge, StatusBadge,
} from './OperationsOverview';
import WorkflowBoard, { LifecycleTrack } from './WorkflowBoard';
import type {
  LifecycleStage,
  OperationalStage,
  PriorityLevel,
  ProjectOverallStatus,
} from '../../lib/types';

export default function AllProjectsView() {
  const {
    state,
    schedule,
    globalSearch,
    todayIso,
    openProjectDrawer,
    openAssignModal,
    openMaintenanceModal,
    changeProjectPriority,
    transitionProjectStage,
    pauseProject,
    resumeProject,
    archiveProject,
  } = useOperations();

  const [localSearch, setLocalSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<LifecycleStage | 'all'>('all');
  const [empFilter, setEmpFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<PriorityLevel | 'all'>(
    'all'
  );
  const [statusFilter, setStatusFilter] = useState<
    ProjectOverallStatus | 'all_non_archived'
  >('all_non_archived');
  const [clientFilter, setClientFilter] = useState<string>('all');
  const [completionBefore, setCompletionBefore] = useState('');
  const [actionsProjectId, setActionsProjectId] = useState<string | null>(null);
  const [view, setView] = useState<'board' | 'list'>('board');
  const [filtersOpen, setFiltersOpen] = useState(false);

  const clients = useMemo(
    () =>
      Array.from(new Set(state.projects.map((p) => p.clientName))).sort(),
    [state.projects]
  );

  const combinedQuery = (localSearch || globalSearch).trim().toLowerCase();

  const filtered = useMemo(() => {
    return state.projects.filter((p) => {
      if (statusFilter === 'all_non_archived') {
        if (p.overallStatus === 'archived') return false;
      } else if (p.overallStatus !== statusFilter) {
        return false;
      }
      if (stageFilter !== 'all' && p.currentStage !== stageFilter) return false;
      if (priorityFilter !== 'all' && p.priority !== priorityFilter) return false;
      if (clientFilter !== 'all' && p.clientName !== clientFilter) return false;

      const forecast = schedule.projectForecasts[p.id];
      if (empFilter !== 'all') {
        const assignedIds = forecast?.assignedEmployees.map((e) => e.id) || [];
        if (!assignedIds.includes(empFilter)) return false;
      }

      if (completionBefore && forecast?.forecastOverallDeliveryDate) {
        if (forecast.forecastOverallDeliveryDate > completionBefore)
          return false;
      }

      if (combinedQuery) {
        const empNames = (forecast?.assignedEmployees || [])
          .map((e) => e.name.toLowerCase())
          .join(' ');
        const hay = `${p.name} ${p.clientName} ${empNames}`.toLowerCase();
        if (!hay.includes(combinedQuery)) return false;
      }
      return true;
    });
  }, [
    state.projects,
    statusFilter,
    stageFilter,
    priorityFilter,
    clientFilter,
    empFilter,
    completionBefore,
    combinedQuery,
    schedule,
  ]);

  const rows = filtered.map((project) => {
    const forecast = schedule.projectForecasts[project.id];
    return { project, forecast, status: getProjectStatus(project, forecast) };
  });
  const grid = 'lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1.05fr)_minmax(0,0.9fr)_minmax(0,0.7fr)_minmax(0,1fr)_auto]';
  const resettable = localSearch || stageFilter !== 'all' || empFilter !== 'all' || priorityFilter !== 'all' ||
    clientFilter !== 'all' || statusFilter !== 'all_non_archived' || completionBefore;
  const resetFilters = () => {
    setLocalSearch('');
    setStageFilter('all');
    setEmpFilter('all');
    setPriorityFilter('all');
    setClientFilter('all');
    setStatusFilter('all_non_archived');
    setCompletionBefore('');
  };

  return (
    <section aria-labelledby="portfolio-title" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h2 id="portfolio-title" className="font-display text-lg font-bold tracking-tight">Project portfolio</h2>
          <StatusBadge tone="slate">{rows.length} shown</StatusBadge>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Portfolio view" className="flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
            <button type="button" aria-pressed={view === 'board'} onClick={() => setView('board')} className={`${ACTION} ${view === 'board' ? 'bg-white text-brand-link shadow-xs dark:bg-blue-950 dark:text-brand-light-blue' : 'text-slate-600 dark:text-slate-300'}`}><Columns3 aria-hidden="true" className="size-4" /> Board</button>
            <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')} className={`${ACTION} ${view === 'list' ? 'bg-white text-brand-link shadow-xs dark:bg-blue-950 dark:text-brand-light-blue' : 'text-slate-600 dark:text-slate-300'}`}><List aria-hidden="true" className="size-4" /> List</button>
          </div>
          <button type="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)} className={SECONDARY}><ListFilter aria-hidden="true" className="size-4" />{resettable ? 'Filters applied' : 'Filters'}</button>
        </div>
      </div>

      {filtersOpen && <section aria-label="Project filters" className={`${PANEL} space-y-3 p-4`}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold">Project filters</h3>
          {resettable && <button type="button" onClick={resetFilters} className="text-xs font-semibold text-brand-link hover:underline dark:text-brand-light-blue">Clear filters</button>}
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 2xl:grid-cols-[1.6fr_repeat(6,minmax(0,1fr))]">
          <label className="col-span-2 flex min-w-0 flex-col gap-1 text-xs text-slate-600 dark:text-slate-300 2xl:col-span-1">
            Search projects
            <span className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input type="search" value={localSearch} onChange={(event) => setLocalSearch(event.target.value)} placeholder="Project, client, or assignee" className={`${FIELD} w-full pl-8`} />
            </span>
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs text-slate-600 dark:text-slate-300">
            Stage
            <select value={stageFilter} onChange={(event) => setStageFilter(event.target.value as LifecycleStage | 'all')} className={FIELD}>
              <option value="all">All stages</option>
              {STAGE_ORDER.map((stage) => <option key={stage} value={stage}>{STAGE_META[stage].label}</option>)}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs text-slate-600 dark:text-slate-300">
            Status
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as ProjectOverallStatus | 'all_non_archived')} className={FIELD}>
              <option value="all_non_archived">All non-archived</option>
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="completed">Completed</option>
              <option value="archived">Archived</option>
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs text-slate-600 dark:text-slate-300">
            Assignee
            <select value={empFilter} onChange={(event) => setEmpFilter(event.target.value)} className={FIELD}>
              <option value="all">All employees</option>
              {state.employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs text-slate-600 dark:text-slate-300">
            Priority
            <select value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value as PriorityLevel | 'all')} className={FIELD}>
              <option value="all">All priorities</option>
              <option value="urgent">Urgent</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs text-slate-600 dark:text-slate-300">
            Client
            <select value={clientFilter} onChange={(event) => setClientFilter(event.target.value)} className={FIELD}>
              <option value="all">All clients</option>
              {clients.map((client) => <option key={client} value={client}>{client}</option>)}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs text-slate-600 dark:text-slate-300">
            Due by
            <input type="date" value={completionBefore} onChange={(event) => setCompletionBefore(event.target.value)} className={FIELD} />
          </label>
        </div>
      </section>}

      {view === 'board' ? <WorkflowBoard projects={filtered} /> : <div className={PANEL}>
        {rows.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">No projects match the selected filters.</p>
        ) : (
          <>
            <div aria-hidden="true" className={`hidden items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400 lg:grid ${grid}`}>
              <span>Project</span><span>Stage and status</span><span>Assigned to</span><span>Priority</span><span>Forecast and target</span><span className="w-[74px] text-center">Actions</span>
            </div>
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {rows.map(({ project: p, forecast, status }) => {
                const index = STAGE_ORDER.indexOf(p.currentStage);
                const nextStage = STAGE_ORDER[index + 1];
                const prevStage = STAGE_ORDER[index - 1];
                const isOpStage = p.currentStage === 'designing' || p.currentStage === 'development' || p.currentStage === 'qa';
                const maintenance = forecast?.activeMaintenance;
                const finish = forecast?.currentStageEndDate ?? forecast?.forecastOverallDeliveryDate;
                const risk = getWorkflowRisk(p, forecast, todayIso, state.settings.maintenanceWarningDays);
                const expanded = actionsProjectId === p.id;
                const assign = () => openAssignModal({ projectId: p.id, stage: p.currentStage as OperationalStage });

                return (
                  <li key={p.id} className={risk?.severity === 'red' ? 'border-l-2 border-l-error bg-red-50/40 dark:bg-red-950/15' : ''}>
                    <div className={`grid grid-cols-2 items-start gap-x-3 gap-y-3 px-4 py-3.5 lg:items-center ${grid}`}>
                      <div className="col-span-2 min-w-0 lg:col-span-1">
                        <button type="button" onClick={() => openProjectDrawer(p.id)} className={`${PROJECT_LINK} text-sm`}>
                          <span className="wrap-anywhere">{p.name}</span><ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-slate-400" />
                        </button>
                        <p className="mt-0.5 wrap-anywhere text-xs text-slate-500 dark:text-slate-400">{p.clientName}</p>
                        <div className="mt-2 max-w-36"><LifecycleTrack project={p} /></div>
                      </div>
                      <div className="flex min-w-0 flex-col items-start gap-1"><StageBadge stage={p.currentStage} /><StatusBadge tone={status.tone}>{status.label}</StatusBadge></div>
                      <div className="min-w-0 text-xs">
                        <span className="mb-0.5 block text-slate-500 dark:text-slate-400 lg:sr-only">Assigned to</span>
                        <span className="wrap-anywhere">{forecast?.assignedEmployees.map((employee) => employee.name).join(', ') || 'Unassigned'}</span>
                      </div>
                      <div className="min-w-0">
                        <span className="mb-0.5 block text-xs text-slate-500 dark:text-slate-400 lg:sr-only">Priority</span>
                        <PrioritySelect name={p.name} priority={p.priority} onChange={(priority) => changeProjectPriority(p.id, priority)} />
                      </div>
                      <div className="min-w-0 space-y-0.5 text-xs">
                        <span className="block text-slate-500 dark:text-slate-400 lg:sr-only">Forecast and target</span>
                        <p className={`font-semibold ${forecast?.isOverdue ? 'text-red-600 dark:text-red-400' : ''}`}>
                          {p.currentStage === 'completed' && p.finalCompletionDate
                            ? `Finished ${formatShortDate(p.finalCompletionDate)}`
                            : finish ? (p.overallStatus === 'paused' ? 'If resumed · ' : '') + formatShortDate(finish) : 'No forecast'}
                        </p>
                        {p.targetDeliveryDate && <p className="text-slate-500 dark:text-slate-400">Target {formatShortDate(p.targetDeliveryDate)}</p>}
                        {risk && risk.label !== status.label && <StatusBadge tone={risk.severity}>{risk.label}</StatusBadge>}
                      </div>
                      <button type="button" onClick={() => setActionsProjectId(expanded ? null : p.id)} aria-expanded={expanded} aria-label={`Actions for ${p.name}`} className={`${SECONDARY} w-fit lg:w-[74px]`}>
                        Actions <ChevronDown aria-hidden="true" className={`size-3.5 shrink-0 ${expanded ? 'rotate-180' : ''}`} />
                      </button>
                    </div>
                    {expanded && (
                      <div className="space-y-2 border-t border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/40">
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                          <span>Locked {formatShortDate(p.lockedDate)}</span>
                          {forecast && p.currentStage !== 'completed' && <span>{formatHoursAsDuration(forecast.currentStageRemainingHours, state.settings.defaultDailyWorkingHours)} remaining</span>}
                          <span>{maintenance ? MAINTENANCE_STATUS_META[maintenance.status].label : `${p.defaultMaintenanceMonths}m maintenance planned`}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button type="button" className={SECONDARY} onClick={() => openProjectDrawer(p.id)}><Eye aria-hidden="true" className="size-3.5" /> View &amp; edit</button>
                          {isOpStage && <button type="button" className={SECONDARY} onClick={assign}><UserPlus aria-hidden="true" className="size-3.5" /> Assign employee</button>}
                          {nextStage && p.overallStatus !== 'archived' && (
                            <button type="button" className={`${ACTION} action-primary`} onClick={() => nextStage === 'maintenance' ? openMaintenanceModal(p.id) : transitionProjectStage(p.id, nextStage)}>
                              {nextStage === 'maintenance' ? <><Wrench aria-hidden="true" className="size-3.5" /> Start maintenance</> : <><ArrowRight aria-hidden="true" className="size-3.5" /> Move to {STAGE_META[nextStage].label}</>}
                            </button>
                          )}
                          {prevStage && p.currentStage !== 'completed' && p.currentStage !== 'locked' && (
                            <button type="button" className={SECONDARY} onClick={() => transitionProjectStage(p.id, prevStage)}><RotateCcw aria-hidden="true" className="size-3.5" /> Return to {STAGE_META[prevStage].label}</button>
                          )}
                          {p.overallStatus === 'paused' && <button type="button" className={SECONDARY} onClick={() => resumeProject(p.id)}><Play aria-hidden="true" className="size-3.5" /> Resume project</button>}
                          {p.overallStatus === 'active' && <button type="button" className={SECONDARY} onClick={() => pauseProject(p.id)}><Pause aria-hidden="true" className="size-3.5" /> Pause project</button>}
                          {p.overallStatus !== 'archived' && <button type="button" className={`${SECONDARY} text-red-600 dark:text-red-400`} onClick={() => archiveProject(p.id)}><Archive aria-hidden="true" className="size-3.5" /> Archive project</button>}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>}
    </section>
  );
}
