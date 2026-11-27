import { addDays, format, parseISO } from 'date-fns';
import { ClipboardList, Code2, Palette, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { isWorkingDate, nextWorkingDate } from '../../lib/scheduling-engine';
import { AVAILABILITY_META, formatShortDate } from '../../lib/theme-helpers';
import type { Employee, EmployeeAvailabilityStatus, EmployeeCategory, EmployeeScheduleSummary, Holiday } from '../../lib/types';

export const panel = 'rounded-2xl border border-slate-200/90 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900';
export const field = 'min-h-9 max-w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200';
export const secondaryButton = `${field} inline-flex items-center justify-center gap-1.5 hover:border-brand-blue hover:text-brand-link dark:hover:text-brand-light-blue`;
export const departments: EmployeeCategory[] = ['designers', 'developers', 'qa'];
export const departmentStyle: Record<EmployeeCategory, { icon: LucideIcon; tone: string }> = {
  designers: { icon: Palette, tone: 'bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300' },
  developers: { icon: Code2, tone: 'bg-blue-50 text-brand-link dark:bg-blue-950 dark:text-brand-light-blue' },
  qa: { icon: ClipboardList, tone: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300' },
};

export const staffTones: Record<EmployeeAvailabilityStatus, string> = {
  available: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  busy: 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
  overloaded: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300',
  on_leave: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  inactive: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
};

export function StaffStatus({ status, label }: { status: EmployeeAvailabilityStatus; label?: string }) {
  return (
    <span className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap ${staffTones[status]}`}>
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      {label ?? AVAILABILITY_META[status].label}
    </span>
  );
}

export function StaffAvatar({ employee, className = '' }: { employee: Employee; className?: string }) {
  return (
    <span aria-hidden="true" className={`flex size-9 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold ${departmentStyle[employee.category].tone} ${className}`}>
      {employee.initials}
    </span>
  );
}

export function PlanningBanner({ icon: Icon, title, description, children }: {
  icon: LucideIcon;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <section className="dashboard-hero relative isolate overflow-hidden rounded-2xl border border-blue-200 px-4 py-5 sm:px-6 dark:border-blue-900">
      <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-40 -z-10 size-72 rounded-full border-[26px] border-brand-blue/10" />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white text-brand-link shadow-sm dark:bg-slate-900 dark:text-brand-light-blue"><Icon aria-hidden="true" className="size-5" /></span>
          <div>
            <h2 className="text-lg font-extrabold tracking-tight sm:text-xl">{title}</h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 sm:text-sm">{description}</p>
          </div>
        </div>
        {children}
      </div>
    </section>
  );
}

export function nextOpenDate(employee: Employee, busyUntil: string | undefined, today: string, holidays: Holiday[], defaultWorkingDays: number[]) {
  if (!employee.active) return undefined;
  const afterQueue = busyUntil && busyUntil >= today
    ? format(addDays(parseISO(busyUntil), 1), 'yyyy-MM-dd')
    : today;
  const earliest = employee.availabilityDate && employee.availabilityDate > afterQueue ? employee.availabilityDate : afterQueue;
  const workingDays = employee.workingDays?.length ? employee.workingDays : defaultWorkingDays;
  const date = nextWorkingDate(earliest, workingDays, holidays, employee.leaveDates);
  return isWorkingDate(date, workingDays, holidays, employee.leaveDates) ? date : undefined;
}

export function staffStatus(employee: Employee, summary: EmployeeScheduleSummary | undefined, today: string) {
  const status = summary?.status ?? (employee.active ? 'available' : 'inactive');
  const startsLater = employee.active && employee.availabilityDate && employee.availabilityDate > today;
  return startsLater
    ? { status: 'inactive' as const, label: `Starts ${formatShortDate(employee.availabilityDate)}` }
    : { status, label: AVAILABILITY_META[status].label };
}
