'use client';

import { canAssign, employeeRole } from '../../lib/employee-roles';

import { memo, useState } from 'react';
import { addDays, addMonths, endOfMonth, endOfWeek, format, parseISO } from 'date-fns';
import { Activity, ArrowRight, ArrowUpRight, CalendarClock, CheckCircle2, FlaskConical, Layers3, UsersRound } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { computeRecordReservedWeeklyHours, isWorkingDate, previewNewAssignment } from '../../lib/scheduling-engine';
import { CATEGORY_META, STAGE_META, formatHoursAsDuration, formatShortDate } from '../../lib/theme-helpers';
import type { CompanySettings, Employee, EmployeeAvailabilityStatus, EmployeeCategory, EmployeeScheduleSummary, OperationalStage } from '../../lib/types';
import { departments, departmentStyle, field, nextOpenDate, panel, StaffAvatar, StaffStatus } from './PlanningUI';

const horizons = [7, 14, 30] as const;
const stages: OperationalStage[] = ['designing', 'development', 'qa'];
const forecastTones = {
  open: 'bg-emerald-500',
  booked: 'bg-brand-blue',
  off: 'bg-slate-300 dark:bg-slate-700',
};
type ForecastState = keyof typeof forecastTones;
type RosterEntry = { employee: Employee; summary?: EmployeeScheduleSummary; nextOpen?: string };

function forecastOnDate({ employee, summary }: RosterEntry, date: string, settings: CompanySettings) {
  const workingDays = employee.workingDays?.length ? employee.workingDays : settings.workingDays;
  const assignments = (summary?.allAssignments ?? []).filter((assignment) =>
    assignment.status !== 'paused' && assignment.project.overallStatus !== 'paused'
    && assignment.computedStartDate <= date && assignment.computedEndDate >= date
  );
  const maintenance = (summary?.activeMaintenance ?? []).filter((record) => record.startDate <= date && record.endDate >= date);
  const reservedHours = maintenance.reduce((sum, record) => sum + computeRecordReservedWeeklyHours(record), 0);
  if (employee.availabilityDate && date < employee.availabilityDate) {
    return { state: 'off' as const, status: 'inactive' as const, label: 'Starts ' + formatShortDate(employee.availabilityDate), assignments, reservedHours, openHours: 0 };
  }
  if (employee.leaveDates.includes(date)) {
    return { state: 'off' as const, status: 'on_leave' as const, label: 'On leave', assignments, reservedHours, openHours: 0 };
  }
  if (!isWorkingDate(date, workingDays, settings.holidays, employee.leaveDates)) {
    return { state: 'off' as const, status: 'inactive' as const, label: 'Non-working day', assignments, reservedHours, openHours: 0 };
  }
  if (assignments.length) {
    return { state: 'booked' as const, status: 'busy' as const, label: 'Booked', assignments, reservedHours, openHours: 0 };
  }
  const dailyHours = employee.workingHoursPerDay > 0 ? employee.workingHoursPerDay : settings.defaultDailyWorkingHours;
  return {
    state: 'open' as const, status: 'available' as const, label: 'Open', assignments, reservedHours,
    openHours: Math.max(1, dailyHours - reservedHours / Math.max(1, workingDays.length)),
  };
}

function countForecast(entries: { state: ForecastState }[]) {
  const counts = { open: 0, booked: 0, off: 0 };
  for (const { state } of entries) counts[state]++;
  return counts;
}

function countLabel(counts: ReturnType<typeof countForecast>) {
  return counts.open + ' open, ' + counts.booked + ' booked, ' + counts.off + ' off schedule';
}

function ForecastLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
      {([{ state: 'open', label: 'Open' }, { state: 'booked', label: 'Booked' }, { state: 'off', label: 'Off schedule' }] as const).map(({ state, label }) => (
        <span key={state} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className={'size-2 rounded-sm ' + forecastTones[state]} />{label}</span>
      ))}
    </div>
  );
}

function ForecastChart({ days, rosterSize, selectedDate, onSelect }: {
  days: { iso: string; date: Date; counts: ReturnType<typeof countForecast> }[];
  rosterSize: number;
  selectedDate: string;
  onSelect: (iso: string) => void;
}) {
  return (
    <div role="region" aria-label="Daily staffing forecast" tabIndex={0} className="overflow-x-auto rounded-xl bg-slate-50 p-2 dark:bg-slate-950">
      <div className="grid gap-1" style={{ gridTemplateColumns: 'repeat(' + days.length + ', minmax(2.25rem, 1fr))' }}>
        {days.map(({ iso, date, counts }, index) => (
          <button type="button" key={iso} onClick={() => onSelect(iso)} aria-pressed={selectedDate === iso}
            title={format(date, 'EEE, d MMM') + ' · ' + countLabel(counts)}
            aria-label={(index === 0 ? 'Today, ' : '') + format(date, 'EEEE, d MMMM') + ', ' + countLabel(counts)}
            className={'group flex min-w-0 flex-col items-center rounded-lg border px-1 py-1.5 text-xs transition ' + (selectedDate === iso ? 'border-brand-dark-blue bg-blue-50 font-extrabold text-brand-link dark:bg-blue-950 dark:text-brand-light-blue' : 'border-transparent text-slate-600 hover:border-slate-300 dark:text-slate-300 dark:hover:border-slate-700')}>
            <span className="text-[10px]">{index === 0 ? 'Now' : format(date, 'EEE')}</span>
            <span className="my-2 flex h-24 w-3/4 max-w-9 flex-col-reverse overflow-hidden rounded border border-slate-200/70 bg-white dark:border-slate-800 dark:bg-slate-900" aria-hidden="true">
              {(['open', 'booked', 'off'] as ForecastState[]).map((state) => counts[state] > 0 && (
                <span key={state} className={forecastTones[state]} style={{ height: counts[state] / rosterSize * 100 + '%' }} />
              ))}
            </span>
            <span className="font-bold tabular-nums">{format(date, 'd')}</span>
            <span className="text-[10px]">{format(date, 'MMM')}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

const AssignmentScenario = memo(function AssignmentScenario() {
  const { state, schedule, todayIso, assignEmployee } = useOperations();
  const [stage, setStage] = useState<OperationalStage>('development');
  const [employeeId, setEmployeeId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [hours, setHours] = useState('40');
  const candidates = state.employees.filter((employee) => canAssign(employee, departments[stages.indexOf(stage)]));
  const employee = candidates.find((candidate) => candidate.id === employeeId) ?? candidates[0];
  const projects = state.projects.filter((project) => project.overallStatus === 'active'
    && (project.currentStage === 'locked' || schedule.projectForecasts[project.id]?.isUnassigned));
  const project = projects.find((candidate) => candidate.id === projectId);
  const effectiveEmployeeId = employee?.id;
  const effectiveProjectId = project?.id;
  const duration = Math.max(1, parseFloat(hours) || 40);
  const preview = effectiveEmployeeId ? previewNewAssignment(state, schedule, {
    employeeId: effectiveEmployeeId, projectId: effectiveProjectId, stage, durationHours: duration,
  }, todayIso) : null;
  const delta = preview?.currentBusyUntilDate === preview?.revisedBusyUntilDate;
  const nextClear = employee && preview ? nextOpenDate(employee, preview.revisedBusyUntilDate, todayIso, state.settings.holidays, state.settings.workingDays) : undefined;

  return (
    <section id="assignment-simulator" className={panel + ' scroll-m-4 overflow-hidden'} aria-labelledby="scenario-heading">
      <div className="dashboard-hero flex items-start gap-3 border-b border-blue-200 p-4 sm:p-5 dark:border-blue-900">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-brand-link shadow-sm dark:bg-slate-900 dark:text-brand-light-blue"><FlaskConical aria-hidden="true" className="size-5" /></span>
        <div>
          <h2 id="scenario-heading" className="font-extrabold tracking-tight">Assignment simulator</h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Preview a new assignment before committing it to the live schedule.</p>
        </div>
      </div>
      <form className="space-y-4 p-4 text-xs sm:p-5" onSubmit={(event) => {
        event.preventDefault();
        if (!project || !employee || !preview) return;
        assignEmployee({ projectId: project.id, employeeId: employee.id, stage, estimatedHours: duration });
        setProjectId('');
      }}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <label className="grid min-w-0 gap-1.5 font-bold">Stage
            <select value={stage} onChange={(event) => setStage(event.target.value as OperationalStage)} className={field}>
              {stages.map((value) => <option key={value} value={value}>{STAGE_META[value].label}</option>)}
            </select>
          </label>
          <label className="grid min-w-0 gap-1.5 font-bold">Employee
            <select value={effectiveEmployeeId ?? ''} onChange={(event) => setEmployeeId(event.target.value)} className={field}>
              {!candidates.length && <option value="">No active employees</option>}
              {candidates.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label className="grid min-w-0 gap-1.5 font-bold">Work hours
            <input type="number" min="1" step="any" required value={hours} onChange={(event) => setHours(event.target.value)} className={field} />
          </label>
          <label className="col-span-2 grid min-w-0 gap-1.5 font-bold sm:col-span-3">Project
            <select value={effectiveProjectId ?? ''} onChange={(event) => setProjectId(event.target.value)} className={field}>
              <option value="">Hypothetical assignment</option>
              {projects.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name} ({STAGE_META[candidate.currentStage].shortLabel})</option>)}
            </select>
          </label>
        </div>
        {preview ? (
          <div aria-live="polite" className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-900 dark:bg-blue-950/60">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold">Busy until</span><span className="rounded-md bg-white px-2 py-1 font-semibold text-brand-link dark:bg-slate-900 dark:text-brand-light-blue">Queue #{preview.queuePosition}</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm font-extrabold">
              <span className="text-slate-600 dark:text-slate-300">{preview.currentBusyUntilDate ? formatShortDate(preview.currentBusyUntilDate) : 'No bookings'}</span>
              <ArrowRight aria-hidden="true" className="size-4 text-brand-link dark:text-brand-light-blue" />
              <span className="text-brand-link dark:text-brand-light-blue">{preview.revisedBusyUntilDate ? formatShortDate(preview.revisedBusyUntilDate) : 'No bookings'}</span>
              {delta && <span className="text-xs font-medium text-slate-500">Same queue end</span>}
            </div>
            <div className="mt-3 grid gap-2 border-t border-blue-200 pt-2 sm:grid-cols-3 dark:border-blue-900">
              <div>Expected start <strong className="block">{preview.expectedStartDate ? formatShortDate(preview.expectedStartDate) : 'Unscheduled'}</strong></div>
              <div>Expected finish <strong className="block">{preview.expectedCompletionDate ? formatShortDate(preview.expectedCompletionDate) : 'Unscheduled'}</strong></div>
              <div>Next clear date <strong className="block">{nextClear === todayIso ? 'Today' : nextClear ? formatShortDate(nextClear) : 'Unscheduled'}</strong></div>
            </div>
          </div>
        ) : <p className="rounded-xl bg-slate-50 p-3 text-slate-500 dark:bg-slate-950">Choose an employee and a project with a schedulable assignment to see the impact.</p>}
        <button type="submit" disabled={!project || !preview} className="action-primary flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg px-3 font-bold disabled:opacity-40">
          <CheckCircle2 aria-hidden="true" className="size-4" /> Confirm assignment
        </button>
      </form>
    </section>
  );
});

export default function CapacityForecasting() {
  const { state, schedule, todayIso, openEmployeeDrawer } = useOperations();
  const [horizon, setHorizon] = useState<(typeof horizons)[number]>(14);
  const [department, setDepartment] = useState<EmployeeCategory | 'all'>('all');
  const [dateChoice, setDateChoice] = useState('');
  const [rosterFilter, setRosterFilter] = useState<ForecastState | 'all'>('all');
  const [sortMode, setSortMode] = useState('availability');
  const selectedDate = dateChoice || todayIso;
  const { settings } = state;
  const roster = state.employees.filter((employee) => departments.some((item) => canAssign(employee, item))).map((employee) => {
    const summary = schedule.employeeSummaries[employee.id];
    return { employee, summary, nextOpen: nextOpenDate(employee, summary?.busyUntilDate, todayIso, settings.holidays, settings.workingDays) };
  });
  const scope = roster.filter(({ employee }) => department === 'all' || canAssign(employee, department));
  const today = parseISO(todayIso);
  const selected = parseISO(selectedDate);
  const asOf = format(selected, 'EEE, d MMM');
  const days = Array.from({ length: horizon }, (_, index) => {
    const date = addDays(today, index);
    const iso = format(date, 'yyyy-MM-dd');
    return { date, iso, counts: countForecast(scope.map((entry) => forecastOnDate(entry, iso, settings))) };
  });
  const snapshot = roster.map((entry) => ({ ...entry, ...forecastOnDate(entry, selectedDate, settings) }));
  const scopedSnapshot = snapshot.filter(({ employee }) => department === 'all' || canAssign(employee, department));
  const selectedCounts = countForecast(scopedSnapshot);
  const nextStaffedDay = days.find(({ iso, counts }) => iso > selectedDate && counts.off < scope.length);
  const openHours = scopedSnapshot.reduce((sum, entry) => sum + entry.openHours, 0);
  const queued = scope.reduce((sum, entry) => sum + (entry.summary?.queuedAssignments.length ?? 0), 0);
  const remaining = scope.reduce((sum, entry) => sum + (entry.summary?.totalRemainingHours ?? 0), 0);
  const busiest = [...scope].filter((entry) => (entry.summary?.totalRemainingHours ?? 0) > 0)
    .sort((a, b) => (b.summary?.totalRemainingHours ?? 0) - (a.summary?.totalRemainingHours ?? 0) || a.employee.name.localeCompare(b.employee.name)).slice(0, 3);
  const weekEnd = endOfWeek(today, { weekStartsOn: 1 });
  const releaseRanges = [
    { label: 'Rest of this week', date: weekEnd },
    { label: 'Next week', date: addDays(weekEnd, 7) },
    { label: 'Through next month', date: endOfMonth(addMonths(today, 1)) },
  ];
  const availabilityOrder: ForecastState[] = ['open', 'booked', 'off'];
  const visibleRoster = scopedSnapshot.filter(({ state }) => rosterFilter === 'all' || state === rosterFilter).sort((a, b) => {
    const order = sortMode === 'workload'
      ? (b.summary?.totalRemainingHours ?? 0) - (a.summary?.totalRemainingHours ?? 0)
      : availabilityOrder.indexOf(a.state) - availabilityOrder.indexOf(b.state)
        || (a.nextOpen ?? '9999').localeCompare(b.nextOpen ?? '9999');
    return order || a.employee.name.localeCompare(b.employee.name);
  });

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <section className="relative isolate overflow-hidden rounded-2xl bg-brand-ink px-5 py-5 text-white sm:px-6 sm:py-6" aria-labelledby="capacity-heading">
        <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-36 -z-10 size-96 rounded-full border-[32px] border-brand-blue/15" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 right-24 -z-10 size-40 rounded-full border-[18px] border-brand-orange/25" />
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 id="capacity-heading" className="flex items-center gap-2 text-xl font-extrabold tracking-tight sm:text-2xl"><Activity aria-hidden="true" className="size-5 text-brand-light-blue" /> Staffing outlook</h2>
            <p className="mt-1 text-xs text-blue-200 sm:text-sm">{selectedDate === todayIso ? 'Today' : 'Selected date'} · {format(selected, 'EEEE, d MMMM yyyy')}</p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-xs font-bold text-blue-200">Forecast department
              <select className="min-h-9 rounded-lg border border-white/25 bg-brand-ink px-3 text-xs font-bold text-white" value={department} onChange={(event) => setDepartment(event.target.value as EmployeeCategory | 'all')}>
                <option value="all">All departments</option>
                {departments.map((category) => <option key={category} value={category}>{CATEGORY_META[category].label}</option>)}
              </select>
            </label>
            <a href="#assignment-simulator" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/25 px-3 text-xs font-bold text-white hover:bg-white/10">
              <FlaskConical aria-hidden="true" className="size-3.5 text-brand-light-blue" /> Simulate an assignment
            </a>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-white/15 bg-white/15 sm:grid-cols-4">
          {[
            { label: 'Open for work', number: selectedCounts.open, detail: (Math.round(openHours * 10) / 10) + 'h open project capacity', tone: 'text-emerald-300' },
            { label: 'Booked', number: selectedCounts.booked, detail: selectedCounts.off + ' off schedule', tone: 'text-brand-light-blue' },
            { label: 'Waiting assignments', number: queued, detail: 'Across live queues', tone: 'text-amber-300' },
            { label: 'Remaining project work', number: (Math.round(remaining * 10) / 10) + 'h', detail: 'Across live queues', tone: 'text-white' },
          ].map(({ label, number, detail, tone }) => (
            <div key={label} className="bg-brand-ink/90 p-3 sm:p-4">
              <div className="text-xs font-bold text-blue-200">{label}</div>
              <div className={'my-1 font-display text-2xl font-extrabold tabular-nums sm:text-3xl ' + tone}>{number}</div>
              <div className="text-[11px] text-blue-200">{detail}</div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(17rem,1fr)]">
        <section className={panel + ' min-w-0 space-y-4 p-4 sm:p-5'} aria-labelledby="daily-forecast-heading">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="daily-forecast-heading" className="text-base font-extrabold tracking-tight">Daily availability forecast</h2>
              <p className="mt-1 text-xs text-slate-500">Select a day to see who can take a new assignment.</p>
            </div>
            <div className="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-950" aria-label="Forecast range">
              {horizons.map((number) => <button type="button" key={number} aria-pressed={horizon === number} onClick={() => setHorizon(number)} className={'rounded-lg px-2.5 py-1.5 text-xs font-bold ' + (horizon === number ? 'action-primary' : 'text-slate-600 dark:text-slate-300')}>{number} days</button>)}
            </div>
          </div>
          {selectedCounts.off === scope.length && nextStaffedDay && (
            <button type="button" className="flex w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-blue-50 px-3 py-2 text-left text-xs text-brand-link hover:underline dark:bg-blue-950 dark:text-brand-light-blue" onClick={() => setDateChoice(nextStaffedDay.iso)}>
              <strong>Next working day</strong>
              <span>{format(nextStaffedDay.date, 'EEE, d MMM')} · {nextStaffedDay.counts.open} open</span>
              <ArrowRight aria-hidden="true" className="ml-auto size-3.5" />
            </button>
          )}
          {scope.length ? <ForecastChart days={days} rosterSize={scope.length} selectedDate={selectedDate} onSelect={setDateChoice} /> : <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500 dark:bg-slate-950">No active employees in this view.</p>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <ForecastLegend />
            <div className="flex flex-wrap items-center gap-2">
              <input type="date" aria-label="Forecast date" value={selectedDate} onChange={(event) => setDateChoice(event.target.value)} className={field} />
              <button type="button" onClick={() => setDateChoice('')} className="rounded-md px-1 text-xs font-bold text-brand-link hover:underline dark:text-brand-light-blue">Today</button>
            </div>
          </div>
        </section>

        <section className={panel + ' space-y-3 p-4 sm:p-5'} aria-labelledby="dept-forecast-heading">
          <div>
            <h2 id="dept-forecast-heading" className="text-base font-extrabold tracking-tight">Department capacity</h2>
            <p className="mt-1 text-xs text-slate-500">{asOf} · Select a department to focus the forecast</p>
          </div>
          {departments.map((category) => {
            const { icon: Icon, tone } = departmentStyle[category];
            const entries = snapshot.filter(({ employee }) => canAssign(employee, category));
            const counts = countForecast(entries);
            const active = department === category;
            return (
              <button type="button" key={category} aria-pressed={active} onClick={() => setDepartment(active ? 'all' : category)} className={'block w-full rounded-xl border p-2.5 text-left hover:border-brand-dark-blue ' + (active ? 'border-brand-dark-blue bg-blue-50 dark:bg-blue-950' : 'border-slate-200 dark:border-slate-800')}>
                <span className="flex items-center gap-2">
                  <span className={'grid size-7 shrink-0 place-items-center rounded-lg ' + tone}><Icon aria-hidden="true" className="size-3.5" /></span>
                  <span className="flex-1 text-xs font-extrabold">{CATEGORY_META[category].label}</span>
                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">{counts.open} open</span>
                </span>
                <span aria-hidden="true" className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  {(['open', 'booked', 'off'] as ForecastState[]).map((status) => counts[status] > 0 && <span key={status} className={forecastTones[status]} style={{ flexGrow: counts[status] }} />)}
                </span>
                <span className="mt-1.5 block text-[11px] text-slate-500">{entries.length ? counts.booked + ' booked · ' + counts.off + ' off schedule' : 'No active employees'}</span>
              </button>
            );
          })}
        </section>
      </div>

      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(19rem,1fr)]">
        <section className={panel + ' overflow-hidden'} aria-labelledby="roster-heading">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 sm:p-5 dark:border-slate-800">
            <div>
              <h2 id="roster-heading" className="flex items-center gap-2 text-base font-extrabold tracking-tight"><UsersRound aria-hidden="true" className="size-4 text-brand-link dark:text-brand-light-blue" /> Team availability</h2>
              <p className="mt-1 text-xs text-slate-500">{asOf} · Next clear date follows the current queue and working schedule.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <select className={field} aria-label="Filter team availability" value={rosterFilter} onChange={(event) => setRosterFilter(event.target.value as ForecastState | 'all')}>
                <option value="all">All statuses</option><option value="open">Open</option><option value="booked">Booked</option><option value="off">Off schedule</option>
              </select>
              <select className={field} aria-label="Sort team availability" value={sortMode} onChange={(event) => setSortMode(event.target.value)}>
                <option value="availability">Availability first</option><option value="workload">Highest workload</option>
              </select>
            </div>
          </div>
          <ul aria-live="polite" className="divide-y divide-slate-100 dark:divide-slate-800">
            {visibleRoster.map(({ employee, summary, nextOpen, status, label, assignments, reservedHours }) => {
              const tone: EmployeeAvailabilityStatus = status === 'busy' && selectedDate === todayIso && summary?.status === 'overloaded' ? 'overloaded' : status;
              return (
                <li key={employee.id} className="grid grid-cols-2 items-center gap-3 px-4 py-3 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1.1fr)_minmax(0,.75fr)_minmax(0,.7fr)] sm:px-5">
                  <button type="button" onClick={() => openEmployeeDrawer(employee.id)} className="group flex min-w-0 items-center gap-2 text-left">
                    <StaffAvatar employee={employee} />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1 text-sm font-extrabold group-hover:text-brand-link dark:group-hover:text-brand-light-blue"><span className="break-words [overflow-wrap:anywhere]">{employee.name}</span><ArrowUpRight aria-hidden="true" className="hidden size-3 shrink-0 sm:block" /></span>
                      <span className="block text-xs text-slate-500">{employeeRole(employee)}</span>
                    </span>
                  </button>
                  <div className="min-w-0">
                    <StaffStatus status={tone} label={tone === 'overloaded' ? undefined : label} />
                    {assignments.length > 0 && <div className="mt-1 truncate text-[11px] text-slate-500" title={assignments.map(({ project }) => project.name).join(', ')}>{assignments[0].project.name}{assignments.length > 1 ? ' +' + (assignments.length - 1) : ''}</div>}
                    {reservedHours > 0 && <div className="mt-0.5 text-[11px] text-slate-500">{Math.round(reservedHours * 10) / 10}h/wk maintenance</div>}
                  </div>
                  <div className="text-xs"><span className="block text-[11px] text-slate-500">Next clear date</span><strong className="text-brand-link dark:text-brand-light-blue">{nextOpen === todayIso ? 'Today' : nextOpen ? formatShortDate(nextOpen) : 'Unscheduled'}</strong></div>
                  <div className="text-xs"><span className="block text-[11px] text-slate-500">Work left</span><strong>{formatHoursAsDuration(summary?.totalRemainingHours ?? 0, employee.workingHoursPerDay)}</strong></div>
                </li>
              );
            })}
            {visibleRoster.length === 0 && <li className="p-5 text-sm text-slate-500">No employees match the selected filters.</li>}
          </ul>
        </section>

        <div className="grid gap-4">
          <section className={panel + ' space-y-3 p-4 sm:p-5'} aria-labelledby="release-heading">
            <h2 id="release-heading" className="flex items-center gap-2 text-base font-extrabold tracking-tight"><CalendarClock aria-hidden="true" className="size-4 text-brand-link dark:text-brand-light-blue" /> Upcoming openings</h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {releaseRanges.map(({ label, date }, index) => {
                const from = index === 0 ? todayIso : format(releaseRanges[index - 1].date, 'yyyy-MM-dd');
                const until = format(date, 'yyyy-MM-dd');
                const count = scope.filter(({ nextOpen }) => nextOpen && nextOpen > from && nextOpen <= until).length;
                return <div key={label} className="flex items-center justify-between gap-2 py-2 text-xs"><span className="font-semibold">{label} <span className="font-normal text-slate-500">· {format(date, 'd MMM')}</span></span><strong className="rounded-md bg-emerald-50 px-2 py-1 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">{count}</strong></div>;
              })}
            </div>
          </section>
          <section className={panel + ' space-y-3 p-4 sm:p-5'} aria-labelledby="workload-heading">
            <h2 id="workload-heading" className="flex items-center gap-2 text-base font-extrabold tracking-tight"><Layers3 aria-hidden="true" className="size-4 text-brand-link dark:text-brand-light-blue" /> Highest workloads</h2>
            {busiest.length === 0 && <p className="text-xs text-slate-500">No remaining project hours.</p>}
            {busiest.map(({ employee, summary }) => (
              <button type="button" key={employee.id} onClick={() => openEmployeeDrawer(employee.id)} className="block w-full rounded-lg p-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-950">
                <span className="flex items-center justify-between gap-2 text-xs"><strong>{employee.name}</strong><span className="shrink-0 font-bold tabular-nums">{Math.round((summary?.totalRemainingHours ?? 0) * 10) / 10}h</span></span>
                <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><span className="block h-full rounded-full bg-brand-orange" style={{ width: (summary?.totalRemainingHours ?? 0) / (busiest[0].summary?.totalRemainingHours || 1) * 100 + '%' }} /></span>
              </button>
            ))}
          </section>
        </div>
      </div>
      <AssignmentScenario />
    </div>
  );
}

