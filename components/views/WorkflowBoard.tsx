'use client';

import { ArrowRight, ArrowUpRight, CalendarDays, Check, CirclePause, Clock3, Forward, Play, UserPlus, Users } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { getWorkflowLane, getWorkflowRisk, type WorkflowLane, type WorkflowRisk } from '../../lib/project-workflow';
import { formatShortDate, STAGE_META, STAGE_ORDER } from '../../lib/theme-helpers';
import type { Project, ProjectForecastSummary } from '../../lib/types';
import { ACTION, PANEL, PriorityBadge, PROJECT_LINK, StatusBadge, type Tone } from './OperationsOverview';

const lanes = [
  { id: 'unassigned', name: 'Unassigned', icon: UserPlus, tone: 'orange', border: 'border-t-brand-orange', ink: 'text-amber-700 dark:text-amber-300' },
  { id: 'queued', name: 'Queued', icon: Clock3, tone: 'softBlue', border: 'border-t-brand-light-blue', ink: 'text-brand-link dark:text-brand-light-blue' },
  { id: 'working', name: 'In progress', icon: Play, tone: 'blue', border: 'border-t-brand-blue', ink: 'text-brand-link dark:text-brand-light-blue' },
  { id: 'handoff', name: 'Ready for handoff', icon: Forward, tone: 'green', border: 'border-t-success', ink: 'text-emerald-700 dark:text-emerald-300' },
  { id: 'paused', name: 'On hold', icon: CirclePause, tone: 'slate', border: 'border-t-slate-400', ink: 'text-slate-500 dark:text-slate-400' },
  { id: 'closed', name: 'Closed', icon: Check, tone: 'slate', border: 'border-t-slate-400', ink: 'text-slate-500 dark:text-slate-400' },
] satisfies { id: WorkflowLane; name: string; icon: typeof Clock3; tone: Tone; border: string; ink: string }[];

type BoardProject = {
  project: Project;
  forecast?: ProjectForecastSummary;
  lane: WorkflowLane;
  risk?: WorkflowRisk;
};

export function LifecycleTrack({ project }: { project: Project }) {
  return (
    <ol aria-label="Project lifecycle" className="grid grid-cols-6 gap-1">
      {STAGE_ORDER.map((stage) => {
        const status = project.history[stage]?.status;
        const current = stage === project.currentStage;
        const label = current && stage !== 'completed' ? 'Current stage' :
          status === 'completed' || (current && stage === 'completed') ? 'Complete' :
          status === 'skipped' ? 'Skipped' : status === 'returned' ? 'Returned' : 'Pending';
        return (
          <li key={stage} title={`${STAGE_META[stage].label} · ${label}`}
            className={`h-1.5 rounded-full ${current ? STAGE_META[stage].bar : status === 'completed' ? 'bg-brand-dark-blue/60' : status === 'skipped' ? 'border border-dashed border-slate-400' : 'bg-slate-200 dark:bg-slate-700'}`}>
            <span className="sr-only">{STAGE_META[stage].label} {label}</span>
          </li>
        );
      })}
    </ol>
  );
}

export default function WorkflowBoard({ projects }: { projects: Project[] }) {
  const { schedule, todayIso, state, openProjectDrawer, openAssignModal, transitionProjectStage, openMaintenanceModal } = useOperations();
  const groups = new Map<WorkflowLane, BoardProject[]>();
  for (const project of projects) {
    const forecast = schedule.projectForecasts[project.id];
    const lane = getWorkflowLane(project, forecast);
    const group = groups.get(lane) ?? [];
    group.push({
      project, forecast, lane,
      risk: getWorkflowRisk(project, forecast, todayIso, state.settings.maintenanceWarningDays),
    });
    groups.set(lane, group);
  }

  if (!projects.length) return <p className={`${PANEL} p-8 text-center text-sm text-slate-500 dark:text-slate-400`}>No projects match this view.</p>;

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {lanes.slice(0, 4).map(renderLane)}
      </div>
      {lanes.slice(4).filter(({ id }) => groups.has(id)).map((lane) => (
        <details key={lane.id} open={lane.id === 'paused' || groups.size === 1} className={`${PANEL} overflow-hidden`}>
          <summary className="cursor-pointer px-4 py-3 text-sm font-bold">{lane.name} <span className="ml-1 text-xs text-slate-500 dark:text-slate-400">{groups.get(lane.id)?.length}</span></summary>
          <ul className="grid gap-2 border-t border-slate-200 p-2.5 dark:border-slate-800 sm:grid-cols-2 xl:grid-cols-4">
            {groups.get(lane.id)?.map(renderProject)}
          </ul>
        </details>
      ))}
    </div>
  );

  function renderLane({ id, name, icon: Icon, tone, border, ink }: typeof lanes[number]) {
    const items = groups.get(id) ?? [];
    return (
      <section key={id} aria-label={name} className={`min-w-0 rounded-xl border border-t-2 border-slate-200 bg-slate-100/80 dark:border-slate-800 dark:bg-slate-900/55 ${border}`}>
        <div className="flex items-center justify-between gap-2 px-3.5 py-3">
          <h3 className="flex items-center gap-2 text-sm font-bold"><Icon aria-hidden="true" className={`size-4 shrink-0 ${ink}`} />{name}</h3>
          <StatusBadge tone={tone}>{items.length}</StatusBadge>
        </div>
        {items.length ? <ul className="space-y-2 p-2 pt-0">{items.map(renderProject)}</ul> : (
          <p className="mx-2 mb-2 rounded-lg border border-dashed border-slate-300 px-3 py-4 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">No projects</p>
        )}
      </section>
    );
  }

  function renderProject({ project, forecast, lane, risk }: BoardProject) {
    const stage = project.currentStage;
    const nextStage = STAGE_ORDER[STAGE_ORDER.indexOf(stage) + 1];
    const assigned = forecast?.assignedEmployees ?? [];
    const assignments = forecast?.currentStageAssignments ?? [];
    const queuePosition = lane === 'queued' && assignments.length === 1 ? assignments[0].queuePosition : undefined;
    const target = risk?.date ?? (stage === 'maintenance' ? forecast?.activeMaintenance?.endDate : project.targetDeliveryDate);
    const stageFinish = forecast?.currentStageEndDate;
    const inProduction = stage === 'designing' || stage === 'development' || stage === 'qa';
    const showStageFinish = stageFinish && lane !== 'closed' && lane !== 'handoff' && stage !== 'maintenance';
    return (
      <li key={project.id} className={`min-w-0 rounded-lg border bg-white px-3 py-3 text-xs shadow-xs dark:bg-slate-900 ${risk?.severity === 'red' ? 'border-red-200 dark:border-red-900' : 'border-slate-200 dark:border-slate-800'}`}>
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className={`flex min-w-0 items-center gap-1.5 font-semibold ${STAGE_META[stage].text}`}><span aria-hidden="true" className={`size-1.5 rounded-full ${STAGE_META[stage].dot}`} />{STAGE_META[stage].label}</span>
          <PriorityBadge priority={project.priority} />
        </div>
        <button type="button" className={`${PROJECT_LINK} mt-2 text-sm font-bold`} onClick={() => openProjectDrawer(project.id)}>
          <span className="wrap-anywhere">{project.name}</span><ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-slate-400" />
        </button>
        <p className="mt-0.5 wrap-anywhere text-slate-500 dark:text-slate-400">{project.clientName}</p>
        <div className="my-3"><LifecycleTrack project={project} /></div>
        <div className="space-y-2 text-slate-600 dark:text-slate-300">
          <p className="flex items-start gap-1.5">
            <Users aria-hidden="true" className="size-3.5 shrink-0 text-slate-400" />
            <span className="wrap-anywhere">
              {assigned.map(({ name }) => name).join(', ') || (lane === 'closed' ? 'No recorded assignee' : 'Unassigned')}
              {queuePosition !== undefined && <span className="block text-slate-500 dark:text-slate-400">#{queuePosition} in queue</span>}
            </span>
          </p>
          {(target || showStageFinish) && (
            <div className="flex items-start gap-1.5">
              <CalendarDays aria-hidden="true" className="size-3.5 shrink-0 text-slate-400" />
              <div>
                {showStageFinish && <p>{lane === 'paused' ? 'If resumed' : 'Stage finish'} <time dateTime={stageFinish} className="font-semibold">{formatShortDate(stageFinish)}</time></p>}
                {target && <p>{stage === 'maintenance' ? 'Coverage ends' : 'Target'} <time dateTime={target} className="font-semibold">{formatShortDate(target)}</time></p>}
              </div>
            </div>
          )}
          {risk && <StatusBadge tone={risk.severity}>{risk.label}</StatusBadge>}
          {project.overallStatus === 'archived' && <StatusBadge tone="slate">Archived</StatusBadge>}
        </div>
        {lane === 'unassigned' && (inProduction || stage === 'locked') && (
          <button type="button" onClick={() => inProduction ? openAssignModal({ projectId: project.id, stage }) : transitionProjectStage(project.id, 'designing')} className={`${ACTION} -ml-2 mt-2 text-left text-brand-link hover:bg-blue-50 dark:text-brand-light-blue dark:hover:bg-blue-950`}>
            {inProduction ? <UserPlus aria-hidden="true" className="size-4 shrink-0" /> : <ArrowRight aria-hidden="true" className="size-4 shrink-0" />}
            {inProduction ? 'Assign employee' : 'Move to Designing'}
          </button>
        )}
        {lane === 'handoff' && nextStage && (
          <button type="button" onClick={() => nextStage === 'maintenance' ? openMaintenanceModal(project.id) : transitionProjectStage(project.id, nextStage)} className={`${ACTION} action-primary mt-3 text-left`}>
            <ArrowRight aria-hidden="true" className="size-4 shrink-0" />{nextStage === 'maintenance' ? 'Start maintenance' : `Move to ${STAGE_META[nextStage].label}`}
          </button>
        )}
      </li>
    );
  }
}
