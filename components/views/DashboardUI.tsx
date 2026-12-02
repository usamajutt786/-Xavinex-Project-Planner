import { ArrowUpRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { PANEL } from './OperationsOverview';

export const dashboardPanel = `${PANEL} min-w-0 shadow-xs`;
export const dashboardTitle = 'font-display text-lg font-extrabold tracking-tight sm:text-xl';
export const segmentedControl = 'inline-flex max-w-full flex-wrap gap-0.5 rounded-lg bg-slate-100 p-1 dark:bg-slate-950';

export function DashboardLink({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="inline-flex min-h-8 items-center gap-1 text-xs font-bold text-brand-link hover:underline dark:text-brand-light-blue">
    {children}<ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0" />
  </button>;
}

export function DashboardToggle({ children, pressed, onClick }: { children: ReactNode; pressed: boolean; onClick: () => void }) {
  return <button type="button" aria-pressed={pressed} onClick={onClick}
    className={`min-h-8 rounded-md px-2.5 text-xs font-bold transition-colors ${pressed
      ? 'bg-white text-brand-link shadow-xs dark:bg-slate-800 dark:text-brand-light-blue'
      : 'text-slate-600 hover:text-brand-link dark:text-slate-300 dark:hover:text-white'}`}>
    {children}
  </button>;
}

export function DashboardEmpty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl bg-slate-50 px-4 py-5 text-sm text-slate-600 dark:bg-slate-950/60 dark:text-slate-300">{children}</p>;
}
