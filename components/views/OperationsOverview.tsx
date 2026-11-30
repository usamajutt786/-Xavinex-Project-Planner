import type { ReactNode } from 'react';
import { ArrowUpRight, type LucideIcon } from 'lucide-react';
import { PRIORITY_META, STAGE_META } from '../../lib/theme-helpers';
import type { LifecycleStage, PriorityLevel, Project, ProjectForecastSummary } from '../../lib/types';

export const PANEL = 'rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900';
export const FIELD = 'min-h-9 min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950 sm:text-sm';
export const ACTION = 'inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors';
export const SECONDARY = `${ACTION} border border-slate-200 bg-white hover:border-brand-blue hover:text-brand-link dark:border-slate-700 dark:bg-slate-900 dark:hover:text-brand-light-blue`;
export const PROJECT_LINK = 'inline-flex min-w-0 items-center gap-1.5 text-left font-semibold leading-snug hover:text-brand-link dark:hover:text-brand-light-blue';

const TONES = {
  blue: { dot: 'bg-brand-blue', badge: 'bg-blue-50 text-brand-link dark:bg-blue-950 dark:text-brand-light-blue' },
  softBlue: { dot: 'bg-brand-dark-blue/65', badge: 'bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300' },
  orange: { dot: 'bg-brand-orange', badge: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300' },
  red: { dot: 'bg-error', badge: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300' },
  green: { dot: 'bg-success', badge: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' },
  slate: { dot: 'bg-slate-400', badge: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' },
} as const;

export type Tone = keyof typeof TONES;
export type BreakdownItem = { label: string; count: number; tone: Tone };

export function StatusBadge({ children, tone }: { children: ReactNode; tone: Tone }) {
  return (
    <span className={`inline-flex w-fit max-w-full items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold ${TONES[tone].badge}`}>
      <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${TONES[tone].dot}`} />
      {children}
    </span>
  );
}

export function StageBadge({ stage }: { stage: LifecycleStage }) {
  const meta = STAGE_META[stage];
  return (
    <span className={`inline-flex w-fit max-w-full items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold ${meta.surface} ${meta.text}`}>
      <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}

export function getProjectStatus(project: Project, forecast?: ProjectForecastSummary): { label: string; tone: Tone } {
  const assignments = forecast?.currentStageAssignments ?? [];
  if (project.overallStatus === 'archived') return { label: 'Archived', tone: 'slate' };
  if (project.currentStage === 'completed') return { label: 'Completed', tone: 'green' };
  if (forecast?.isOverdue) return { label: 'Overdue', tone: 'red' };
  if (project.overallStatus === 'paused' || forecast?.activeMaintenance?.onHold && project.currentStage === 'maintenance' ||
      (assignments.length > 0 && assignments.every((assignment) => assignment.status === 'paused'))) {
    return { label: 'On hold', tone: 'slate' };
  }
  if (forecast?.isUnassigned || project.currentStage === 'locked') return { label: 'Unassigned', tone: 'orange' };
  if (assignments.some((assignment) => assignment.status === 'in_progress') || project.currentStage === 'maintenance') {
    return { label: 'In progress', tone: 'blue' };
  }
  if (assignments.length && assignments.every((assignment) => assignment.status === 'ready_for_next')) {
    return { label: 'Ready for next stage', tone: 'orange' };
  }
  if (assignments.some((assignment) => assignment.status === 'queued')) {
    return { label: 'Queued', tone: 'softBlue' };
  }
  return { label: 'Active', tone: 'blue' };
}

const PRIORITY_TONE = { urgent: 'red', high: 'orange', medium: 'blue', low: 'slate' } as const;

export function PriorityBadge({ priority }: { priority: PriorityLevel }) {
  return <StatusBadge tone={PRIORITY_TONE[priority]}>{PRIORITY_META[priority].label}</StatusBadge>;
}

export function PrioritySelect({ name, priority, onChange }: { name: string; priority: PriorityLevel; onChange: (priority: PriorityLevel) => void }) {
  return (
    <select
      aria-label={`Priority for ${name}`}
      value={priority}
      onChange={(event) => onChange(event.target.value as PriorityLevel)}
      className={`min-h-8 max-w-full rounded-lg px-2 text-xs ${TONES[PRIORITY_TONE[priority]].badge}`}
    >
      {(Object.keys(PRIORITY_META) as PriorityLevel[]).map((value) => <option key={value} value={value}>{PRIORITY_META[value].label}</option>)}
    </select>
  );
}

export function Spotlight({
  icon: Icon, label, title, details, date, onOpen, warm = false,
}: {
  icon: LucideIcon;
  label: string;
  title: string;
  details?: ReactNode;
  date?: { label: string; value: string; caption?: string };
  onOpen?: () => void;
  warm?: boolean;
}) {
  return (
    <section aria-label={label} className={`relative isolate flex min-w-0 flex-col justify-center overflow-hidden rounded-2xl border bg-linear-to-br p-4 sm:p-5 ${
      warm ? 'border-amber-200 from-amber-50 via-white to-brand-soft-orange/20 dark:border-amber-900 dark:from-amber-950 dark:via-slate-900 dark:to-amber-950'
        : 'border-blue-200 from-blue-50 via-white to-brand-light-blue/20 dark:border-blue-900 dark:from-blue-950 dark:via-slate-900 dark:to-blue-950'
    }`}>
      <div aria-hidden="true" className={`pointer-events-none absolute -right-18 -top-26 -z-10 hidden size-60 rounded-full border-[26px] sm:block ${warm ? 'border-brand-orange/10' : 'border-brand-blue/10'}`} />
      <h2 className={`flex w-fit items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-bold ${warm ? TONES.orange.badge : TONES.blue.badge}`}>
        <Icon aria-hidden="true" className="size-4" /> {label}
      </h2>
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-44">
          {onOpen ? (
            <button type="button" onClick={onOpen} className={`${PROJECT_LINK} font-display text-xl font-bold tracking-tight sm:text-2xl`}>
              <span className="wrap-anywhere">{title}</span><ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-brand-link dark:text-brand-light-blue" />
            </button>
          ) : <p className="font-display text-lg font-bold sm:text-xl">{title}</p>}
          {details && <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300">{details}</div>}
        </div>
        {date && (
          <div className={`rounded-xl border bg-white/80 px-3 py-2 dark:bg-slate-900/80 ${warm ? 'border-amber-200 dark:border-amber-900' : 'border-blue-200 dark:border-blue-900'}`}>
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{date.label}</p>
            <p className="font-display text-lg font-bold tabular-nums">{date.value}</p>
            {date.caption && <p className="text-xs text-slate-500 dark:text-slate-400">{date.caption}</p>}
          </div>
        )}
      </div>
    </section>
  );
}

export function Breakdown({ title, total, items, footer }: { title: string; total: string; items: BreakdownItem[]; footer?: ReactNode }) {
  return (
    <section aria-label={title} className={`${PANEL} min-w-0 p-4 sm:p-5`}>
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        <h2 className="font-display text-sm font-bold">{title}</h2>
        <span className="text-xs text-slate-500 dark:text-slate-400">{total}</span>
      </div>
      <div aria-hidden="true" className="my-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        {items.filter(({ count }) => count > 0).map(({ label, count, tone }) => (
          <span key={label} className={TONES[tone].dot} style={{ flex: count }} />
        ))}
      </div>
      <dl className="flex flex-wrap gap-x-4 gap-y-2">
        {items.map(({ label, count, tone }) => (
          <div key={label} className="min-w-0">
            <dt className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400"><span aria-hidden="true" className={`size-2 rounded-full ${TONES[tone].dot}`} />{label}</dt>
            <dd className="mt-0.5 font-display text-lg font-bold tabular-nums">{count}</dd>
          </div>
        ))}
      </dl>
      {footer && <div className="mt-3 border-t border-slate-200 pt-2.5 text-xs dark:border-slate-800">{footer}</div>}
    </section>
  );
}
