import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  endOfWeek,
  format,
  isAfter,
  parseISO,
  startOfWeek,
} from 'date-fns';
import type {
  Assignment,
  AssignmentPreviewResult,
  CompanySettings,
  DurationUnit,
  Employee,
  EmployeeScheduleSummary,
  LifecycleStage,
  MaintenanceDurationType,
  MaintenanceNotification,
  MaintenanceRecord,
  OperationalStage,
  OperationsState,
  Project,
  ProjectForecastSummary,
  ScheduledAssignment,
  StageHistoryRecord,
} from './types';
import { compareEmployeeQueue, compareQueueDeadlines, isQueuedWorkVisible, moveAssignmentToEmployee } from './queue-order';
import { getStageWorkEstimate } from './project-intake';

export function getTodayIso(referenceDate?: string): string {
  if (referenceDate) return referenceDate;
  return format(new Date(), 'yyyy-MM-dd');
}

export function convertDurationToHours(
  value: number,
  unit: DurationUnit,
  hoursPerDay = 8,
  workingDaysPerWeek = 5
): number {
  const safeVal = Math.max(0, Number.isFinite(value) ? value : 0);
  switch (unit) {
    case 'hours':
      return Math.round(safeVal * 100) / 100;
    case 'days':
      return Math.round(safeVal * hoursPerDay * 10) / 10;
    case 'weeks':
      return Math.round(safeVal * workingDaysPerWeek * hoursPerDay * 10) / 10;
    case 'months':
      // ~22 working days per calendar month
      return Math.round(safeVal * 22 * hoursPerDay * 10) / 10;
    default:
      return safeVal;
  }
}

export function calculateMaintenanceEndDate(
  startDateIso: string,
  durationType: MaintenanceDurationType,
  durationValue: number,
  customEndDateIso?: string
): string {
  if (durationType === 'custom' && customEndDateIso) {
    return customEndDateIso;
  }
  const start = parseISO(startDateIso);
  const val = Math.max(1, Math.round(durationValue || 1));
  if (durationType === 'days') {
    return format(addDays(start, val), 'yyyy-MM-dd');
  }
  if (durationType === 'weeks') {
    return format(addDays(start, val * 7), 'yyyy-MM-dd');
  }
  // calendar_months: uses exact calendar month arithmetic with month-end clamping
  // e.g., Nov 30 + 1 month -> Dec 30; Jan 31 + 1 month -> Feb 28/29
  return format(addMonths(start, val), 'yyyy-MM-dd');
}

export function isWorkingDate(
  dateIso: string,
  workingDays: number[],
  holidays: { date: string }[],
  leaveDates: string[]
): boolean {
  const d = parseISO(dateIso);
  const dow = d.getDay();
  if (!workingDays.includes(dow)) return false;
  if (holidays.some((h) => h.date === dateIso)) return false;
  if (leaveDates.includes(dateIso)) return false;
  return true;
}

export function addWorkingHoursFromDate(
  startIso: string,
  hoursNeeded: number,
  dailyCapacityHours: number,
  workingDays: number[],
  holidays: { date: string }[],
  leaveDates: string[]
): { startDate: string; endDate: string } {
  const calendar = workCalendar(workingDays, dailyCapacityHours, holidays, leaveDates, []);
  const { start, end } = calendar.work(startIso, hoursNeeded);
  const startDate = start ?? calendar.nextWorkDate(startIso) ?? startIso;
  return { startDate, endDate: end ?? startDate };
}

export function computeRecordReservedWeeklyHours(record: MaintenanceRecord): number {
  if (record.weeklyReservedHours && record.weeklyReservedHours > 0) {
    return record.weeklyReservedHours;
  }
  const workloadStart = record.remainingWorkloadAsOfDate && record.remainingWorkloadAsOfDate > record.startDate
    ? record.remainingWorkloadAsOfDate : record.startDate;
  const totalDays = Math.max(1, differenceInCalendarDays(parseISO(record.endDate), parseISO(workloadStart)));
  const weeks = Math.max(1, totalDays / 7);
  if (record.totalEstimatedHours && record.totalEstimatedHours > 0) {
    return Math.round((record.totalEstimatedHours / weeks) * 10) / 10;
  }
  if (record.specificWorkHours && record.specificWorkHours > 0) {
    return Math.round((record.specificWorkHours / weeks) * 10) / 10;
  }
  return 0;
}

export function computeMaintenanceLiveStatus(
  record: MaintenanceRecord,
  settings: CompanySettings,
  todayIso: string
): MaintenanceRecord['status'] {
  if (record.status === 'completed' || record.completedAt) return 'completed';
  const daysRemaining = differenceInCalendarDays(
    parseISO(record.endDate),
    parseISO(todayIso)
  );
  if (daysRemaining < 0) {
    return 'expired';
  }
  if (record.extendedCount && record.extendedCount > 0 && daysRemaining > settings.maintenanceWarningDays) {
    return 'extended';
  }
  if (daysRemaining <= settings.maintenanceWarningDays) {
    return 'expiring_soon';
  }
  if (record.extendedCount && record.extendedCount > 0) {
    return 'extended';
  }
  return 'active';
}

export function applyAutomaticMaintenanceExpirations(
  state: OperationsState,
  referenceDateIso?: string
): OperationsState {
  const todayIso = getTodayIso(referenceDateIso);
  let changed = false;

  const updatedProjects = state.projects.map((project) => ({ ...project }));
  const updatedRecords = state.maintenanceRecords.map((rec) => {
    if (rec.status === 'completed') return rec;

    const project = updatedProjects.find((p) => p.id === rec.projectId);
    if (!project || project.currentStage !== 'maintenance' || project.overallStatus !== 'active') {
      return rec;
    }

    const daysRemaining = differenceInCalendarDays(
      parseISO(rec.endDate),
      parseISO(todayIso)
    );

    // Expired beyond end date AND not on hold -> auto-move to Completed Projects
    if (daysRemaining < 0 && !rec.onHold) {
      changed = true;
      project.currentStage = 'completed';
      project.overallStatus = 'completed';
      project.finalCompletionDate = rec.endDate;
      project.updatedAt = todayIso;
      project.history = {
        ...project.history,
        maintenance: {
          ...project.history.maintenance,
          status: 'completed',
          actualCompletionDate: rec.endDate,
          assignedEmployeeIds: rec.developerIds,
        },
        completed: {
          stage: 'completed',
          status: 'completed',
          assignedEmployeeIds: rec.developerIds,
          estimatedHours: 0,
          actualStartDate: rec.endDate,
          expectedCompletionDate: rec.endDate,
          actualCompletionDate: rec.endDate,
        },
      };
      return {
        ...rec,
        status: 'completed' as const,
        completedAt: rec.endDate,
      };
    }

    const liveStatus = computeMaintenanceLiveStatus(rec, state.settings, todayIso);
    if (liveStatus !== rec.status) {
      changed = true;
      return { ...rec, status: liveStatus };
    }
    return rec;
  });

  if (!changed) return state;

  return {
    ...state,
    projects: updatedProjects,
    maintenanceRecords: updatedRecords,
  };
}

export interface ComputedScheduleData {
  employeeSummaries: Record<string, EmployeeScheduleSummary>;
  projectForecasts: Record<string, ProjectForecastSummary>;
  scheduledAssignments: ScheduledAssignment[];
  notifications: MaintenanceNotification[];
}

function dayAfter(date: string) {
  return format(addDays(parseISO(date), 1), 'yyyy-MM-dd');
}

function later(left: string, right?: string) {
  return right && right > left ? right : left;
}

export function applyProjectScheduleTransitions(previous: OperationsState, next: OperationsState, today: string): OperationsState {
  const prior = new Map(previous.projects.map((project) => [project.id, project]));
  const pausing = new Set<string>();
  const resuming = new Map<string, number>();
  const legacyResuming = new Set<string>();
  const projects = next.projects.map((project) => {
    const old = prior.get(project.id);
    if (old?.overallStatus === 'active' && project.overallStatus === 'paused') {
      pausing.add(project.id);
      return { ...project, pausedAt: today };
    }
    if (old?.overallStatus === 'paused' && project.overallStatus === 'active') {
      resuming.set(project.id, old.pausedAt ? Math.max(0, differenceInCalendarDays(today, old.pausedAt)) : 0);
      if (!old.pausedAt) legacyResuming.add(project.id);
      return { ...project, pausedAt: undefined };
    }
    return project;
  });
  if (!pausing.size && !resuming.size) return next;
  return {
    ...next,
    projects,
    assignments: next.assignments.map((assignment) => {
      if (assignment.remainingHours <= 0 || assignment.status === 'completed') return assignment;
      if (pausing.has(assignment.projectId) && assignment.status !== 'paused') {
        return { ...assignment, status: 'queued', workProgressDate: undefined,
          scheduledStartDate: undefined, expectedCompletionDate: undefined };
      }
      return legacyResuming.has(assignment.projectId) && assignment.status === 'paused'
        ? { ...assignment, status: 'queued' } : assignment;
    }),
    maintenanceRecords: next.maintenanceRecords.map((record) => {
      const pausedDays = resuming.get(record.projectId);
      return pausedDays && record.status !== 'completed'
        ? { ...record, endDate: format(addDays(record.endDate, pausedDays), 'yyyy-MM-dd') } : record;
    }),
  };
}

const lastScheduleDate = '9999-12-31';
const workUnitsPerHour = 1_000_000;

function workCalendar(days: number[], baseHours: number, holidays: { date: string }[], leaveDates: string[], maintenance: MaintenanceRecord[]) {
  const blocked = new Set([...holidays.map(({ date }) => date), ...leaveDates]);
  const commitments = maintenance.map((record) => ({ record, hours: computeRecordReservedWeeklyHours(record) }));
  const lastException = [...blocked, ...commitments.map(({ record }) => record.endDate)].sort().at(-1) ?? '';
  const reserved = (date: string) => commitments.reduce((total, { record, hours }) =>
    total + (record.startDate <= date && date <= record.endDate ? hours : 0), 0);
  const dailyHours = (date: string) => Math.max(0, Math.round((Math.max(0.01, baseHours) - reserved(date) / days.length) * 100) / 100);
  const isWorking = (date: string) => days.includes(parseISO(date).getDay()) && !blocked.has(date);
  const capacity = (date: string) => isWorking(date) ? dailyHours(date) : 0;
  const scheduledHours = (date: string) => isWorking(date) ? Math.round(Math.max(0.01, baseHours) * 100) / 100 : 0;
  function nextWorkDate(from: string): string | undefined {
    for (let date = from; date <= lastScheduleDate; date = dayAfter(date)) {
      if (capacity(date)) return date;
      if (date === lastScheduleDate) return undefined;
    }
  }

  function work(from: string, hours: number, before?: string, usedHours = 0) {
    let start: string | undefined;
    let end: string | undefined;
    let startHour = 0;
    let endHour = 0;
    let remaining = hours > 0 ? Math.max(1, Math.round(hours * workUnitsPerHour)) : 0;
    let date = from;
    while (remaining > 0 && date <= lastScheduleDate && (!before || date < before)) {
      const daily = Math.round(capacity(date) * workUnitsPerHour);
      const used = date === from ? Math.round(usedHours * workUnitsPerHour) : 0;
      const available = daily - used;
      if (available > 0) {
        if (!start) startHour = used / workUnitsPerHour;
        start ??= date;
        end = date;
        const spent = Math.min(remaining, available);
        endHour = (used + spent) / workUnitsPerHour;
        remaining -= spent;
        if (!before && date > lastException && remaining > 0) {
          const daysLeft = differenceInCalendarDays(lastScheduleDate, date);
          const fullWeeks = Math.min(Math.floor(daysLeft / 7), Math.floor((Math.ceil(remaining / daily) - 1) / days.length));
          if (fullWeeks > 0) {
            date = format(addDays(parseISO(date), fullWeeks * 7), 'yyyy-MM-dd');
            remaining -= fullWeeks * days.length * daily;
            end = date;
          }
        }
      }
      if (date === lastScheduleDate) break;
      if (remaining > 0) date = dayAfter(date);
    }
    return { start, end, startHour, endHour, remaining: start ? remaining / workUnitsPerHour : hours };
  }

  return { capacity, dailyHours, nextWorkDate, reserved, scheduledHours, work };
}

export function employeeWorkCalendar(settings: CompanySettings, employee: Employee, maintenance: MaintenanceRecord[]) {
  return workCalendar(employee.workingDays?.length ? employee.workingDays : settings.workingDays,
    employee.workingHoursPerDay || settings.defaultDailyWorkingHours,
    settings.holidays, employee.leaveDates, maintenance.filter((record) => !record.onHold));
}

function assignmentEarliestDate(assignment: Assignment, project: Project, employee: Employee, date: string) {
  return later(later(later(date, employee.availabilityDate), assignment.assignedDate),
    assignment.actualStartDate ?? project.expectedStartDate);
}

function assignmentsByEmployee(assignments: Assignment[], projects: Map<string, Project>) {
  const queues = new Map<string, { assignment: Assignment; project: Project }[]>();
  for (const assignment of assignments) {
    const project = projects.get(assignment.projectId);
    if (!isQueuedWorkVisible(assignment, project)) continue;
    const queue = queues.get(assignment.employeeId) ?? [];
    queue.push({ assignment, project });
    queues.set(assignment.employeeId, queue);
  }
  return queues;
}

export function synchronizeEmployeeSchedules(state: OperationsState, today: string): OperationsState {
  const projects = new Map(state.projects.map((project) => [project.id, project]));
  const queues = assignmentsByEmployee(state.assignments, projects);
  const changes = new Map<string, Assignment>();
  for (const employee of state.employees) {
    const queue = queues.get(employee.id);
    if (!queue?.length) continue;
    queue.sort((left, right) => compareEmployeeQueue(left.assignment, left.project, right.assignment, right.project));

    const calendar = employeeWorkCalendar(state.settings, employee, state.maintenanceRecords.filter((record) =>
      record.developerIds.includes(employee.id) &&
      projects.get(record.projectId)?.overallStatus === 'active' &&
      projects.get(record.projectId)?.currentStage === 'maintenance' && record.status !== 'completed'));
    let cursor = queue[0].assignment.status === 'in_progress'
      ? queue[0].assignment.workProgressDate ?? today : today;
    let cursorUsedHours = 0;
    let hasActive = false;

    const updated = queue.map(({ assignment, project }) => {
      const paused = assignment.status === 'paused' || project.overallStatus === 'paused';
      let { remainingHours, actualStartDate, scheduledStartDate, workProgressDate } = assignment;
      let status: Assignment['status'] = 'queued';
      if (remainingHours <= 0) {
        status = 'ready_for_next';
        scheduledStartDate ??= actualStartDate ?? assignment.assignedDate;
      } else if (paused) {
        status = assignment.status === 'paused' ? 'paused' : 'queued';
        workProgressDate = undefined;
      } else if (employee.active && !hasActive) {
        const from = assignmentEarliestDate(assignment, project, employee, cursor);
        // Only closed working dates count. The current date belongs to the assignment that ends it active.
        const elapsed = calendar.work(from, remainingHours, today, from === cursor ? cursorUsedHours : 0);
        remainingHours = elapsed.remaining;
        if (elapsed.start || (from <= today && calendar.capacity(today) > 0) ||
            (assignment.status === 'in_progress' && assignment.workProgressDate && assignmentEarliestDate(assignment, project, employee, today) === today)) {
          const start = elapsed.start ?? today;
          scheduledStartDate ??= assignment === queue[0].assignment && assignment.status === 'in_progress'
            ? actualStartDate ?? start : start;
          actualStartDate ??= start;
          status = remainingHours === 0 ? 'ready_for_next' : 'in_progress';
          workProgressDate = status === 'ready_for_next' && elapsed.end ? dayAfter(elapsed.end) : later(today, assignment.workProgressDate);
          if (status === 'ready_for_next' && elapsed.end) {
            cursor = elapsed.end;
            cursorUsedHours = elapsed.endHour;
          } else {
            hasActive = true;
          }
        } else {
          hasActive = from <= today;
          workProgressDate = undefined;
        }
      } else {
        workProgressDate = undefined;
      }
      if (status === 'queued') scheduledStartDate = undefined;

      const next = assignment.status !== status ||
          assignment.remainingHours !== remainingHours || assignment.workProgressDate !== workProgressDate ||
          assignment.scheduledStartDate !== scheduledStartDate || assignment.actualStartDate !== actualStartDate ||
          assignment.executionMode !== 'sequential' || assignment.dailyAllocatedHours !== undefined
        ? { ...assignment, status, remainingHours, actualStartDate, scheduledStartDate, workProgressDate,
          executionMode: 'sequential' as const, dailyAllocatedHours: undefined }
        : assignment;
      return { next, assignment, project };
    });
    updated.sort((left, right) => compareEmployeeQueue(left.next, left.project, right.next, right.project));
    updated.forEach(({ next, assignment }, index) => {
      const queuePosition = index + 1;
      if (next.queuePosition !== queuePosition) changes.set(next.id, { ...next, queuePosition });
      else if (next !== assignment) changes.set(next.id, next);
    });
  }
  return changes.size ? { ...state, assignments: state.assignments.map((item) => changes.get(item.id) ?? item) } : state;
}

export function computeFullSchedule(
  state: OperationsState,
  referenceDateIso?: string
): ComputedScheduleData {
  const todayIso = getTodayIso(referenceDateIso);
  state = synchronizeEmployeeSchedules(state, todayIso);
  const { employees, projects, assignments, maintenanceRecords, settings } = state;

  const projectMap = new Map<string, Project>();
  projects.forEach((p) => projectMap.set(p.id, p));
  const queues = assignmentsByEmployee(assignments, projectMap);

  const employeeMap = new Map<string, Employee>();
  employees.forEach((e) => employeeMap.set(e.id, e));

  const activeMaintenanceByProject = new Map<string, MaintenanceRecord>();
  maintenanceRecords.forEach((rec) => {
    const project = projectMap.get(rec.projectId);
    const statusDate = project?.overallStatus === 'paused' ? project.pausedAt ?? todayIso : todayIso;
    const liveStatus = computeMaintenanceLiveStatus(rec, settings, statusDate);
    const normalized: MaintenanceRecord = { ...rec, status: liveStatus };
    if (
      normalized.status !== 'completed' ||
      !activeMaintenanceByProject.has(rec.projectId)
    ) {
      activeMaintenanceByProject.set(rec.projectId, normalized);
    }
  });

  const employeeSummaries: Record<string, EmployeeScheduleSummary> = {};
  const allScheduledAssignments: ScheduledAssignment[] = [];

  for (const emp of employees) {
    const commitments = maintenanceRecords.filter((record) => {
      const project = projectMap.get(record.projectId);
      return record.developerIds.includes(emp.id) && record.status !== 'completed' &&
        project?.overallStatus === 'active' && project.currentStage === 'maintenance';
    });
    const empMaintenance = commitments
      .filter((record) => record.endDate >= todayIso)
      .map((record) => ({ ...record, status: computeMaintenanceLiveStatus(record, settings, todayIso) }))
      .sort((a, b) => compareQueueDeadlines(a.endDate, b.endDate));
    const calendar = employeeWorkCalendar(settings, emp, commitments);
    const availableDailyDevHours = calendar.dailyHours(todayIso);
    const empAssignments = (queues.get(emp.id) ?? []).sort((a, b) => a.assignment.queuePosition - b.assignment.queuePosition);

    let cursor = todayIso;
    let cursorUsedHours = 0;
    let busyUntilDate: string | undefined;
    let hasOverdueBooking = false;
    const booked: ScheduledAssignment[] = [];
    const scheduledForEmp = empAssignments.map(({ assignment: a, project }): ScheduledAssignment => {
      const paused = a.status === 'paused' || project.overallStatus === 'paused';
      const ready = a.status === 'ready_for_next';
      let forecastCursor = cursor;
      let forecastUsedHours = cursorUsedHours;
      if (paused) {
        const resumed = { ...a, status: 'queued' as const };
        const activeProject = { ...project, overallStatus: 'active' as const };
        forecastCursor = todayIso;
        forecastUsedHours = 0;
        for (const item of booked) {
          if (compareEmployeeQueue(item, item.project, resumed, activeProject) > 0) break;
          forecastCursor = item.computedEndDate;
          forecastUsedHours = item.lastDayEndHour;
        }
      }
      const earliest = assignmentEarliestDate(a, project, emp, later(forecastCursor, a.workProgressDate));
      const window = ready ? undefined : calendar.work(earliest, a.remainingHours, undefined, earliest === forecastCursor ? forecastUsedHours : 0);
      const accountedEnd = a.workProgressDate && format(addDays(parseISO(a.workProgressDate), -1), 'yyyy-MM-dd');
      const computedStartDate = (a.status === 'in_progress' || ready ? a.scheduledStartDate : undefined)
        ?? window?.start ?? earliest;
      const computedEndDate = window?.end ?? (ready ? accountedEnd : undefined) ?? computedStartDate;
      const deadline = a.expectedCompletionDate ?? project.targetDeliveryDate;
      const result: ScheduledAssignment = {
        ...a, status: paused && !ready ? 'paused' : a.status, project, employee: emp, computedStartDate, computedEndDate,
        remainingWorkStartDate: window?.start, firstDayStartHour: window?.startHour ?? 0, lastDayEndHour: window?.endHour ?? 0,
        effectiveDailyHours: calendar.dailyHours(window?.start ?? earliest),
        isOverdue: Boolean(!paused && !ready && deadline && deadline < todayIso),
        impactedByOverdue: !paused && !ready && hasOverdueBooking,
      };
      if (!paused && !ready && emp.active) {
        booked.push(result);
        hasOverdueBooking ||= result.isOverdue;
        busyUntilDate = computedEndDate;
        cursor = computedEndDate;
        cursorUsedHours = result.lastDayEndHour;
      }
      return result;
    });

    allScheduledAssignments.push(...scheduledForEmp);
    const activeAssignments = scheduledForEmp.filter((a) => a.status === 'in_progress');
    const queuedAssignments = scheduledForEmp.filter((a) => a.status === 'queued');
    const totalRemainingHours = Math.round(scheduledForEmp.reduce((sum, a) => sum + a.remainingHours, 0) * 100) / 100;
    const totalQueueDays = Math.round((totalRemainingHours / (availableDailyDevHours || emp.workingHoursPerDay)) * 10) / 10;
    const dateAfterQueue = cursorUsedHours >= calendar.capacity(cursor) && cursor !== lastScheduleDate ? dayAfter(cursor) : cursor;
    const nextAvailableDate = emp.active && (cursor !== lastScheduleDate || cursorUsedHours < calendar.capacity(cursor))
      ? calendar.nextWorkDate(later(dateAfterQueue, emp.availabilityDate)) : undefined;
    const isOnLeaveToday = emp.leaveDates.includes(todayIso);
    const status: EmployeeScheduleSummary['status'] = !emp.active ? 'inactive'
      : isOnLeaveToday ? 'on_leave'
      : activeAssignments.length || calendar.dailyHours(todayIso) === 0 ? 'busy' : 'available';

    employeeSummaries[emp.id] = {
      employee: emp,
      status,
      activeAssignments,
      queuedAssignments,
      allAssignments: scheduledForEmp,
      activeMaintenance: empMaintenance,
      currentProjectNames: activeAssignments.map((a) => a.project.name),
      currentProjectCompletionDate: (activeAssignments[0] ?? queuedAssignments[0])?.computedEndDate,
      busyUntilDate,
      nextAvailableDate,
      totalRemainingHours,
      totalQueueDays,
      weeklyMaintenanceHoursReserved: Math.round(calendar.reserved(todayIso) * 10) / 10,
      availableDailyDevHours,
      isAvailableToday: status === 'available' && calendar.capacity(todayIso) > 0 && (!emp.availabilityDate || emp.availabilityDate <= todayIso),
    };
  }

  // Build project forecasts
  const projectForecasts: Record<string, ProjectForecastSummary> = {};
  for (const project of projects) {
    const stageOp: OperationalStage | null =
      project.currentStage === 'designing' ||
      project.currentStage === 'development' ||
      project.currentStage === 'qa'
        ? project.currentStage
        : null;

    const stageAssignments = stageOp
      ? allScheduledAssignments.filter(
          (a) => a.projectId === project.id && a.stage === stageOp
        )
      : [];

    const activeMaint = activeMaintenanceByProject.get(project.id);
    const maintenanceStatusDate = project.overallStatus === 'paused' ? project.pausedAt ?? todayIso : todayIso;
    const maintenanceEndIfResumed = activeMaint && format(addDays(activeMaint.endDate,
      Math.max(0, differenceInCalendarDays(todayIso, maintenanceStatusDate))), 'yyyy-MM-dd');

    let assignedEmployees: Employee[] = [];
    if (stageOp) {
      const ids = Array.from(new Set(stageAssignments.map((a) => a.employeeId)));
      assignedEmployees = ids
        .map((id) => employeeMap.get(id))
        .filter((e): e is Employee => Boolean(e));
    } else if (project.currentStage === 'maintenance' && activeMaint) {
      assignedEmployees = activeMaint.developerIds
        .map((id) => employeeMap.get(id))
        .filter((e): e is Employee => Boolean(e));
    } else if (project.currentStage === 'completed') {
      const ids = Array.from(
        new Set([
          ...(project.history.designing?.assignedEmployeeIds || []),
          ...(project.history.development?.assignedEmployeeIds || []),
          ...(project.history.qa?.assignedEmployeeIds || []),
          ...(project.history.maintenance?.assignedEmployeeIds || []),
        ])
      );
      assignedEmployees = ids
        .map((id) => employeeMap.get(id))
        .filter((e): e is Employee => Boolean(e));
    }

    const isUnassigned = stageOp !== null && stageAssignments.length === 0;
    const unassignedStage = stageOp && isUnassigned ? project.history[stageOp] : undefined;
    const unassignedHours = stageOp && isUnassigned ? getStageWorkEstimate(project, stageOp) : 0;
    const unassignedWindow = unassignedHours > 0 ? addWorkingHoursFromDate(
      later(todayIso, unassignedStage?.actualStartDate ?? project.expectedStartDate), unassignedHours,
      settings.defaultDailyWorkingHours, settings.workingDays, settings.holidays, []
    ) : undefined;

    const currentStageStartDate =
      stageAssignments.length > 0
        ? stageAssignments.map((a) => a.computedStartDate).sort()[0]
        : project.currentStage === 'maintenance'
        ? activeMaint?.startDate
        : unassignedStage?.actualStartDate ?? unassignedWindow?.startDate;

    const currentStageEndDate =
      stageAssignments.length > 0
        ? stageAssignments
            .map((a) => a.computedEndDate)
            .sort()
            .slice(-1)[0]
        : project.currentStage === 'maintenance'
        ? maintenanceEndIfResumed
        : unassignedWindow?.endDate ?? unassignedStage?.expectedCompletionDate ?? project.finalCompletionDate;

    const currentStageRemainingHours =
      stageAssignments.length > 0
        ? stageAssignments.reduce((s, a) => s + a.remainingHours, 0)
        : project.currentStage === 'locked'
        ? project.designEstimateHours + project.devEstimateHours + project.qaEstimateHours
        : activeMaint?.remainingWorkloadAsOfDate ? activeMaint.totalEstimatedHours ?? 0 : unassignedHours;

    const isOverdue = stageAssignments.some((a) => a.isOverdue)
      || Boolean(project.overallStatus !== 'paused' && unassignedStage?.expectedCompletionDate && unassignedStage.expectedCompletionDate < todayIso);
    const hasScheduleImpact = stageAssignments.some(
      (a) => a.isOverdue || a.impactedByOverdue
    );

    // Forecast overall delivery (end of QA before Maintenance)
    let forecastOverallDeliveryDate: string | undefined;
    if (project.currentStage === 'completed') {
      forecastOverallDeliveryDate =
        project.history.qa?.actualCompletionDate ||
        project.history.development?.actualCompletionDate ||
        project.finalCompletionDate;
    } else if (project.currentStage === 'maintenance') {
      forecastOverallDeliveryDate =
        project.history.qa?.actualCompletionDate ||
        project.history.development?.actualCompletionDate ||
        activeMaint?.startDate;
    } else if (project.currentStage === 'qa') {
      forecastOverallDeliveryDate = currentStageEndDate;
    } else if (project.currentStage === 'development') {
      const baseEnd = currentStageEndDate || project.expectedStartDate || todayIso;
      if (project.qaEstimateHours > 0) {
        const qaRes = addWorkingHoursFromDate(
          format(addDays(parseISO(baseEnd), 1), 'yyyy-MM-dd'),
          project.qaEstimateHours,
          settings.defaultDailyWorkingHours,
          settings.workingDays,
          settings.holidays,
          []
        );
        forecastOverallDeliveryDate = qaRes.endDate;
      } else {
        forecastOverallDeliveryDate = baseEnd;
      }
    } else if (project.currentStage === 'designing') {
      const baseEnd = currentStageEndDate || project.expectedStartDate || todayIso;
      const tailHours = project.devEstimateHours + project.qaEstimateHours;
      if (tailHours > 0) {
        const tailRes = addWorkingHoursFromDate(
          format(addDays(parseISO(baseEnd), 1), 'yyyy-MM-dd'),
          tailHours,
          settings.defaultDailyWorkingHours,
          settings.workingDays,
          settings.holidays,
          []
        );
        forecastOverallDeliveryDate = tailRes.endDate;
      } else {
        forecastOverallDeliveryDate = baseEnd;
      }
    } else if (project.currentStage === 'locked') {
      const start = later(todayIso, project.expectedStartDate);
      const totalHrs =
        project.designEstimateHours + project.devEstimateHours + project.qaEstimateHours;
      if (totalHrs > 0) {
        const res = addWorkingHoursFromDate(
          start,
          totalHrs,
          settings.defaultDailyWorkingHours,
          settings.workingDays,
          settings.holidays,
          []
        );
        forecastOverallDeliveryDate = res.endDate;
      }
    }

    let maintenanceElapsedDays: number | undefined;
    let maintenanceTotalDays: number | undefined;
    let maintenanceRemainingDays: number | undefined;
    if (activeMaint) {
      maintenanceTotalDays = Math.max(
        1,
        differenceInCalendarDays(
          parseISO(activeMaint.endDate),
          parseISO(activeMaint.startDate)
        )
      );
      maintenanceElapsedDays = Math.max(
        0,
        Math.min(
          maintenanceTotalDays,
          differenceInCalendarDays(
            parseISO(maintenanceStatusDate),
            parseISO(activeMaint.startDate)
          )
        )
      );
      maintenanceRemainingDays = differenceInCalendarDays(
        parseISO(activeMaint.endDate),
        parseISO(maintenanceStatusDate)
      );
    }

    projectForecasts[project.id] = {
      project,
      currentStageAssignments: stageAssignments,
      assignedEmployees,
      isUnassigned,
      isOverdue,
      hasScheduleImpact,
      currentStageStartDate,
      currentStageEndDate,
      currentStageRemainingHours,
      forecastOverallDeliveryDate,
      activeMaintenance: activeMaint,
      maintenanceElapsedDays,
      maintenanceTotalDays,
      maintenanceRemainingDays,
    };
  }

  // Maintenance notifications
  const notifications: MaintenanceNotification[] = [];
  for (const rec of maintenanceRecords) {
    const project = projectMap.get(rec.projectId);
    if (!project || project.overallStatus === 'paused') continue;
    const liveStatus = computeMaintenanceLiveStatus(rec, settings, todayIso);
    const daysLeft = differenceInCalendarDays(
      parseISO(rec.endDate),
      parseISO(todayIso)
    );

    if (liveStatus === 'completed' || project.currentStage === 'completed') {
      if (
        rec.completedAt &&
        Math.abs(differenceInCalendarDays(parseISO(todayIso), parseISO(rec.completedAt))) <= 7
      ) {
        const id = `maint_completed_${rec.id}`;
        if (!state.dismissedNotificationIds.includes(id)) {
          notifications.push({
            id,
            projectId: project.id,
            projectName: project.name,
            clientName: project.clientName,
            type: 'completed',
            title: `${project.name} maintenance completed`,
            description: `Moved to Completed Projects (${rec.endDate}).`,
            date: rec.completedAt,
            severity: 'success',
          });
        }
      }
      continue;
    }

    if (daysLeft === 0) {
      const id = `maint_today_${rec.id}_${todayIso}`;
      if (!state.dismissedNotificationIds.includes(id)) {
        notifications.push({
          id,
          projectId: project.id,
          projectName: project.name,
          clientName: project.clientName,
          type: 'expires_today',
          title: `${project.name} maintenance expires today`,
          description: `Committed maintenance ends today (${rec.endDate}). Extend or let auto-complete.`,
          date: rec.endDate,
          severity: 'urgent',
        });
      }
    } else if (daysLeft > 0 && daysLeft <= settings.maintenanceUrgentDays) {
      const id = `maint_3d_${rec.id}_${rec.endDate}`;
      if (!state.dismissedNotificationIds.includes(id)) {
        notifications.push({
          id,
          projectId: project.id,
          projectName: project.name,
          clientName: project.clientName,
          type: 'expiring_3d',
          title: `${project.name} expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`,
          description: `Ends ${rec.endDate} · Client: ${project.clientName}.`,
          date: rec.endDate,
          severity: 'urgent',
        });
      }
    } else if (daysLeft > settings.maintenanceUrgentDays && daysLeft <= settings.maintenanceWarningDays) {
      const id = `maint_7d_${rec.id}_${rec.endDate}`;
      if (!state.dismissedNotificationIds.includes(id)) {
        notifications.push({
          id,
          projectId: project.id,
          projectName: project.name,
          clientName: project.clientName,
          type: 'expiring_7d',
          title: `${project.name} expires in ${daysLeft} days`,
          description: `Ends ${rec.endDate} · Client: ${project.clientName}.`,
          date: rec.endDate,
          severity: 'warning',
        });
      }
    }

    if (
      Math.abs(differenceInCalendarDays(parseISO(todayIso), parseISO(rec.startDate))) <= 2
    ) {
      const id = `maint_started_${rec.id}`;
      if (!state.dismissedNotificationIds.includes(id)) {
        notifications.push({
          id,
          projectId: project.id,
          projectName: project.name,
          clientName: project.clientName,
          type: 'started',
          title: `${project.name} maintenance started`,
          description: `Active from ${rec.startDate} to ${rec.endDate}.`,
          date: rec.startDate,
          severity: 'info',
        });
      }
    }
  }

  return {
    employeeSummaries,
    projectForecasts,
    scheduledAssignments: allScheduledAssignments,
    notifications,
  };
}

export function previewNewAssignment(
  state: OperationsState,
  scheduleData: ComputedScheduleData,
  params: {
    employeeId: string;
    durationHours: number;
    projectId?: string;
    stage?: OperationalStage;
    assignmentId?: string;
  },
  referenceDateIso?: string
): AssignmentPreviewResult | null {
  const todayIso = getTodayIso(referenceDateIso);
  const employee = state.employees.find((item) => item.id === params.employeeId);
  if (!employee) return null;

  const existing = state.assignments.find((item) => item.id === params.assignmentId);
  const project = state.projects.find((item) => item.id === (existing?.projectId ?? params.projectId));
  const stage = existing?.stage ?? params.stage ?? 'development';
  const pendingStage = (stage: LifecycleStage): StageHistoryRecord => ({
    stage, status: 'pending', assignedEmployeeIds: [], estimatedHours: 0,
  });
  const previewProject: Project = project
    ? { ...project, currentStage: stage }
    : {
        id: '__preview_project__',
        name: 'Assignment preview',
        clientName: '',
        lockedDate: todayIso,
        priority: 'medium',
        currentStage: stage,
        overallStatus: 'active',
        designEstimateHours: 0,
        devEstimateHours: 0,
        qaEstimateHours: 0,
        defaultMaintenanceMonths: state.settings.defaultMaintenanceDurationMonths,
        history: {
          locked: pendingStage('locked'),
          designing: pendingStage('designing'),
          development: pendingStage('development'),
          qa: pendingStage('qa'),
          maintenance: pendingStage('maintenance'),
          completed: pendingStage('completed'),
        },
        createdAt: todayIso,
        updatedAt: todayIso,
      };
  const previewAssignment: Assignment = existing
    ? existing.employeeId === employee.id
      ? existing
      : moveAssignmentToEmployee(existing, employee.id, todayIso)
    : {
        id: '__preview_assignment__',
        projectId: previewProject.id,
        employeeId: employee.id,
        stage,
        status: 'queued',
        queuePosition: Number.MAX_SAFE_INTEGER,
        estimatedHours: params.durationHours,
        remainingHours: params.durationHours,
        executionMode: 'sequential',
        assignedDate: todayIso,
      };
  const revisedState = {
    ...state,
    projects: [...state.projects.filter((item) => item.id !== previewProject.id), previewProject],
    assignments: [...state.assignments.filter((item) => item.id !== previewAssignment.id), previewAssignment],
  };
  const revisedSummary = computeFullSchedule(revisedState, todayIso).employeeSummaries[employee.id];
  const scheduled = revisedSummary.allAssignments.find((item) => item.id === previewAssignment.id);
  if (!scheduled) return null;
  const paused = scheduled.status === 'paused' || scheduled.project.overallStatus === 'paused';

  return {
    employeeId: employee.id,
    employeeName: employee.name,
    projectDurationHours: previewAssignment.remainingHours,
    queuePosition: scheduled.queuePosition,
    expectedStartDate: paused ? undefined : scheduled.computedStartDate,
    expectedCompletionDate: paused ? undefined : scheduled.computedEndDate,
    currentBusyUntilDate: scheduleData.employeeSummaries[employee.id]?.busyUntilDate,
    revisedBusyUntilDate: revisedSummary.busyUntilDate,
    revisedNextAvailableDate: revisedSummary.nextAvailableDate,
  };
}

export function getDateGroupLabel(
  dateIso: string | undefined,
  todayIso: string
): 'Overdue' | 'Today' | 'Tomorrow' | 'This Week' | 'Next Week' | 'Later' | 'Unscheduled' {
  if (!dateIso) return 'Unscheduled';
  const d = parseISO(dateIso);
  const t = parseISO(todayIso);
  const diff = differenceInCalendarDays(d, t);

  if (diff < 0) return 'Overdue';
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';

  const endThisWeek = endOfWeek(t, { weekStartsOn: 1 });
  const endNextWeek = addDays(endThisWeek, 7);

  if (!isAfter(d, endThisWeek)) return 'This Week';
  if (!isAfter(d, endNextWeek)) return 'Next Week';
  return 'Later';
}

export function getWeekBounds(todayIso: string): {
  thisWeekStart: string;
  thisWeekEnd: string;
  nextWeekStart: string;
  nextWeekEnd: string;
} {
  const t = parseISO(todayIso);
  const thisStart = startOfWeek(t, { weekStartsOn: 1 });
  const thisEnd = endOfWeek(t, { weekStartsOn: 1 });
  const nextStart = addDays(thisEnd, 1);
  const nextEnd = addDays(thisEnd, 7);
  return {
    thisWeekStart: format(thisStart, 'yyyy-MM-dd'),
    thisWeekEnd: format(thisEnd, 'yyyy-MM-dd'),
    nextWeekStart: format(nextStart, 'yyyy-MM-dd'),
    nextWeekEnd: format(nextEnd, 'yyyy-MM-dd'),
  };
}

export function isStageActiveOrCompleted(
  stage: LifecycleStage,
  project: Project
): boolean {
  const entry = project.history[stage];
  return Boolean(entry && entry.status !== 'pending');
}
