'use client';

import { canAssign } from '../../lib/employee-roles';

import { useRef, useState } from 'react';
import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Flag, Wrench, X } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { ASSIGNMENT_STATUS_LABEL, CATEGORY_META, PRIORITY_META, STAGE_META, formatShortDate } from '../../lib/theme-helpers';
import type { EmployeeCategory, LifecycleStage, ScheduledAssignment } from '../../lib/types';
import { departments, departmentStyle, field, panel, PlanningBanner, secondaryButton, StaffAvatar, staffStatus, StaffStatus } from './PlanningUI';

const ranges = [
  { id: 'week', label: 'Weekly', days: 10, step: 7, width: 74 },
  { id: 'month', label: 'Monthly', days: 30, step: 14, width: 42 },
  { id: 'three_months', label: '3 months', days: 90, step: 30, width: 25 },
] as const;

type RangeMode = (typeof ranges)[number]['id'];
type TimelineBlock = {
  id: string;
  label: string;
  details: string;
  start: string;
  end: string;
  stage: LifecycleStage;
  onOpen: () => void;
  queued?: boolean;
  overdue?: boolean;
};

function placeBlocks(blocks: TimelineBlock[], windowStart: string, windowEnd: string) {
  const laneEnds: string[] = [];
  const entries = blocks
    .filter(({ start, end }) => start <= windowEnd && end >= windowStart)
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))
    .map((block) => {
      const freeLane = laneEnds.findIndex((end) => end < block.start);
      const lane = freeLane < 0 ? laneEnds.length : freeLane;
      laneEnds[lane] = block.end;
      return { ...block, lane, clippedStart: block.start < windowStart ? windowStart : block.start, clippedEnd: block.end > windowEnd ? windowEnd : block.end };
    });
  return { entries, laneCount: laneEnds.length };
}

export default function TimelineCalendar() {
  const { state, schedule, todayIso, openEmployeeDrawer, openProjectDrawer, updateAssignment } = useOperations();
  const scroller = useRef<HTMLDivElement>(null);
  const [rangeMode, setRangeMode] = useState<RangeMode>('month');
  const [startOffsetDays, setStartOffsetDays] = useState(-3);
  const [deptFilter, setDeptFilter] = useState<EmployeeCategory | 'all'>('all');
  const [empFilter, setEmpFilter] = useState('all');
  const [projectFilter, setProjectFilter] = useState('all');
  const [editingBlock, setEditingBlock] = useState<ScheduledAssignment | null>(null);
  const [draftStart, setDraftStart] = useState('');
  const [draftHours, setDraftHours] = useState('');

  const range = ranges.find(({ id }) => id === rangeMode)!;
  const start = addDays(parseISO(todayIso), startOffsetDays);
  const timelineDays = Array.from({ length: range.days }, (_, index) => {
    const date = addDays(start, index);
    const iso = format(date, 'yyyy-MM-dd');
    return {
      iso,
      date,
      dow: date.getDay(),
      month: format(date, 'MMMM yyyy'),
      isOff: !state.settings.workingDays.includes(date.getDay()) || state.settings.holidays.some((holiday) => holiday.date === iso),
      isToday: iso === todayIso,
    };
  });
  const monthBands: { label: string; days: number }[] = [];
  for (const { month } of timelineDays) {
    const band = monthBands.at(-1);
    if (band?.label === month) band.days++;
    else monthBands.push({ label: month, days: 1 });
  }

  const windowStart = timelineDays[0].iso;
  const windowEnd = timelineDays[timelineDays.length - 1].iso;
  const activeProjects = state.projects.filter((project) => project.overallStatus !== 'archived' && project.currentStage !== 'completed');
  const projectNames = new Map(state.projects.map((project) => [project.id, project.name]));
  const selectedForecast = schedule.projectForecasts[projectFilter];
  const matchesProject = (projectId: string) => projectFilter === 'all' || projectFilter === projectId;
  const employees = state.employees.filter((employee) => employee.active && (departments.some((category) => canAssign(employee, category)) || Boolean(schedule.employeeSummaries[employee.id]?.allAssignments.length))
    && (deptFilter === 'all' || employee.category === deptFilter));
  const shownEmployees = employees.filter((employee) => empFilter === 'all' || employee.id === empFilter);

  const changePeriod = (offset: number) => {
    setStartOffsetDays(offset);
    scroller.current?.scrollTo(0, 0);
  };

  const openBlockEditor = (assignment: ScheduledAssignment) => {
    setEditingBlock(assignment);
    setDraftStart(assignment.actualStartDate ?? '');
    setDraftHours(String(assignment.remainingHours));
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <PlanningBanner icon={CalendarDays} title="Resource schedule" description="Track project work, completion dates and maintenance coverage across the team." />
      <section className={panel} aria-label="Resource calendar">
        <div className="space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold tracking-tight" aria-live="polite">{format(start, 'd MMM yyyy')} – {format(timelineDays[timelineDays.length - 1].date, 'd MMM yyyy')}</h2>
              <p className="mt-0.5 text-xs text-slate-500">{shownEmployees.length} team {shownEmployees.length === 1 ? 'member' : 'members'} · Scroll to view more dates</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1">
                <button type="button" className={secondaryButton + ' px-2'} aria-label="Previous period" onClick={() => changePeriod(startOffsetDays - range.step)}><ChevronLeft className="size-4" /></button>
                <button type="button" className={secondaryButton} onClick={() => changePeriod(-2)}>Today</button>
                <button type="button" className={secondaryButton + ' px-2'} aria-label="Next period" onClick={() => changePeriod(startOffsetDays + range.step)}><ChevronRight className="size-4" /></button>
              </div>
              <div className="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-950" aria-label="Calendar range">
                {ranges.map(({ id, label }) => (
                  <button type="button" key={id} aria-pressed={rangeMode === id} onClick={() => { setRangeMode(id); scroller.current?.scrollTo(0, 0); }} className={'rounded-lg px-2.5 py-1.5 text-xs font-bold ' + (rangeMode === id ? 'action-primary' : 'text-slate-600 dark:text-slate-300')}>{label}</button>
                ))}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <select aria-label="Department" className={field} value={deptFilter} onChange={(e) => { setDeptFilter(e.target.value as EmployeeCategory | 'all'); setEmpFilter('all'); }}>
              <option value="all">All departments</option>
              {departments.map((cat) => <option key={cat} value={cat}>{CATEGORY_META[cat].label}</option>)}
            </select>
            <select aria-label="Team member" className={field} value={empFilter} onChange={(e) => setEmpFilter(e.target.value)}>
              <option value="all">All employees</option>
              {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
            </select>
            <select aria-label="Project" className={field} value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)}>
              <option value="all">All projects</option>
              {activeProjects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
            </select>
          </div>
          {selectedForecast?.project.overallStatus === 'paused' && (
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Paused · {selectedForecast.currentStageRemainingHours}h remaining
              {selectedForecast.currentStageEndDate ? ' · Finish if resumed ' + formatShortDate(selectedForecast.currentStageEndDate) : ''}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-2 border-y border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-600 sm:px-5 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300">
          {(['designing', 'development', 'qa', 'maintenance'] as const).map((stage) => (
            <span key={stage} className="flex items-center gap-1.5"><span aria-hidden="true" className={'size-2 rounded-full ' + STAGE_META[stage].dot} />{stage === 'maintenance' ? 'Maintenance coverage' : STAGE_META[stage].label}</span>
          ))}
          <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-sm bg-slate-300 dark:bg-slate-700" />Non-working day</span>
          <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-sm bg-amber-200 dark:bg-amber-900" />Leave</span>
          <span className="flex items-center gap-1.5"><Clock3 aria-hidden="true" className="size-3" />Queued</span>
          <span className="flex items-center gap-1.5"><Flag aria-hidden="true" className="size-3 text-red-600 dark:text-red-400" />Overdue</span>
        </div>

        <div ref={scroller} tabIndex={0} role="region" aria-label="Scrollable resource schedule" className="max-h-[68vh] overflow-auto rounded-b-2xl [--staff-width:9rem] sm:[--staff-width:13rem]">
          <div className="w-full" style={{ minWidth: 'calc(var(--staff-width) + ' + range.width * range.days + 'px)' }}>
            <div className="sticky top-0 z-30 flex border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="sticky left-0 z-10 flex w-(--staff-width) shrink-0 items-end border-r border-slate-200 bg-white px-3 py-2.5 text-xs font-extrabold dark:border-slate-800 dark:bg-slate-900">Team member</div>
              <div className="flex-1">
                <div className="flex border-b border-slate-100 dark:border-slate-800">
                  {monthBands.map(({ label, days }) => (
                    <div key={label} title={label} style={{ width: days / range.days * 100 + '%' }} className="truncate border-r border-slate-200 px-1.5 py-2 text-xs font-extrabold text-brand-link dark:border-slate-800 dark:text-brand-light-blue">{label}</div>
                  ))}
                </div>
                <div className="flex">
                  {timelineDays.map((day, index) => (
                    <div key={day.iso} title={format(day.date, 'EEEE, d MMMM yyyy')} className={'flex h-11 min-w-0 flex-1 flex-col items-center justify-center border-r border-slate-100 text-xs dark:border-slate-800 ' + (day.isToday ? 'bg-brand-link font-bold text-white' : day.isOff ? 'bg-slate-100 text-slate-500 dark:bg-slate-950' : 'text-slate-600 dark:text-slate-300')}>
                      {rangeMode !== 'three_months' && <span className="text-[10px]">{format(day.date, 'EEE')}</span>}
                      <span className="font-bold tabular-nums">{rangeMode !== 'three_months' || day.isToday || index % 7 === 0 || day.date.getDate() === 1 ? day.date.getDate() : ''}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {departments.map((category) => {
              const members = shownEmployees.filter((employee) => employee.category === category);
              if (!members.length) return null;
              const { icon: Icon, tone } = departmentStyle[category];
              return (
                <section key={category} aria-label={CATEGORY_META[category].label}>
                  <div className="bg-slate-50 dark:bg-slate-950">
                    <h3 className={'sticky left-0 z-10 flex w-(--staff-width) items-center gap-2 border-b border-slate-200 px-3 py-2 text-xs font-extrabold dark:border-slate-800 ' + tone}>
                      <Icon aria-hidden="true" className="size-3.5" />{CATEGORY_META[category].label}<span className="ml-auto">{members.length}</span>
                    </h3>
                  </div>
                  {members.map((employee) => {
                    const summary = schedule.employeeSummaries[employee.id];
                    const availability = staffStatus(employee, summary, todayIso);
                    const nextOpen = summary?.nextAvailableDate;
                    const workingDays = employee.workingDays?.length ? employee.workingDays : state.settings.workingDays;
                    const projects = placeBlocks((summary?.allAssignments ?? []).filter((assignment) => matchesProject(assignment.projectId) && (assignment.status === 'queued' || assignment.status === 'in_progress')).map((assignment) => ({
                      id: assignment.id,
                      label: assignment.project.name,
                      details: STAGE_META[assignment.stage].label + ' · ' + ASSIGNMENT_STATUS_LABEL[assignment.status] + ' · ' + PRIORITY_META[assignment.project.priority].label + ' priority · ' + assignment.remainingHours + 'h remaining'
                        + (assignment.expectedCompletionDate ? ' · Original expected finish ' + formatShortDate(assignment.expectedCompletionDate) : '')
                        + (assignment.remainingWorkStartDate === assignment.computedEndDate
                          ? ` · Workday hours ${assignment.firstDayStartHour}–${assignment.lastDayEndHour}` : ''),
                      start: assignment.computedStartDate,
                      end: assignment.computedEndDate,
                      stage: assignment.stage,
                      queued: assignment.status === 'queued',
                      overdue: assignment.isOverdue,
                      onOpen: () => openBlockEditor(assignment),
                    })), windowStart, windowEnd);
                    const coverage = placeBlocks((summary?.activeMaintenance ?? []).filter((record) => matchesProject(record.projectId)).map((record) => ({
                      id: record.id,
                      label: projectNames.get(record.projectId) ?? 'Maintenance',
                      details: record.weeklyReservedHours ? 'Maintenance · ' + record.weeklyReservedHours + 'h/week' : 'Maintenance',
                      start: record.startDate,
                      end: record.endDate,
                      stage: 'maintenance',
                      onOpen: () => openProjectDrawer(record.projectId),
                    })), windowStart, windowEnd);

                    return (
                      <div key={employee.id} className="flex border-b border-slate-100 dark:border-slate-800">
                        <div className="sticky left-0 z-20 flex w-(--staff-width) shrink-0 flex-col justify-center gap-1 border-r border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
                          <button type="button" onClick={() => openEmployeeDrawer(employee.id)} className="group flex min-w-0 items-center gap-2 text-left">
                            <StaffAvatar employee={employee} className="hidden sm:flex" />
                            <span className="min-w-0">
                              <span className="block truncate text-xs font-extrabold group-hover:text-brand-link dark:group-hover:text-brand-light-blue" title={employee.name}>{employee.name}</span>
                              <span className="block text-[11px] text-slate-500">{nextOpen ? nextOpen === todayIso ? 'Open today' : 'Open ' + formatShortDate(nextOpen) : 'No open date'}</span>
                            </span>
                          </button>
                          <StaffStatus {...availability} />
                        </div>
                        <div className="relative flex flex-1" style={{ minHeight: Math.max(78, 12 + projects.laneCount * 34 + coverage.laneCount * 29) }}>
                          {timelineDays.map((day) => {
                            const onLeave = employee.leaveDates.includes(day.iso);
                            const off = !workingDays.includes(day.dow)
                              || state.settings.holidays.some((holiday) => holiday.date === day.iso)
                              || Boolean(employee.availabilityDate && day.iso < employee.availabilityDate);
                            return <div key={day.iso} title={onLeave ? 'Leave' : off ? 'Non-working day' : undefined} className={'min-w-0 flex-1 border-r border-slate-100 dark:border-slate-800 ' + (onLeave ? 'bg-amber-100 dark:bg-amber-950' : off ? 'bg-slate-100/80 dark:bg-slate-950' : '') + (day.isToday ? ' shadow-[inset_1px_0_0_var(--color-brand-blue)]' : '')} />;
                          })}
                          {[...projects.entries, ...coverage.entries].map((block) => {
                            const isCoverage = block.stage === 'maintenance';
                            const meta = STAGE_META[block.stage];
                            const days = differenceInCalendarDays(parseISO(block.clippedEnd), parseISO(block.clippedStart)) + 1;
                            const width = days * range.width - 4;
                            const details = block.label + ' · ' + block.details + ' · ' + formatShortDate(block.start) + ' – ' + formatShortDate(block.end);
                            return (
                              <button
                                type="button"
                                key={block.id}
                                aria-label={details}
                                title={details}
                                onClick={block.onOpen}
                                style={{
                                  width: 'calc(' + days / range.days * 100 + '% - 4px)',
                                  left: 'calc(' + differenceInCalendarDays(parseISO(block.clippedStart), start) / range.days * 100 + '% + 2px)',
                                  top: 6 + (isCoverage ? projects.laneCount * 34 + block.lane * 29 : block.lane * 34),
                                  backgroundImage: isCoverage ? 'repeating-linear-gradient(135deg, transparent 0 5px, color-mix(in srgb, var(--color-brand-dark-blue) 12%, transparent) 5px 7px)' : undefined,
                                }}
                                className={'absolute flex items-center gap-1.5 overflow-hidden rounded-md border px-1.5 text-left text-xs font-bold shadow-xs transition hover:brightness-95 dark:hover:brightness-125 ' + (isCoverage ? 'h-6 border-dashed ' : 'h-7 ') + meta.surface + ' ' + meta.text + ' ' + meta.border}
                              >
                                {isCoverage ? <Wrench aria-hidden="true" className="size-3 shrink-0" /> : block.overdue ? <Flag aria-hidden="true" className="size-3 shrink-0 text-red-600 dark:text-red-400" /> : block.queued ? <Clock3 aria-hidden="true" className="size-3 shrink-0" /> : <span aria-hidden="true" className={'size-1.5 shrink-0 rounded-full ' + meta.dot} />}
                                <span className={width < 44 ? 'sr-only' : 'truncate'}>{block.label}</span>
                                {width >= 150 && block.end === block.clippedEnd && <span className="ml-auto shrink-0 text-[10px] tabular-nums">{formatShortDate(block.end)}</span>}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </section>
              );
            })}
            {shownEmployees.length === 0 && <p className="sticky left-0 w-fit p-4 text-sm text-slate-500">No team members match these filters.</p>}
          </div>
        </div>
      </section>


      {/* Block Edit / Reschedule / Resize Confirmation Modal */}
      {editingBlock && (
        <div role="dialog" aria-modal="true" aria-labelledby="timeline-editor-title" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl w-full max-w-md p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div>
                <h3 id="timeline-editor-title" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Edit Scheduled Assignment
                </h3>
                <p className="text-[11px] text-slate-500">
                  {editingBlock.project.name} · {editingBlock.employee?.name}
                </p>
              </div>
              <button
                onClick={() => setEditingBlock(null)}
                aria-label="Close assignment editor" className="text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="timeline-start" className="block text-[11px] text-slate-500 mb-1">
                  Start date override
                </label>
                <input
                  id="timeline-start"
                  type="date"
                  value={draftStart}
                  onChange={(e) => setDraftStart(e.target.value)}
                  className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label htmlFor="timeline-hours" className="block text-[11px] text-slate-500 mb-1">
                  Remaining Duration (Hours)
                </label>
                <input
                  id="timeline-hours"
                  type="number"
                  min="0"
                  step="0.01"
                  value={draftHours}
                  onChange={(e) => setDraftHours(e.target.value)}
                  className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                onClick={() => {
                  const pId = editingBlock.projectId;
                  setEditingBlock(null);
                  openProjectDrawer(pId);
                }}
                className="text-blue-600 dark:text-blue-400 hover:underline"
              >
                Open Project Details
              </button>
              <div className="flex gap-2">
                <button
                  onClick={() => setEditingBlock(null)}
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    const actualStartDate = draftStart || undefined;
                    const remainingHours = draftHours === '' ? editingBlock.remainingHours : Number(draftHours);
                    if (!Number.isFinite(remainingHours) || remainingHours < 0 || remainingHours > 1000000) return;
                    updateAssignment(editingBlock.id, {
                      ...(actualStartDate !== editingBlock.actualStartDate && { actualStartDate }),
                      ...(remainingHours !== editingBlock.remainingHours && { remainingHours, expectedCompletionDate: undefined }),
                    });
                    setEditingBlock(null);
                  }}
                  className="h-8 px-3.5 rounded-lg action-primary font-medium"
                >
                  Confirm Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
