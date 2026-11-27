import type {
  AssignmentStatus,
  EmployeeAvailabilityStatus,
  EmployeeCategory,
  LifecycleStage,
  MaintenanceStatus,
  PriorityLevel,
} from './types';

export const STAGE_META: Record<
  LifecycleStage,
  {
    label: string;
    shortLabel: string;
    dot: string;
    text: string;
    surface: string;
    border: string;
    bar: string;
    hex: string;
  }
> = {
  locked: {
    label: 'Project Locked',
    shortLabel: 'Locked',
    dot: 'bg-slate-500',
    text: 'text-slate-700 dark:text-slate-300',
    surface: 'bg-slate-100/80 dark:bg-slate-800/70',
    border: 'border-slate-200 dark:border-slate-700',
    bar: 'bg-slate-500',
    hex: '#6B7780',
  },
  designing: {
    label: 'Designing',
    shortLabel: 'Designing',
    dot: 'bg-brand-orange',
    text: 'text-purple-700 dark:text-purple-300',
    surface: 'bg-purple-50/70 dark:bg-purple-950/35',
    border: 'border-purple-200 dark:border-purple-900/60',
    bar: 'bg-brand-orange',
    hex: '#FF9966',
  },
  development: {
    label: 'Development',
    shortLabel: 'Dev',
    dot: 'bg-brand-blue',
    text: 'text-blue-700 dark:text-blue-300',
    surface: 'bg-blue-50/70 dark:bg-blue-950/35',
    border: 'border-blue-200 dark:border-blue-900/60',
    bar: 'bg-brand-blue',
    hex: '#00AEEF',
  },
  qa: {
    label: 'QA & Testing',
    shortLabel: 'QA',
    dot: 'bg-brand-light-orange',
    text: 'text-amber-700 dark:text-amber-300',
    surface: 'bg-amber-50/70 dark:bg-amber-950/35',
    border: 'border-amber-200 dark:border-amber-900/60',
    bar: 'bg-brand-light-orange',
    hex: '#FF9933',
  },
  maintenance: {
    label: 'Maintenance',
    shortLabel: 'Maintenance',
    dot: 'bg-brand-dark-blue',
    text: 'text-teal-700 dark:text-teal-300',
    surface: 'bg-teal-50/70 dark:bg-teal-950/35',
    border: 'border-teal-200 dark:border-teal-900/60',
    bar: 'bg-brand-dark-blue',
    hex: '#66CCFF',
  },
  completed: {
    label: 'Completed',
    shortLabel: 'Completed',
    dot: 'bg-success',
    text: 'text-emerald-700 dark:text-emerald-300',
    surface: 'bg-emerald-50/70 dark:bg-emerald-950/35',
    border: 'border-emerald-200 dark:border-emerald-900/60',
    bar: 'bg-success',
    hex: '#22C55E',
  },
};

export const STAGE_ORDER: LifecycleStage[] = [
  'locked',
  'designing',
  'development',
  'qa',
  'maintenance',
  'completed',
];

export const CATEGORY_META: Record<
  EmployeeCategory,
  { label: string; singularLabel: string }
> = {
  designers: { label: 'Designers', singularLabel: 'Designer' },
  developers: { label: 'Developers', singularLabel: 'Developer' },
  qa: { label: 'QA Team', singularLabel: 'QA Employee' },
};

export const PRIORITY_META: Record<
  PriorityLevel,
  { label: string; textClass: string; weight: number }
> = {
  urgent: {
    label: 'Urgent',
    textClass: 'text-red-600 dark:text-red-400 font-semibold',
    weight: 4,
  },
  high: {
    label: 'High',
    textClass: 'text-amber-600 dark:text-amber-400 font-semibold',
    weight: 3,
  },
  medium: {
    label: 'Medium',
    textClass: 'text-blue-600 dark:text-blue-400 font-medium',
    weight: 2,
  },
  low: {
    label: 'Low',
    textClass: 'text-slate-500 dark:text-slate-400 font-medium',
    weight: 1,
  },
};

export const AVAILABILITY_META: Record<
  EmployeeAvailabilityStatus,
  { label: string; textClass: string; dotClass: string }
> = {
  available: {
    label: 'Available',
    textClass: 'text-emerald-600 dark:text-emerald-400 font-medium',
    dotClass: 'bg-emerald-600',
  },
  busy: {
    label: 'Busy',
    textClass: 'text-blue-600 dark:text-blue-400 font-medium',
    dotClass: 'bg-blue-600',
  },
  overloaded: {
    label: 'Over Capacity',
    textClass: 'text-red-600 dark:text-red-400 font-semibold',
    dotClass: 'bg-red-600',
  },
  on_leave: {
    label: 'On Leave',
    textClass: 'text-amber-600 dark:text-amber-400 font-medium',
    dotClass: 'bg-amber-500',
  },
  inactive: {
    label: 'Inactive',
    textClass: 'text-slate-400 dark:text-slate-500 font-medium',
    dotClass: 'bg-slate-400',
  },
};

export const ASSIGNMENT_STATUS_LABEL: Record<AssignmentStatus, string> = {
  queued: 'Queued',
  in_progress: 'In Progress',
  paused: 'Paused',
  ready_for_next: 'Ready for Next Stage',
  completed: 'Completed',
};

export const MAINTENANCE_STATUS_META: Record<
  MaintenanceStatus,
  { label: string; textClass: string; dotClass: string }
> = {
  active: {
    label: 'Active Maintenance',
    textClass: 'text-teal-600 dark:text-teal-400 font-medium',
    dotClass: 'bg-teal-600',
  },
  expiring_soon: {
    label: 'Expiring Soon',
    textClass: 'text-amber-600 dark:text-amber-400 font-semibold',
    dotClass: 'bg-amber-500',
  },
  expired: {
    label: 'Expired',
    textClass: 'text-red-600 dark:text-red-400 font-semibold',
    dotClass: 'bg-red-600',
  },
  extended: {
    label: 'Extended',
    textClass: 'text-indigo-600 dark:text-indigo-400 font-medium',
    dotClass: 'bg-indigo-600',
  },
  completed: {
    label: 'Completed',
    textClass: 'text-emerald-600 dark:text-emerald-400 font-medium',
    dotClass: 'bg-emerald-600',
  },
};

export function formatShortDate(isoDate: string | undefined): string {
  if (!isoDate) return '—';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  return `${d} ${months[m] || parts[1]}`;
}

export function formatLongDate(isoDate: string | undefined): string {
  if (!isoDate) return '—';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const months = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  return `${d} ${months[m] || parts[1]} ${parts[0]}`;
}

export function formatHoursAsDuration(hours: number, hoursPerDay = 8): string {
  if (!Number.isFinite(hours) || hours <= 0) return '0h';
  if (hours < hoursPerDay) return `${Math.round(hours * 10) / 10}h`;
  const days = hours / hoursPerDay;
  const roundedDays = Math.round(days * 10) / 10;
  return `${roundedDays}d (${Math.round(hours)}h)`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
