'use client';

import { useState } from 'react';
import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import {
  AlertTriangle, ArrowRight, ArrowUpRight, CalendarDays, CheckCircle2, ChevronRight,
  FolderKanban, Inbox, UserPlus, UsersRound, Wrench,
} from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { canAssign } from '../../lib/employee-roles';
import { formatLongDate, formatShortDate, PRIORITY_META, STAGE_META } from '../../lib/theme-helpers';
import type { LifecycleStage } from '../../lib/types';
import { getProjectStageNav, WORKFLOW_STEPS } from '../layout/ProjectWorkflow';
import { PANEL, PriorityBadge, StageBadge } from './OperationsOverview';

const stages = [
  { id: 'locked', label: 'Intake', compact: 'Intake', icon: Inbox, color: '#8C9BA8' },
  { id: 'designing', label: 'Designing', compact: 'Design', icon: WORKFLOW_STEPS[1].icon, color: '#F59B74' },
  { id: 'development', label: 'Development', compact: 'Dev', icon: WORKFLOW_STEPS[2].icon, color: '#00AEEF' },
  { id: 'qa', label: 'QA & Testing', compact: 'QA', icon: WORKFLOW_STEPS[3].icon, color: '#F7B24A' },
  { id: 'maintenance', label: 'Maintenance', compact: 'Maint.', icon: Wrench, color: '#008BBF' },
  { id: 'completed', label: 'Completed', compact: 'Done', icon: CheckCircle2, color: '#31AC82' },
] as const;

const panel = PANEL + ' min-w-0 shadow-xs';
const linkClass = 'inline-flex min-h-8 shrink-0 items-center gap-1 text-xs font-bold text-brand-link hover:underline dark:text-brand-light-blue';

function SectionLink({ children, onClick }: { children: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} className={linkClass}>{children}<ArrowUpRight size={14} aria-hidden="true" /></button>;
}

function FilterButton({ children, selected, onClick }: { children: string; selected: boolean; onClick: () => void }) {
  return <button type="button" aria-pressed={selected} onClick={onClick}
    className={'min-h-8 whitespace-nowrap rounded-md px-2.5 text-xs font-bold transition-colors ' +
      (selected ? 'bg-white text-brand-link shadow-xs dark:bg-slate-800 dark:text-brand-light-blue' : 'text-slate-600 hover:text-brand-link dark:text-slate-300 dark:hover:text-white')}>
    {children}
  </button>;
}

function EmptyState({ children }: { children: string }) {
  return <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-600 dark:bg-slate-950/55 dark:text-slate-300">{children}</p>;
}

export default function ExecutiveOverview() {
  const { state, schedule, todayIso, navigateWithFilter, openProjectDrawer } = useOperations();
  const [pipeline, setPipeline] = useState<'all' | 'open'>('all');
  const [days, setDays] = useState<7 | 14 | 30>(14);
  const [attention, setAttention] = useState<'overdue' | 'unassigned'>('overdue');
  const today = parseISO(todayIso);
  const projects = state.projects.filter((project) => project.overallStatus !== 'archived');
  const openProjects = projects.filter((project) => project.currentStage !== 'completed' && project.overallStatus !== 'completed');
  const forecasts = openProjects.map((project) => schedule.projectForecasts[project.id]).filter(Boolean);
  const milestones = forecasts.flatMap((forecast) => {
    const date = forecast.currentStageEndDate;
    const { project } = forecast;
    const scheduled = project.currentStage === 'maintenance'
      ? forecast.activeMaintenance && !forecast.activeMaintenance.onHold
      : forecast.currentStageAssignments.some((assignment) => assignment.status !== 'paused');
    return project.overallStatus === 'active' && project.currentStage !== 'locked' && scheduled && !forecast.isOverdue
      && date && date >= todayIso ? [{ date, project }] : [];
  }).sort((a, b) => a.date.localeCompare(b.date) || a.project.name.localeCompare(b.project.name));
  const approaching = milestones.filter(({ date }) => date <= format(addDays(today, 6), 'yyyy-MM-dd')).length;
  const deadline = format(addDays(today, days - 1), 'yyyy-MM-dd');
  const upcoming = milestones.filter(({ date }) => date <= deadline);
  const byPriority = (a: typeof forecasts[number], b: typeof forecasts[number]) =>
    PRIORITY_META[b.project.priority].weight - PRIORITY_META[a.project.priority].weight || a.project.name.localeCompare(b.project.name);
  const overdue = forecasts.filter((forecast) => forecast.isOverdue).sort(byPriority);
  const unassigned = forecasts.filter(({ project, isUnassigned }) => project.currentStage === 'locked' || isUnassigned).sort(byPriority);
  const exceptions = attention === 'overdue' ? overdue : unassigned;
  const completed = projects.filter((project) => project.currentStage === 'completed');
  const scopedProjects = pipeline === 'all' ? projects : openProjects;
  const pipelineStages = stages.filter((stage) => pipeline === 'all' || stage.id !== 'completed').map((stage) => ({
    ...stage, count: scopedProjects.filter((project) => project.currentStage === stage.id).length,
  }));
  const largestStage = Math.max(1, ...pipelineStages.map((stage) => stage.count));
  const activeTeam = Object.values(schedule.employeeSummaries).filter(({ employee }) =>
    canAssign(employee, 'designers') || canAssign(employee, 'developers') || canAssign(employee, 'qa'));
  const capacity = [
    { label: 'Available', count: activeTeam.filter(({ status }) => status === 'available').length, color: '#31AC82' },
    { label: 'Allocated', count: activeTeam.filter(({ status }) => status === 'busy').length, color: '#00AEEF' },
    { label: 'Over capacity', count: activeTeam.filter(({ status }) => status === 'overloaded').length, color: '#F28A54' },
    { label: 'On leave', count: activeTeam.filter(({ status }) => status === 'on_leave').length, color: '#8C9BA8' },
  ];
  const maintenance = schedule.notifications.filter((notification) => notification.severity === 'urgent' || notification.severity === 'warning')
    .sort((a, b) => a.date.localeCompare(b.date));
  const metrics = [
    { label: 'Total projects', amount: projects.length, detail: openProjects.length + (openProjects.length === 1 ? ' open project' : ' open projects'), icon: FolderKanban, tone: 'bg-blue-50 text-brand-link dark:bg-blue-950 dark:text-brand-light-blue',
      onClick: () => navigateWithFilter('all_projects') },
    { label: 'Overdue', amount: overdue.length, detail: 'Past scheduled deadlines', icon: AlertTriangle, tone: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300',
      onClick: () => navigateWithFilter('overall_queue', { quickRange: 'overdue' }) },
    { label: 'Unassigned', amount: unassigned.length, detail: 'Awaiting an owner', icon: UserPlus, tone: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
      onClick: () => navigateWithFilter('overall_queue', { unassignedOnly: true }) },
    { label: 'Completed', amount: completed.length, detail: 'Across all project history', icon: CheckCircle2, tone: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
      onClick: () => navigateWithFilter('completed') },
  ];

  function openStage(stage: LifecycleStage) {
    if (stage === 'locked') navigateWithFilter('overall_queue', { stage });
    else navigateWithFilter(getProjectStageNav(stage));
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-4 sm:space-y-5">
      <section className="operations-dashboard-hero relative isolate overflow-hidden rounded-[1.35rem] border border-[#183b50] text-white shadow-sm">
        <div aria-hidden="true" className="operations-dashboard-art pointer-events-none absolute inset-y-0 right-0 -z-10 w-full sm:w-[64%]" />
        <div className="max-w-xl px-5 py-6 sm:px-8 sm:py-8 xl:px-9">
          <time dateTime={todayIso} className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/8 px-2.5 py-1 text-xs font-semibold text-[#b9d7e6]">
            <CalendarDays size={13} aria-hidden="true" />{formatLongDate(todayIso)}
          </time>
          <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight sm:text-[2.65rem] sm:leading-tight">Operations overview</h1>
          <p className="mt-2 text-sm text-[#bbd4e2] sm:text-base">
            {approaching === 0 ? 'No stage deadlines in the next seven days.' : approaching + (approaching === 1 ? ' stage deadline' : ' stage deadlines') + ' in the next seven days.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => navigateWithFilter('overall_queue')}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand-light-blue px-3.5 text-sm font-extrabold text-[#061d2a] transition-colors hover:bg-[#a1e2ff] focus-visible:outline-brand-light-blue">
              Open project queue <ArrowRight size={16} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => navigateWithFilter('timeline')}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/25 bg-[#112d3d]/65 px-3.5 text-sm font-bold text-white transition-colors hover:bg-white/15 focus-visible:outline-brand-light-blue">
              View timeline
            </button>
          </div>
        </div>
      </section>

      <section aria-label="Project summary" className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4">
        {metrics.map(({ label, amount, detail, icon: Icon, tone, onClick }) => (
          <button key={label} type="button" onClick={onClick}
            className={panel + ' group relative w-full p-3.5 text-left transition-colors hover:border-brand-blue dark:hover:border-brand-dark-blue sm:p-4'}>
            <div className="flex items-start justify-between gap-1">
              <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${tone}`}><Icon size={17} aria-hidden="true" /></span>
              <ArrowUpRight aria-hidden="true" className="size-4 text-slate-400 group-hover:text-brand-dark-blue dark:group-hover:text-brand-light-blue" />
            </div>
            <p className="mt-2.5 text-xs font-bold text-slate-600 dark:text-slate-300">{label}</p>
            <p className="mt-0.5 font-display text-3xl leading-tight font-extrabold tracking-tight tabular-nums">{amount}</p>
            <p className="mt-1 text-[11px] font-medium text-slate-500">{detail}</p>
          </button>
        ))}
      </section>

      <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <section aria-labelledby="project-pipeline-title" className={panel + ' flex flex-col p-4 sm:p-5'}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="project-pipeline-title" className="font-display text-lg font-extrabold tracking-tight">Project pipeline</h2>
              <p className="mt-1 text-xs text-slate-500">{scopedProjects.length} {scopedProjects.length === 1 ? 'project' : 'projects'} by current stage</p>
            </div>
            <div role="group" aria-label="Pipeline scope" className="flex gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-950">
              <FilterButton selected={pipeline === 'all'} onClick={() => setPipeline('all')}>All stages</FilterButton>
              <FilterButton selected={pipeline === 'open'} onClick={() => setPipeline('open')}>Open only</FilterButton>
            </div>
          </div>
          <div className="relative mt-5 flex min-h-48 flex-1">
            <div aria-hidden="true" className="absolute inset-x-0 top-2 bottom-11 flex flex-col justify-between">
              {[0, 1, 2, 3].map((line) => <div key={line} className="border-t border-dashed border-slate-200 dark:border-slate-800" />)}
            </div>
            <ul className="relative grid flex-1 gap-0.5 sm:gap-1.5" style={{ gridTemplateColumns: `repeat(${pipelineStages.length}, minmax(0, 1fr))` }}>
              {pipelineStages.map(({ id, label, compact, color, icon: Icon, count }) => (
                <li key={id} className="min-w-0">
                  <button type="button" onClick={() => openStage(id)} aria-label={label + ', ' + count + (count === 1 ? ' project' : ' projects')} title={label}
                    className="group flex h-full w-full flex-col items-center rounded-lg px-0.5 transition-colors hover:bg-blue-50/80 dark:hover:bg-blue-950/75 sm:px-1.5">
                    <span aria-hidden="true" className="flex min-h-36 w-full flex-1 flex-col items-center justify-end">
                      <strong className="mb-1 font-display text-sm tabular-nums">{count}</strong>
                      <span className="min-h-0.5 w-[58%] max-w-12 rounded-t-[5px] opacity-85 transition-opacity group-hover:opacity-100"
                        style={{ height: count ? (count / largestStage * 82) + '%' : 2, backgroundColor: count ? color : 'var(--color-slate-300)' }} />
                    </span>
                    <span className="flex min-h-11 max-w-full flex-col items-center justify-center gap-1 text-[10px] leading-none font-bold text-slate-600 dark:text-slate-300 sm:text-[11px]">
                      <Icon size={13} aria-hidden="true" style={{ color: id === 'development' ? 'var(--color-brand-dark-blue)' : color }} />{compact}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="delivery-schedule-title" className={panel + ' p-4 sm:p-5'}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="delivery-schedule-title" className="font-display text-lg font-extrabold tracking-tight">Upcoming deadlines</h2>
              <p className="mt-1 text-xs text-slate-500">{upcoming.length} scheduled {upcoming.length === 1 ? 'stage finish' : 'stage finishes'}</p>
            </div>
            <div role="group" aria-label="Deadline window" className="flex gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-950">
              {([7, 14, 30] as const).map((window) =>
                <FilterButton key={window} selected={days === window} onClick={() => setDays(window)}>{window + ' days'}</FilterButton>)}
            </div>
          </div>
          <div className="mt-3">
            {upcoming.length ? <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {upcoming.slice(0, 4).map(({ project, date }) => {
                const offset = differenceInCalendarDays(parseISO(date), today);
                return <li key={project.id}>
                  <button type="button" onClick={() => openProjectDrawer(project.id)} className="group flex w-full items-center gap-2.5 rounded-lg px-1 py-2 text-left hover:bg-blue-50/70 dark:hover:bg-blue-950/65">
                    <time dateTime={date} className="grid h-10 w-10 shrink-0 place-content-center rounded-lg bg-blue-50 text-center text-brand-link dark:bg-blue-950 dark:text-brand-light-blue">
                      <span className="text-[9px] leading-none font-bold uppercase">{format(parseISO(date), 'MMM')}</span>
                      <span className="mt-0.5 font-display text-sm leading-none font-extrabold">{format(parseISO(date), 'd')}</span>
                    </time>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold">{project.name}</span>
                      <span className="block truncate text-xs text-slate-500">{STAGE_META[project.currentStage].label} · {project.clientName}</span>
                    </span>
                    <span className="shrink-0 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      {offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : 'In ' + offset + ' days'}
                    </span>
                    <ChevronRight size={15} aria-hidden="true" className="hidden shrink-0 text-slate-400 group-hover:text-brand-dark-blue sm:block" />
                  </button>
                </li>;
              })}
            </ul> : <EmptyState>No stage deadlines in this date range.</EmptyState>}
          </div>
          {upcoming.length > 4 && <div className="mt-1 border-t border-slate-100 dark:border-slate-800">
            <SectionLink onClick={() => navigateWithFilter('timeline')}>Open full timeline</SectionLink>
          </div>}
        </section>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <section aria-labelledby="attention-title" className={panel + ' p-4 sm:p-5'}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2 id="attention-title" className="font-display text-lg font-extrabold tracking-tight">Needs attention</h2>
            <div role="group" aria-label="Attention filter" className="flex gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-950">
              <FilterButton selected={attention === 'overdue'} onClick={() => setAttention('overdue')}>{'Overdue · ' + overdue.length}</FilterButton>
              <FilterButton selected={attention === 'unassigned'} onClick={() => setAttention('unassigned')}>{'Unassigned · ' + unassigned.length}</FilterButton>
            </div>
          </div>
          <div className="mt-3">
            {exceptions.length ? <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {exceptions.slice(0, 4).map(({ project }) => <li key={project.id}>
                <button type="button" onClick={() => openProjectDrawer(project.id)} className="group flex w-full items-center gap-2.5 rounded-lg px-1 py-2.5 text-left hover:bg-blue-50/70 dark:hover:bg-blue-950/65">
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{project.name}</span>
                    <span className="block truncate text-xs text-slate-500">{project.clientName}</span></span>
                  <span className="hidden sm:inline-flex"><StageBadge stage={project.currentStage} /></span>
                  <PriorityBadge priority={project.priority} />
                  <ChevronRight size={15} aria-hidden="true" className="shrink-0 text-slate-400 group-hover:text-brand-dark-blue" />
                </button>
              </li>)}
            </ul> : <EmptyState>{attention === 'overdue' ? 'No projects are overdue.' : 'No projects are waiting for an owner.'}</EmptyState>}
          </div>
          {exceptions.length > 0 && <div className="mt-1 border-t border-slate-100 dark:border-slate-800">
            <SectionLink onClick={() => navigateWithFilter('overall_queue', attention === 'overdue' ? { quickRange: 'overdue' } : { unassignedOnly: true })}>
              {attention === 'overdue' ? 'View overdue projects' : 'View unassigned projects'}
            </SectionLink>
          </div>}
        </section>

        <section aria-labelledby="capacity-title" className={panel + ' p-4 sm:p-5'}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><h2 id="capacity-title" className="flex items-center gap-2 font-display text-lg font-extrabold tracking-tight">
              <UsersRound size={17} aria-hidden="true" className="text-brand-dark-blue" /> Team capacity</h2>
              <p className="mt-1 text-xs text-slate-500">{activeTeam.length} active delivery team {activeTeam.length === 1 ? 'member' : 'members'}</p>
            </div>
            <SectionLink onClick={() => navigateWithFilter('capacity')}>Capacity forecast</SectionLink>
          </div>
          <div aria-hidden="true" className="my-3.5 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            {capacity.filter(({ count }) => count > 0).map(({ label, color, count }) => <span key={label} style={{ flex: count, backgroundColor: color }} />)}
          </div>
          <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {capacity.map(({ label, count, color }) => <div key={label} className="min-w-0">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />{label}
              </dt>
              <dd className="mt-0.5 font-display text-lg font-extrabold tabular-nums">{count}</dd>
            </div>)}
          </dl>
          <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <h3 className="flex items-center gap-1.5 text-sm font-bold"><Wrench size={15} aria-hidden="true" className="text-brand-dark-orange" /> Maintenance alerts</h3>
              <SectionLink onClick={() => navigateWithFilter('maintenance')}>Maintenance center</SectionLink>
            </div>
            {maintenance.length ? <ul className="mt-1 space-y-1">
              {maintenance.slice(0, 2).map((notice) => <li key={notice.id}>
                <button type="button" onClick={() => openProjectDrawer(notice.projectId)} className="flex w-full items-center gap-2 rounded-lg bg-amber-50/65 px-2.5 py-2 text-left hover:bg-amber-50 dark:bg-slate-950 dark:hover:bg-slate-800">
                  <span className="min-w-0 flex-1 truncate text-xs font-bold">{notice.projectName}</span>
                  <time dateTime={notice.date} className="shrink-0 text-[11px] font-bold text-amber-700 dark:text-amber-300">{formatShortDate(notice.date)}</time>
                </button>
              </li>)}
            </ul> : <p className="mt-1 text-xs text-slate-500">No upcoming maintenance expirations.</p>}
          </div>
        </section>
      </div>
    </div>
  );
}
