'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, ArrowUpRight, CalendarClock, ChevronDown, Code2, FolderKanban, Forward, Palette, Search, ShieldCheck, TriangleAlert, Users, Wrench } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { canAssign, stageDepartment } from '../../lib/employee-roles';
import { getWorkflowLane, getWorkflowRisk } from '../../lib/project-workflow';
import { AVAILABILITY_META, formatLongDate, formatShortDate, STAGE_META } from '../../lib/theme-helpers';
import type { EmployeeScheduleSummary, LifecycleStage, NavSection } from '../../lib/types';
import { ACTION, PANEL, PROJECT_LINK, StageBadge, StatusBadge, type Tone } from '../views/OperationsOverview';

export const WORKFLOW_STEPS = [
  { id: 'all_projects', label: 'Projects', compact: 'Projects', icon: FolderKanban, stage: 'locked' },
  { id: 'designing', label: 'Designing', compact: 'Design', icon: Palette, stage: 'designing' },
  { id: 'development', label: 'Development', compact: 'Dev', icon: Code2, stage: 'development' },
  { id: 'qa', label: 'QA & Testing', compact: 'QA', icon: ShieldCheck, stage: 'qa' },
  { id: 'maintenance', label: 'Maintenance', compact: 'Support', icon: Wrench, stage: 'maintenance' },
] as const;

export function getProjectStageNav(stage: LifecycleStage): NavSection {
  return stage === 'locked' ? 'all_projects' : stage;
}

const availabilityTones: Record<EmployeeScheduleSummary['status'], Tone> = {
  available: 'green', busy: 'blue', overloaded: 'red', on_leave: 'orange', inactive: 'slate',
};

export function WorkflowAvailability({ summary, today }: { summary?: EmployeeScheduleSummary; today: string }) {
  if (!summary) return <span>Availability pending</span>;
  if (summary.isAvailableToday) return <span className="font-semibold text-emerald-700 dark:text-emerald-300">Available today</span>;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <StatusBadge tone={summary.status === 'available' ? 'slate' : availabilityTones[summary.status]}>
        {summary.status === 'available' ? 'Unavailable today' : AVAILABILITY_META[summary.status].label}
      </StatusBadge>
      {summary.nextAvailableDate && <span className="text-slate-600 dark:text-slate-300">Next free <time className="font-semibold" dateTime={summary.nextAvailableDate} title={formatLongDate(summary.nextAvailableDate)}>{summary.nextAvailableDate === today ? 'today' : formatShortDate(summary.nextAvailableDate)}</time></span>}
    </div>
  );
}

function FocusTile({ icon: Icon, label, value, detail, expanded, onClick, tone }: {
  icon: typeof Users;
  label: string;
  value: string | number;
  detail: string;
  expanded?: boolean;
  onClick?: () => void;
  tone: 'blue' | 'orange' | 'green' | 'red';
}) {
  const iconColor = {
    blue: 'bg-blue-50 text-brand-link dark:bg-blue-950 dark:text-brand-light-blue',
    orange: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
    green: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
    red: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300',
  }[tone];
  const content = (
    <>
      <span className="flex items-center justify-between gap-1.5">
        <span className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <span className={`grid size-6 shrink-0 place-items-center rounded-lg sm:size-8 ${iconColor}`}><Icon aria-hidden="true" className="size-3.5 sm:size-4" /></span>
          <span className="text-xs font-semibold leading-tight text-slate-600 dark:text-slate-300">{label}</span>
        </span>
        {expanded !== undefined ? <ChevronDown aria-hidden="true" className={`hidden size-4 shrink-0 text-slate-400 transition-transform sm:block ${expanded ? 'rotate-180' : ''}`} /> :
          onClick && <ArrowUpRight aria-hidden="true" className="hidden size-4 shrink-0 text-slate-400 sm:block" />}
      </span>
      <span className="mt-2 block wrap-anywhere font-display text-lg leading-tight font-bold tracking-tight tabular-nums sm:text-xl">{value}</span>
      <span className="mt-1 block wrap-anywhere text-xs leading-snug text-slate-500 dark:text-slate-400">{detail}</span>
    </>
  );
  const style = `${PANEL} min-w-0 p-3 text-left sm:p-3.5 ${expanded ? 'ring-1 ring-brand-blue' : ''}`;
  return onClick
    ? <button type="button" aria-expanded={expanded} onClick={onClick} className={`${style} transition-colors hover:border-brand-blue dark:hover:border-brand-blue`}>{content}</button>
    : <div className={style}>{content}</div>;
}

export default function ProjectWorkflow({ children }: { children: ReactNode }) {
  const { activeNav, navigateWithFilter, state, schedule, todayIso, globalSearch, setGlobalSearch, openProjectDrawer, openEmployeeDrawer, transitionProjectStage, openMaintenanceModal } = useOperations();
  const active = WORKFLOW_STEPS.find(({ id }) => id === activeNav);
  const isPortfolio = activeNav === 'all_projects';
  const stage = active?.stage ?? 'locked';
  const [panel, setPanel] = useState<'risks' | 'handoffs' | 'team' | null>(null);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const nav = navRef.current;
    const selected = nav?.querySelector('[aria-current="page"]');
    if (!nav || !selected) return;
    const track = nav.getBoundingClientRect();
    const step = selected.getBoundingClientRect();
    if (step.left < track.left || step.right > track.right) nav.scrollLeft += step.left - track.left - 8;
  }, [activeNav]);

  const liveProjects = state.projects.filter(({ overallStatus, currentStage }) => overallStatus !== 'archived' && overallStatus !== 'completed' && currentStage !== 'completed');
  const stageCounts = new Map<LifecycleStage, number>();
  for (const project of liveProjects) stageCounts.set(project.currentStage, (stageCounts.get(project.currentStage) ?? 0) + 1);

  const scoped = liveProjects.filter(({ currentStage }) => isPortfolio || currentStage === stage).map((project) => {
    const forecast = schedule.projectForecasts[project.id];
    return {
      project, forecast,
      lane: getWorkflowLane(project, forecast),
      risk: getWorkflowRisk(project, forecast, todayIso, state.settings.maintenanceWarningDays),
    };
  });
  const finishes = scoped.flatMap(({ project, forecast, lane }) => {
    const coverage = project.currentStage === 'maintenance' ? forecast?.activeMaintenance : undefined;
    if (activeNav === 'maintenance' && (!coverage || coverage.status === 'completed' || lane === 'paused')) return [];
    if (activeNav !== 'maintenance' && (project.currentStage === 'maintenance' || (lane !== 'working' && lane !== 'queued'))) return [];
    const date = coverage?.endDate ?? (isPortfolio ? forecast?.forecastOverallDeliveryDate : forecast?.currentStageEndDate);
    return date && date >= todayIso ? [{ project, date }] : [];
  }).sort((a, b) => a.date.localeCompare(b.date));
  const next = finishes[0];
  const risks = scoped.flatMap(({ project, risk }) => risk ? [{ project, risk }] : []).sort((a, b) => {
    const severe = Number(b.risk.severity === 'red') - Number(a.risk.severity === 'red');
    return severe || (a.risk.date ?? '9999').localeCompare(b.risk.date ?? '9999');
  });
  const critical = risks.filter(({ risk }) => risk.severity === 'red').length;
  const ready = activeNav === 'maintenance' ? liveProjects.filter((project) => project.currentStage === 'qa' && getWorkflowLane(project, schedule.projectForecasts[project.id]) === 'handoff') :
    scoped.filter(({ lane }) => lane === 'handoff').map(({ project }) => project);
  const department = stage === 'locked' ? undefined : stage === 'maintenance' ? 'developers' : stageDepartment[stage];
  const team = state.employees
    .filter((employee) => employee.active && (!department || canAssign(employee, department)))
    .map((employee) => ({ employee, summary: schedule.employeeSummaries[employee.id] }))
    .sort((a, b) => Number(b.summary?.isAvailableToday ?? false) - Number(a.summary?.isAvailableToday ?? false) ||
      (a.summary?.nextAvailableDate ?? '9999').localeCompare(b.summary?.nextAvailableDate ?? '9999') || a.employee.name.localeCompare(b.employee.name));
  const available = team.filter(({ summary }) => summary?.isAvailableToday).length;
  const busy = team.filter(({ summary }) => summary?.status === 'busy' || summary?.status === 'overloaded').length;
  const other = team.length - available - busy;
  const toggle = (nextPanel: typeof panel) => setPanel((previous) => previous === nextPanel ? null : nextPanel);
  const title = isPortfolio ? 'Delivery pipeline' : active?.label;

  return (
    <div className="mx-auto max-w-[1440px] space-y-4 sm:space-y-5">
      <section aria-label="Workflow overview" className="overflow-hidden rounded-2xl border border-[#163d52] bg-[#0a2131] text-white shadow-sm">
        <div className="relative isolate flex flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6 sm:py-6">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_90%_15%,#00648980,transparent_58%)]" />
          <h2 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">{title}</h2>
          <div className="min-w-40 max-w-full flex-1 sm:max-w-60">
            <p className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs text-blue-200">
              <span><strong className="font-display text-xl text-white tabular-nums">{liveProjects.length}</strong> in the pipeline</span>
              <time dateTime={todayIso} title={formatLongDate(todayIso)}>{formatShortDate(todayIso)}</time>
            </p>
            <div aria-hidden="true" className="mt-2 flex h-1.5 gap-1 overflow-hidden rounded-full bg-white/10">
              {WORKFLOW_STEPS.filter(({ stage }) => stageCounts.get(stage)).map(({ stage }) => (
                <span key={stage} className={STAGE_META[stage].bar} style={{ flex: stageCounts.get(stage) }} />
              ))}
            </div>
          </div>
        </div>
        <nav ref={navRef} aria-label="Project workflow" className="grid grid-cols-5 overflow-x-auto border-t border-white/10 bg-[#081c2a]/60 sm:flex sm:px-3">
          {WORKFLOW_STEPS.map(({ id, label, compact, icon: Icon, stage }, index) => {
            const current = id === activeNav;
            const count = stageCounts.get(stage) ?? 0;
            const warm = stage === 'designing' || stage === 'qa';
            const countLabel = id === 'all_projects' ? 'in intake' : id === 'maintenance' ? 'in coverage' : 'in stage';
            return (
              <div key={id} className="flex min-w-0 flex-1 items-center sm:min-w-max">
                {index > 0 && <ArrowRight aria-hidden="true" className="hidden size-3 shrink-0 text-blue-200/45 sm:block" />}
                <button type="button" aria-current={current ? 'page' : undefined} aria-label={`${label}, ${count} ${countLabel}`} onClick={() => { if (!current) navigateWithFilter(id); }}
                  className={`flex min-h-15 flex-1 flex-col items-center justify-center gap-1 border-b-2 px-1 py-2 text-center transition-colors sm:flex-row sm:justify-start sm:gap-2.5 sm:px-2.5 sm:text-left lg:px-3.5 ${current ? 'border-brand-blue bg-white/10 text-white' : 'border-transparent text-blue-200 hover:bg-white/5 hover:text-white'}`}>
                  <span className={`grid size-6 shrink-0 place-items-center rounded-lg sm:size-8 ${warm ? 'bg-brand-orange/15 text-brand-soft-orange' : 'bg-brand-blue/15 text-brand-light-blue'}`}><Icon aria-hidden="true" className="size-3.5 sm:size-4" /></span>
                  <span className="text-[11px] leading-tight sm:text-xs">
                    <span className="block font-bold"><span className="sm:hidden">{compact}</span><span className="hidden text-sm sm:inline">{label}</span></span>
                    <span className="block text-blue-200 sm:mt-0.5">{count}<span className="hidden sm:inline"> {countLabel}</span></span>
                  </span>
                </button>
              </div>
            );
          })}
        </nav>
      </section>

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 sm:gap-3">
        <FocusTile icon={CalendarClock} label={activeNav === 'maintenance' ? 'Next coverage end' : isPortfolio ? 'Next delivery' : 'Next stage finish'}
          value={next ? next.date === todayIso ? 'Today' : formatShortDate(next.date) : 'Unscheduled'}
          detail={next?.project.name ?? (activeNav === 'maintenance' ? 'No upcoming coverage end' : 'No upcoming scheduled finish')}
          tone="blue" onClick={next ? () => openProjectDrawer(next.project.id) : undefined} />
        <FocusTile icon={TriangleAlert} label="Deadline watch" value={risks.length}
          detail={risks.length ? `${critical} overdue or forecast late · ${risks.length - critical} warnings` : 'No deadline flags'}
          tone={critical ? 'red' : 'orange'} expanded={panel === 'risks'} onClick={() => toggle('risks')} />
        <FocusTile icon={Forward} label={activeNav === 'maintenance' ? 'Ready from QA' : 'Ready for handoff'} value={ready.length}
          detail={ready.length ? ready[0].name : 'No handoffs ready'}
          tone="blue" expanded={panel === 'handoffs'} onClick={() => toggle('handoffs')} />
        <FocusTile icon={Users} label="Team availability" value={`${available} available`}
          detail={`${busy} busy${other ? ` · ${other} unavailable` : ''}`}
          tone="green" expanded={panel === 'team'} onClick={() => toggle('team')} />
      </div>

      {panel && (
        <section aria-label={panel === 'team' ? 'Team availability' : panel === 'risks' ? 'Deadline watch' : 'Ready for handoff'} className={PANEL}>
          {panel === 'team' && (team.length ? (
            <ul className="grid gap-x-4 divide-y divide-slate-100 px-3 sm:grid-cols-2 dark:divide-slate-800">
              {team.map(({ employee, summary }) => (
                <li key={employee.id} className="flex min-w-0 items-start gap-2.5 py-3">
                  <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-blue-50 text-xs font-bold text-brand-link dark:bg-blue-950 dark:text-brand-light-blue">{employee.initials}</span>
                  <div className="min-w-0 space-y-1 text-xs">
                    <button type="button" onClick={() => openEmployeeDrawer(employee.id)} className={`${PROJECT_LINK} text-sm`}><span className="wrap-anywhere">{employee.name}</span><ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-slate-400" /></button>
                    <WorkflowAvailability summary={summary} today={todayIso} />
                    {summary && <p className="wrap-anywhere text-slate-500 dark:text-slate-400">{summary.currentProjectNames.join(', ') || 'No active project'} · {summary.queuedAssignments.length} queued{summary.weeklyMaintenanceHoursReserved > 0 ? ` · ${summary.weeklyMaintenanceHoursReserved}h/week reserved` : ''}</p>}
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="p-4 text-sm text-slate-500 dark:text-slate-400">No active staff in this view.</p>)}
          {panel === 'risks' && (risks.length ? (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {risks.map(({ project, risk }) => (
                <li key={project.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                  <button type="button" className={`${PROJECT_LINK} text-sm`} onClick={() => openProjectDrawer(project.id)}><span className="wrap-anywhere">{project.name}</span><ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-slate-400" /></button>
                  <div className="flex flex-wrap items-center gap-2">
                    {isPortfolio && <StageBadge stage={project.currentStage} />}
                    <StatusBadge tone={risk.severity}>{risk.label}</StatusBadge>{risk.date && <time title={formatLongDate(risk.date)} dateTime={risk.date}>{formatShortDate(risk.date)}</time>}
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="p-4 text-sm text-slate-500 dark:text-slate-400">No overdue items, forecast delays, or approaching deadlines in this view.</p>)}
          {panel === 'handoffs' && (ready.length ? (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {ready.map((project) => {
                const index = WORKFLOW_STEPS.findIndex(({ stage }) => stage === project.currentStage);
                const source = WORKFLOW_STEPS[index];
                const destination = WORKFLOW_STEPS[index + 1];
                return (
                  <li key={project.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                    <button type="button" className={`${PROJECT_LINK} text-sm`} onClick={() => openProjectDrawer(project.id)}><span className="wrap-anywhere">{project.name}</span><ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-slate-400" /></button>
                    {source && destination && <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">{source.label}<ArrowRight aria-hidden="true" className="size-3.5 text-brand-dark-blue" />{destination.label}</span>
                      <button type="button" onClick={() => destination.stage === 'maintenance' ? openMaintenanceModal(project.id) : transitionProjectStage(project.id, destination.stage)}
                        className={`${ACTION} action-primary`}>{destination.stage === 'maintenance' ? 'Start maintenance' : `Move to ${destination.label}`}</button>
                    </div>}
                  </li>
                );
              })}
            </ul>
          ) : <p className="p-4 text-sm text-slate-500 dark:text-slate-400">No stage work is marked ready for handoff in this view.</p>)}
        </section>
      )}
      <label className="relative block md:hidden">
        <span className="sr-only">Search workflow projects</span>
        <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
        <input type="search" value={globalSearch} onChange={(event) => setGlobalSearch(event.target.value)} placeholder="Search projects, clients, or assignees" className={`${PANEL} w-full py-2.5 pr-3 pl-9 text-sm`} />
      </label>
      {children}
    </div>
  );
}
