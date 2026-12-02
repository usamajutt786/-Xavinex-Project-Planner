'use client';

import { useState } from 'react';
import { addDays, format, parseISO } from 'date-fns';
import {
  Activity, ArrowRight, ArrowUpRight, CalendarDays, CheckCircle2, ChevronRight, Clock3,
  FolderKanban, Inbox, TriangleAlert, UserPlus, Wrench,
} from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { getWorkflowLane, getWorkflowRisk, type WorkflowLane } from '../../lib/project-workflow';
import { formatLongDate, formatShortDate, PRIORITY_META, STAGE_META } from '../../lib/theme-helpers';
import type { LifecycleStage, Project } from '../../lib/types';
import { getProjectStageNav, WORKFLOW_STEPS } from '../layout/ProjectWorkflow';
import DashboardAgenda, { type AgendaFilter, type DashboardMilestone } from './DashboardAgenda';
import DashboardTeam from './DashboardTeam';
import { DashboardEmpty, DashboardLink, DashboardToggle, dashboardPanel, dashboardTitle, segmentedControl } from './DashboardUI';
import { PriorityBadge, StatusBadge, type Tone } from './OperationsOverview';

const stages = [
  { id: 'locked', label: 'Intake', icon: Inbox, color: 'bg-slate-400' },
  { id: 'designing', label: 'Designing', icon: WORKFLOW_STEPS[1].icon, color: 'bg-brand-soft-orange' },
  { id: 'development', label: 'Development', icon: WORKFLOW_STEPS[2].icon, color: 'bg-brand-blue' },
  { id: 'qa', label: 'QA & Testing', icon: WORKFLOW_STEPS[3].icon, color: 'bg-brand-light-orange' },
  { id: 'maintenance', label: 'Maintenance', icon: Wrench, color: 'bg-brand-dark-blue' },
  { id: 'completed', label: 'Completed', icon: CheckCircle2, color: 'bg-emerald-500' },
] as const;

const workload = [
  { id: 'working', label: 'In progress', color: 'bg-brand-blue' },
  { id: 'queued', label: 'Queued', color: 'bg-[#7896bc] dark:bg-[#95b7dd]' },
  { id: 'unassigned', label: 'Unassigned', color: 'bg-brand-orange' },
  { id: 'handoff', label: 'Handoff ready', color: 'bg-emerald-500' },
  { id: 'paused', label: 'On hold', color: 'bg-slate-400' },
] as const;

const attentionTabs = [
  { id: 'overdue', label: 'Overdue', empty: 'No projects are overdue.', dot: 'bg-error' },
  { id: 'risks', label: 'Deadline risk', empty: 'No additional deadline risks found.', dot: 'bg-brand-light-orange' },
  { id: 'unassigned', label: 'Unassigned', empty: 'No projects are waiting for an owner.', dot: 'bg-brand-dark-blue' },
  { id: 'maintenance', label: 'Maintenance', empty: 'No maintenance alerts need attention.', dot: 'bg-brand-orange' },
] as const;

type AttentionTab = typeof attentionTabs[number]['id'];
type AttentionItem = {
  id: string;
  projectId: string;
  name: string;
  detail: string;
  date?: string;
  flag?: { label: string; tone: Tone };
  priority?: Project['priority'];
};

const sortMilestones = (a: DashboardMilestone, b: DashboardMilestone) => a.date.localeCompare(b.date) || a.project.name.localeCompare(b.project.name);

export default function ExecutiveOverview() {
  const { state, schedule, todayIso, navigateWithFilter, openProjectDrawer } = useOperations();
  const [pipeline, setPipeline] = useState<'all' | 'open'>('all');
  const [attention, setAttention] = useState<AttentionTab | null>(null);
  const [allExceptions, setAllExceptions] = useState(false);
  const [agenda, setAgenda] = useState<AgendaFilter>({ source: 'stage' });
  const today = parseISO(todayIso);

  const projects = state.projects.filter((project) => project.overallStatus !== 'archived');
  const openProjects = projects.filter((project) => project.currentStage !== 'completed' && project.overallStatus !== 'completed');
  const forecasts = openProjects.map((project) => schedule.projectForecasts[project.id]).filter(Boolean);

  const milestones = forecasts.flatMap((forecast) => {
    const date = forecast.currentStageEndDate;
    const { project } = forecast;
    const scheduled = project.currentStage === 'maintenance'
      ? forecast.activeMaintenance && forecast.activeMaintenance.status !== 'completed' && !forecast.activeMaintenance.onHold
      : forecast.currentStageAssignments.some(({ status }) => status === 'in_progress' || status === 'queued');
    return project.overallStatus === 'active' && project.currentStage !== 'locked' && scheduled && !forecast.isOverdue
      && date && date >= todayIso ? [{ date, project }] : [];
  }).sort(sortMilestones);

  const targets = openProjects.flatMap((project) => {
    const date = project.targetDeliveryDate;
    return project.overallStatus === 'active' && project.currentStage !== 'maintenance' && date && date >= todayIso
      ? [{ date, project }] : [];
  }).sort(sortMilestones);

  const next = milestones[0];
  const finishCounts = new Map<string, number>();
  for (const { date } of milestones) finishCounts.set(date, (finishCounts.get(date) ?? 0) + 1);
  const week = Array.from({ length: 7 }, (_, index) => {
    const day = addDays(today, index);
    const date = format(day, 'yyyy-MM-dd');
    return { date, day: format(day, 'EEE'), count: finishCounts.get(date) ?? 0 };
  });
  const weekTotal = week.reduce((total, day) => total + day.count, 0);
  const weekPeak = Math.max(1, ...week.map(({ count }) => count));

  const byPriority = (a: typeof forecasts[number], b: typeof forecasts[number]) =>
    PRIORITY_META[b.project.priority].weight - PRIORITY_META[a.project.priority].weight || a.project.name.localeCompare(b.project.name);
  const toAttention = ({ project }: { project: Project }): AttentionItem => ({
    id: project.id, projectId: project.id, name: project.name,
    detail: STAGE_META[project.currentStage].label, priority: project.priority,
  });
  const overdue = forecasts.filter((forecast) => forecast.isOverdue).sort(byPriority)
    .map((forecast) => ({ ...toAttention(forecast), date: getWorkflowRisk(forecast.project, forecast, todayIso, state.settings.maintenanceWarningDays)?.date }));
  const unassigned = forecasts.filter(({ project, isUnassigned }) => project.currentStage === 'locked' || isUnassigned)
    .sort(byPriority).map(toAttention);
  const risks = forecasts.flatMap((forecast) => {
    const { project } = forecast;
    if (forecast.isOverdue || project.currentStage === 'maintenance') return [];
    const risk = getWorkflowRisk(project, forecast, todayIso, state.settings.maintenanceWarningDays);
    if (!risk) return [];
    return [{ ...toAttention(forecast), date: risk.date, flag: { label: risk.label, tone: risk.severity } }];
  }).sort((a, b) => Number(b.flag.tone === 'red') - Number(a.flag.tone === 'red') ||
    (a.date ?? '9999').localeCompare(b.date ?? '9999'));

  const maintenance: AttentionItem[] = schedule.notifications.filter(({ severity }) => severity === 'urgent' || severity === 'warning')
    .map((notice) => ({
      id: notice.id, projectId: notice.projectId, name: notice.projectName, detail: notice.clientName, date: notice.date,
      flag: { label: notice.type === 'expires_today' ? 'Ends today' : 'Coverage ending', tone: notice.severity === 'urgent' ? 'red' : 'orange' },
    }));
  for (const { project, activeMaintenance } of forecasts) {
    if (project.currentStage !== 'maintenance' || project.overallStatus !== 'active' || activeMaintenance?.status !== 'expired') continue;
    maintenance.push({ ...toAttention({ project }), detail: project.clientName, date: activeMaintenance.endDate, flag: { label: 'Coverage expired', tone: 'red' } });
  }
  maintenance.sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
  const attentionItems = { overdue, risks, unassigned, maintenance };
  const nextCoverageAlert = maintenance[0];
  const selected = attention ?? attentionTabs.find(({ id }) => attentionItems[id].length)?.id ?? 'overdue';
  const exceptions = attentionItems[selected];
  const attentionLink = {
    overdue: { label: 'View overdue projects', open: () => navigateWithFilter('overall_queue', { quickRange: 'overdue' }) },
    risks: { label: 'Open project workflow', open: () => navigateWithFilter('all_projects') },
    unassigned: { label: 'View unassigned projects', open: () => navigateWithFilter('overall_queue', { unassignedOnly: true }) },
    maintenance: { label: 'Maintenance center', open: () => navigateWithFilter('maintenance') },
  }[selected];

  const completed = projects.filter((project) => project.currentStage === 'completed');
  const recentStart = format(addDays(today, -29), 'yyyy-MM-dd');
  const recentCompleted = completed.filter((project) => {
    const date = project.finalCompletionDate ?? project.history.completed?.actualCompletionDate;
    return date && date >= recentStart && date <= todayIso;
  }).length;
  const scopedProjects = pipeline === 'all' ? projects : openProjects;
  const stageCounts = new Map<LifecycleStage, number>();
  for (const project of scopedProjects) stageCounts.set(project.currentStage, (stageCounts.get(project.currentStage) ?? 0) + 1);
  const pipelineStages = stages.filter(({ id }) => pipeline === 'all' || id !== 'completed')
    .map((stage) => ({ ...stage, count: stageCounts.get(stage.id) ?? 0 }));
  const largestStage = Math.max(1, ...pipelineStages.map(({ count }) => count));
  const laneCounts = new Map<WorkflowLane, number>();
  for (const project of openProjects) {
    const lane = getWorkflowLane(project, schedule.projectForecasts[project.id]);
    laneCounts.set(lane, (laneCounts.get(lane) ?? 0) + 1);
  }

  const metrics = [
    { label: 'Total projects', value: projects.length, note: `${openProjects.length} in the pipeline`, icon: FolderKanban,
      surface: 'bg-blue-50 text-brand-link dark:bg-blue-950 dark:text-brand-light-blue', accent: 'bg-brand-blue',
      onClick: () => navigateWithFilter('all_projects') },
    { label: 'Overdue', value: overdue.length, note: 'Past scheduled deadlines', icon: TriangleAlert,
      surface: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300', accent: 'bg-error',
      onClick: () => navigateWithFilter('overall_queue', { quickRange: 'overdue' }) },
    { label: 'Unassigned', value: unassigned.length, note: 'Intake and production', icon: UserPlus,
      surface: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300', accent: 'bg-brand-orange',
      onClick: () => navigateWithFilter('overall_queue', { unassignedOnly: true }) },
    { label: 'Completed', value: completed.length, note: `${recentCompleted} in the last 30 days`, icon: CheckCircle2,
      surface: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300', accent: 'bg-emerald-500',
      onClick: () => navigateWithFilter('completed') },
  ];

  function openStage(stage: LifecycleStage) {
    if (stage === 'locked') navigateWithFilter('overall_queue', { stage });
    else navigateWithFilter(getProjectStageNav(stage));
  }

  function inspectDay(date: string) {
    setAgenda({ source: 'stage', date });
    const heading = document.getElementById('dashboard-agenda');
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: 'start' });
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-4 sm:space-y-5">
      <section aria-labelledby="executive-overview" className="relative isolate grid items-stretch gap-4 overflow-hidden rounded-[1.4rem] border border-[#1c435a] bg-[#092335] p-4 text-white shadow-sm sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.02fr)] xl:gap-8">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_92%_10%,#005c7e_0%,transparent_65%),radial-gradient(ellipse_at_18%_110%,#153b53_0%,transparent_60%)]" />
        <div className="flex flex-col justify-between py-0.5">
          <div>
            <time dateTime={todayIso} className="inline-flex items-center gap-1.5 text-xs font-bold text-[#a8ddf0]">
              <CalendarDays aria-hidden="true" className="size-3.5" />{formatLongDate(todayIso)}
            </time>
            <h2 id="executive-overview" className="mt-1.5 font-display text-3xl font-extrabold tracking-tight sm:text-4xl sm:leading-tight xl:text-[2.45rem]">Operations overview</h2>
            {next ? (
              <button type="button" onClick={() => openProjectDrawer(next.project.id)}
                className="mt-2 flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 text-left text-sm text-[#c1dfed] hover:text-white focus-visible:outline-brand-light-blue">
                <Clock3 aria-hidden="true" className="size-3.5 shrink-0 text-brand-light-blue" />
                <span>Next finish</span>
                <strong className="wrap-anywhere text-white">{next.project.name}</strong>
                <time dateTime={next.date} className="font-bold text-brand-light-blue">{next.date === todayIso ? 'Today' : formatShortDate(next.date)}</time>
                <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0" />
              </button>
            ) : <p className="mt-2 text-sm text-[#c1dfed]">No upcoming stage finishes scheduled.</p>}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => navigateWithFilter('overall_queue')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-brand-light-blue px-3 text-xs font-extrabold text-[#092335] transition-colors hover:bg-[#a1e2ff] focus-visible:outline-brand-light-blue">
              Open project queue <ArrowRight aria-hidden="true" className="size-4" />
            </button>
            <button type="button" onClick={() => navigateWithFilter('timeline')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/25 bg-white/6 px-3 text-xs font-bold text-white transition-colors hover:bg-white/15 focus-visible:outline-brand-light-blue">
              View timeline
            </button>
          </div>
        </div>
        <div className="min-w-0 rounded-2xl border border-[#8acfea]/25 bg-[#081d2c]/55 p-3.5 sm:p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold"><Activity aria-hidden="true" className="size-4 text-brand-light-blue" />Next 7 days</h3>
            <p className="text-xs text-[#b3d8e9]"><strong className="text-base text-white tabular-nums">{weekTotal}</strong> scheduled {weekTotal === 1 ? 'finish' : 'finishes'}</p>
          </div>
          <div role="group" aria-label="Stage finishes over the next seven days" className="relative mt-2 grid grid-cols-7 gap-0.5 sm:gap-1">
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-4 h-11 border-y border-dashed border-white/15" />
            {week.map(({ date, day, count }) => (
              <button key={date} type="button" onClick={() => inspectDay(date)}
                aria-pressed={agenda.source === 'stage' && agenda.date === date}
                aria-controls="dashboard-agenda-panel"
                aria-label={`${formatLongDate(date)}, ${count} scheduled ${count === 1 ? 'finish' : 'finishes'}`}
                className={`relative flex min-w-0 flex-col items-center rounded-lg pb-1 text-[#b3d8e9] transition-colors hover:bg-white/12 focus-visible:outline-brand-light-blue ${agenda.date === date && agenda.source === 'stage' ? 'bg-white/12' : ''}`}>
                <span aria-hidden="true" className="flex h-16 w-full flex-col items-center justify-end pb-1">
                  <span className="mb-0.5 text-[11px] leading-none font-bold text-white tabular-nums">{count || ''}</span>
                  <span className={`w-[54%] max-w-10 rounded-t-md ${count ? date === todayIso ? 'bg-brand-light-orange' : 'bg-linear-to-t from-brand-dark-blue to-brand-light-blue' : 'bg-white/20'}`}
                    style={{ height: count ? `${6 + 35 * count / weekPeak}px` : '3px' }} />
                </span>
                <span className={`text-[10px] font-semibold sm:text-xs ${date === todayIso ? 'text-brand-light-orange' : ''}`}>{day}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section aria-label="Project summary" className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        {metrics.map(({ label, value, note, icon: Icon, surface, accent, onClick }) => (
          <button key={label} type="button" onClick={onClick}
            className={`${dashboardPanel} group relative overflow-hidden p-3 text-left transition-colors hover:border-brand-blue sm:p-3.5 dark:hover:border-brand-blue`}>
            <span aria-hidden="true" className={`absolute inset-y-3 left-0 w-0.5 rounded-r ${accent}`} />
            <span className="flex items-center justify-between gap-1">
              <span className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                <span className={`grid size-7 shrink-0 place-items-center rounded-lg ${surface}`}><Icon aria-hidden="true" className="size-4" /></span>
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">{label}</span>
              </span>
              <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-slate-400 group-hover:text-brand-dark-blue dark:group-hover:text-brand-light-blue" />
            </span>
            <span className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <strong className="font-display text-[1.75rem] leading-none font-extrabold tracking-tight tabular-nums sm:text-[2rem]">{value}</strong>
              <span className="text-xs text-slate-600 dark:text-slate-300">{note}</span>
            </span>
          </button>
        ))}
      </section>

      <div className="grid gap-4 sm:gap-5 lg:grid-cols-2 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.02fr)]">
        <section aria-labelledby="executive-pipeline" className={`${dashboardPanel} flex flex-col p-4 sm:p-5`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 id="executive-pipeline" className={dashboardTitle}>Project pipeline</h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{scopedProjects.length} {scopedProjects.length === 1 ? 'project' : 'projects'} by current stage</p>
            </div>
            <div role="group" aria-label="Pipeline scope" className={segmentedControl}>
              <DashboardToggle pressed={pipeline === 'all'} onClick={() => setPipeline('all')}>All stages</DashboardToggle>
              <DashboardToggle pressed={pipeline === 'open'} onClick={() => setPipeline('open')}>Open only</DashboardToggle>
            </div>
          </div>
          <ul className="my-3 grid gap-0.5" aria-label="Projects by stage">
            {pipelineStages.map(({ id, label, icon: Icon, count, color }) => (
              <li key={id}>
                <button type="button" onClick={() => openStage(id)} aria-label={`${label}, ${count} ${count === 1 ? 'project' : 'projects'}`}
                  className="group flex min-h-8 w-full items-center gap-2 rounded-lg px-1 text-left transition-colors hover:bg-blue-50 sm:gap-2.5 dark:hover:bg-blue-950/70">
                  <span className="flex w-[7.15rem] shrink-0 items-center gap-1.5 sm:w-32">
                    <span className={`grid size-6 shrink-0 place-items-center rounded-md ${STAGE_META[id].surface} ${STAGE_META[id].text}`}><Icon aria-hidden="true" className="size-3.5" /></span>
                    <span className="text-xs font-bold">{label}</span>
                  </span>
                  <span aria-hidden="true" className="flex h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    {count > 0 && <span className={`min-w-0.5 rounded-full ${color}`} style={{ width: `${100 * count / largestStage}%` }} />}
                  </span>
                  <strong className="min-w-5 text-right font-display text-sm tabular-nums">{count}</strong>
                  <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-slate-400 group-hover:text-brand-dark-blue" />
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-auto border-t border-slate-100 pt-2.5 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold">Open workload</h3>
              <DashboardLink onClick={() => navigateWithFilter('all_projects')}>Project workflow</DashboardLink>
            </div>
            {openProjects.length ? (
              <>
                <div aria-hidden="true" className="my-1 flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  {workload.map(({ id, color }) => laneCounts.has(id) && <span key={id} className={color} style={{ flex: laneCounts.get(id) }} />)}
                </div>
                <ul className="mt-2 flex flex-wrap gap-x-2.5 gap-y-1 text-[11px] leading-tight text-slate-600 dark:text-slate-300">
                  {workload.map(({ id, label, color }) => <li key={id} className="flex items-center gap-1">
                    <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${color}`} /><strong className="tabular-nums">{laneCounts.get(id) ?? 0}</strong> {label}
                  </li>)}
                </ul>
              </>
            ) : <p className="text-xs text-slate-500 dark:text-slate-400">No open projects.</p>}
          </div>
        </section>

        <section aria-labelledby="executive-attention" className={`${dashboardPanel} flex flex-col overflow-hidden`}>
          <div className="bg-linear-to-br from-amber-50 via-white to-white px-4 pt-4 pb-3 sm:px-5 sm:pt-5 dark:from-amber-950/55 dark:via-slate-900 dark:to-slate-900">
            <div className="flex items-center gap-2">
              <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"><TriangleAlert aria-hidden="true" className="size-4" /></span>
              <h2 id="executive-attention" className={dashboardTitle}>Needs attention</h2>
            </div>
            <div role="group" aria-label="Attention filter" className="mt-3 grid grid-cols-2 gap-1.5">
              {attentionTabs.map(({ id, label, dot }) => (
                <button key={id} type="button" aria-pressed={selected === id} aria-controls="dashboard-exceptions"
                  onClick={() => { setAttention(id); setAllExceptions(false); }}
                  className={`flex min-h-8 items-center justify-between gap-1.5 rounded-lg border px-2 text-left text-xs font-bold transition-colors ${selected === id
                    ? 'border-brand-blue bg-blue-50 text-brand-link dark:bg-blue-950 dark:text-brand-light-blue'
                    : 'border-slate-200 bg-white/80 text-slate-700 hover:border-brand-blue dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-brand-blue'}`}>
                  <span className="flex items-center gap-1.5"><span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${dot}`} />{label}</span>
                  <strong className="min-w-4 text-right tabular-nums">{attentionItems[id].length}</strong>
                </button>
              ))}
            </div>
          </div>
          <div id="dashboard-exceptions" className="border-t border-slate-100 px-4 py-2.5 sm:px-5 dark:border-slate-800">
            {exceptions.length ? (
              <ul className={`divide-y divide-slate-100 dark:divide-slate-800 ${allExceptions ? 'max-h-52 overflow-y-auto' : ''}`}>
                {(allExceptions ? exceptions : exceptions.slice(0, 3)).map(({ id, projectId, name, detail, date, priority, flag }) => (
                  <li key={id}>
                    <button type="button" onClick={() => openProjectDrawer(projectId)}
                      className="group flex min-h-12 w-full items-center gap-1.5 rounded-lg px-1 py-2 text-left hover:bg-blue-50/70 sm:gap-2 dark:hover:bg-blue-950/70">
                      <span className="min-w-0 flex-1">
                        <strong className="block truncate text-sm">{name}</strong>
                        <span className="block truncate text-xs text-slate-600 dark:text-slate-300">{detail}{date ? ` · ${formatShortDate(date)}` : ''}</span>
                      </span>
                      {flag ? <StatusBadge tone={flag.tone}>{flag.label}</StatusBadge> : priority && <PriorityBadge priority={priority} />}
                      <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-slate-400 group-hover:text-brand-dark-blue" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : <DashboardEmpty>{attentionTabs.find(({ id }) => id === selected)?.empty}</DashboardEmpty>}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-3 border-t border-slate-100 px-4 py-1.5 sm:px-5 dark:border-slate-800">
            <DashboardLink onClick={attentionLink.open}>{attentionLink.label}</DashboardLink>
            {exceptions.length > 3 && <button type="button" onClick={() => setAllExceptions(!allExceptions)} aria-expanded={allExceptions} aria-controls="dashboard-exceptions"
              className="min-h-7 text-xs font-bold text-brand-link hover:underline dark:text-brand-light-blue">{allExceptions ? 'Show fewer' : `Show all ${exceptions.length}`}</button>}
          </div>
          {selected !== 'maintenance' && nextCoverageAlert && (
            <div className="mt-auto px-4 pt-2 pb-4 sm:px-5">
              <button type="button" onClick={() => openProjectDrawer(nextCoverageAlert.projectId)}
                className="flex w-full items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-2.5 text-left hover:border-brand-orange dark:border-amber-900 dark:bg-amber-950/55">
                <Wrench aria-hidden="true" className="size-4 shrink-0 text-amber-700 dark:text-amber-300" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] font-bold text-amber-700 dark:text-amber-300">{nextCoverageAlert.flag?.label}</span>
                  <strong className="block truncate text-xs">{nextCoverageAlert.name}</strong>
                </span>
                {nextCoverageAlert.date && <time dateTime={nextCoverageAlert.date} className="shrink-0 text-xs font-bold text-amber-700 dark:text-amber-300">{formatShortDate(nextCoverageAlert.date)}</time>}
                <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
              </button>
            </div>
          )}
        </section>
        <DashboardTeam />
        <DashboardAgenda milestones={milestones} targets={targets} filter={agenda} onFilter={setAgenda} />
      </div>
    </div>
  );
}
