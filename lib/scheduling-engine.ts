import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  endOfWeek,
  format,
  isAfter,
  isBefore,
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
import { compareQueueDeadlines, isQueuedWorkVisible, moveAssignmentToEmployee, normalizeEmployeeQueues } from './queue-order';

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
      return Math.round(safeVal * 10) / 10;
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

export function nextWorkingDate(
  fromIso: string,
  workingDays: number[],
  holidays: { date: string }[],
  leaveDates: string[]
): string {
  let cursor = parseISO(fromIso);
  for (let i = 0; i < 366; i++) {
    const iso = format(cursor, 'yyyy-MM-dd');
    if (isWorkingDate(iso, workingDays, holidays, leaveDates)) {
      return iso;
    }
    cursor = addDays(cursor, 1);
  }
  return fromIso;
}

export function addWorkingHoursFromDate(
  startIso: string,
  hoursNeeded: number,
  dailyCapacityHours: number,
  workingDays: number[],
  holidays: { date: string }[],
  leaveDates: string[]
): { startDate: string; endDate: string } {
  const safeDaily = Math.max(0.5, dailyCapacityHours);
  const startDate = nextWorkingDate(startIso, workingDays, holidays, leaveDates);

  if (hoursNeeded <= 0) {
    return { startDate, endDate: startDate };
  }

  let remaining = hoursNeeded;
  let cursor = parseISO(startDate);
  let lastWorkDate = startDate;

  for (let i = 0; i < 730 && remaining > 0.001; i++) {
    const iso = format(cursor, 'yyyy-MM-dd');
    if (isWorkingDate(iso, workingDays, holidays, leaveDates)) {
      remaining -= safeDaily;
      lastWorkDate = iso;
    }
    if (remaining > 0.001) {
      cursor = addDays(cursor, 1);
    }
  }

  return { startDate, endDate: lastWorkDate };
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
    if (!project || project.currentStage !== 'maintenance' || project.overallStatus === 'archived') {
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

export function computeFullSchedule(
  state: OperationsState,
  referenceDateIso?: string
): ComputedScheduleData {
  const todayIso = getTodayIso(referenceDateIso);
  const { employees, projects, assignments, maintenanceRecords, settings } = state;

  const projectMap = new Map<string, Project>();
  projects.forEach((p) => projectMap.set(p.id, p));

  const employeeMap = new Map<string, Employee>();
  employees.forEach((e) => employeeMap.set(e.id, e));

  const activeMaintenanceByProject = new Map<string, MaintenanceRecord>();
  maintenanceRecords.forEach((rec) => {
    const liveStatus = computeMaintenanceLiveStatus(rec, settings, todayIso);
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
    const empWorkingDays =
      emp.workingDays && emp.workingDays.length > 0
        ? emp.workingDays
        : settings.workingDays;
    const baseDailyHours =
      emp.workingHoursPerDay > 0
        ? emp.workingHoursPerDay
        : settings.defaultDailyWorkingHours;

    // Active maintenance records involving this employee
    const empMaintenance = maintenanceRecords
      .map((rec) => ({
        ...rec,
        status: computeMaintenanceLiveStatus(rec, settings, todayIso),
      }))
      .filter(
        (rec) =>
          rec.developerIds.includes(emp.id) &&
          rec.status !== 'completed' &&
          rec.status !== 'expired' &&
          projectMap.get(rec.projectId)?.currentStage === 'maintenance'
      )
      .sort((a, b) => compareQueueDeadlines(a.endDate, b.endDate));

    const weeklyMaintHours = empMaintenance.reduce(
      (sum, rec) => sum + computeRecordReservedWeeklyHours(rec),
      0
    );
    const dailyMaintDeduction =
      weeklyMaintHours / Math.max(1, empWorkingDays.length);
    const availableDailyDevHours = Math.max(
      1,
      Math.round((baseDailyHours - dailyMaintDeduction) * 100) / 100
    );

    const empRawAssignments = assignments
      .filter((a) => a.employeeId === emp.id && isQueuedWorkVisible(a, projectMap.get(a.projectId)))
      .sort((a, b) => a.queuePosition - b.queuePosition);

    const earliestStartBase =
      emp.availabilityDate && isAfter(parseISO(emp.availabilityDate), parseISO(todayIso))
        ? emp.availabilityDate
        : todayIso;

    // Split non-paused vs paused
    const schedulable = empRawAssignments.filter((a) => {
      const proj = projectMap.get(a.projectId);
      return a.status !== 'paused' && proj?.overallStatus !== 'paused';
    });

    const parallelActives = schedulable.filter(
      (a) => a.executionMode === 'parallel' && a.status === 'in_progress'
    );

    const parallelDailyHoursSum = parallelActives.reduce(
      (sum, a) => sum + (a.dailyAllocatedHours || availableDailyDevHours),
      0
    );
    const parallelOverCapacity =
      parallelActives.length > 0 && parallelDailyHoursSum > availableDailyDevHours + 0.01;

    const scheduledForEmp: ScheduledAssignment[] = [];
    let cursorIso = earliestStartBase;
    let sawOverdueBefore = false;

    // Schedule parallel active assignments concurrently first
    let maxParallelEnd = cursorIso;
    for (const a of parallelActives) {
      const proj = projectMap.get(a.projectId)!;
      const allocDaily = Math.max(
        0.5,
        a.dailyAllocatedHours || availableDailyDevHours
      );
      const startBase =
        a.actualStartDate && !isAfter(parseISO(a.actualStartDate), parseISO(todayIso))
          ? todayIso
          : earliestStartBase;
      const { endDate } = addWorkingHoursFromDate(
        startBase,
        a.remainingHours,
        allocDaily,
        empWorkingDays,
        settings.holidays,
        emp.leaveDates
      );

      const expectedRef = a.expectedCompletionDate || endDate;
      const isOverdue = Boolean(
        a.expectedCompletionDate &&
          isBefore(parseISO(a.expectedCompletionDate), parseISO(todayIso)) &&
          a.status !== 'completed'
      );
      const finalEnd =
        isOverdue && isBefore(parseISO(expectedRef), parseISO(todayIso))
          ? a.expectedCompletionDate!
          : endDate;

      if (isAfter(parseISO(endDate), parseISO(maxParallelEnd))) {
        maxParallelEnd = endDate;
      }
      if (isOverdue) sawOverdueBefore = true;

      scheduledForEmp.push({
        ...a,
        project: proj,
        employee: emp,
        computedStartDate: a.actualStartDate || startBase,
        computedEndDate: finalEnd,
        effectiveDailyHours: allocDaily,
        isOverdue,
        impactedByOverdue: false,
      });
    }

    if (parallelActives.length > 0) {
      cursorIso = nextWorkingDate(
        format(addDays(parseISO(maxParallelEnd), 1), 'yyyy-MM-dd'),
        empWorkingDays,
        settings.holidays,
        emp.leaveDates
      );
    }

    // Schedule remaining sequential assignments in queue order
    const sequentialItems = schedulable.filter(
      (a) => !(a.executionMode === 'parallel' && a.status === 'in_progress')
    );

    for (let idx = 0; idx < sequentialItems.length; idx++) {
      const a = sequentialItems[idx];
      const proj = projectMap.get(a.projectId)!;
      const isFirstActive = idx === 0 && parallelActives.length === 0;

      const isOverdue = Boolean(
        (a.status === 'in_progress' || isFirstActive) &&
          a.expectedCompletionDate &&
          isBefore(parseISO(a.expectedCompletionDate), parseISO(todayIso)) &&
          a.status !== 'completed'
      );

      const startFrom =
        isFirstActive && a.actualStartDate && !isAfter(parseISO(a.actualStartDate), parseISO(todayIso))
          ? todayIso
          : cursorIso;

      const { startDate, endDate } = addWorkingHoursFromDate(
        startFrom,
        a.remainingHours,
        availableDailyDevHours,
        empWorkingDays,
        settings.holidays,
        emp.leaveDates
      );

      const displayStart = a.actualStartDate || startDate;
      const displayEnd =
        isOverdue && a.expectedCompletionDate ? a.expectedCompletionDate : endDate;

      const effectiveAdvanceEnd = isOverdue ? todayIso : endDate;
      cursorIso = nextWorkingDate(
        format(addDays(parseISO(effectiveAdvanceEnd), 1), 'yyyy-MM-dd'),
        empWorkingDays,
        settings.holidays,
        emp.leaveDates
      );

      scheduledForEmp.push({
        ...a,
        project: proj,
        employee: emp,
        computedStartDate: displayStart,
        computedEndDate: displayEnd,
        effectiveDailyHours: availableDailyDevHours,
        isOverdue,
        impactedByOverdue: !isOverdue && sawOverdueBefore,
      });

      if (isOverdue) {
        sawOverdueBefore = true;
      }
    }

    // Include paused items at the bottom for display without consuming calendar
    const pausedItems = empRawAssignments.filter((a) => {
      const proj = projectMap.get(a.projectId);
      return a.status === 'paused' || proj?.overallStatus === 'paused';
    });
    for (const a of pausedItems) {
      const proj = projectMap.get(a.projectId)!;
      scheduledForEmp.push({
        ...a,
        project: proj,
        employee: emp,
        computedStartDate: a.scheduledStartDate || todayIso,
        computedEndDate: a.expectedCompletionDate || todayIso,
        effectiveDailyHours: availableDailyDevHours,
        isOverdue: false,
        impactedByOverdue: false,
      });
    }

    // Sort back by queuePosition
    scheduledForEmp.sort((a, b) => a.queuePosition - b.queuePosition);
    allScheduledAssignments.push(...scheduledForEmp);

    const activeAssignments = scheduledForEmp.filter(
      (a) => a.status === 'in_progress'
    );
    const queuedAssignments = scheduledForEmp.filter(
      (a) => a.status === 'queued' || a.status === 'ready_for_next'
    );

    const nonPausedScheduled = scheduledForEmp.filter(
      (a) => a.status !== 'paused' && a.project.overallStatus !== 'paused'
    );
    const totalRemainingHours = nonPausedScheduled.reduce(
      (sum, a) => sum + a.remainingHours,
      0
    );
    const totalQueueDays =
      Math.round((totalRemainingHours / Math.max(1, availableDailyDevHours)) * 10) / 10;

    let currentProjectCompletionDate: string | undefined;
    if (activeAssignments.length > 0) {
      const sortedEnds = activeAssignments
        .map((a) => a.computedEndDate)
        .sort();
      currentProjectCompletionDate = sortedEnds[0];
    } else if (queuedAssignments.length > 0) {
      currentProjectCompletionDate = queuedAssignments[0].computedEndDate;
    }

    let busyUntilDate: string | undefined;
    if (nonPausedScheduled.length > 0) {
      const sortedAllEnds = nonPausedScheduled
        .map((a) => a.computedEndDate)
        .sort();
      busyUntilDate = sortedAllEnds[sortedAllEnds.length - 1];
    }

    const isOnLeaveToday = emp.leaveDates.includes(todayIso);
    let status: EmployeeScheduleSummary['status'] = 'available';
    if (!emp.active) {
      status = 'inactive';
    } else if (isOnLeaveToday) {
      status = 'on_leave';
    } else if (parallelOverCapacity) {
      status = 'overloaded';
    } else if (nonPausedScheduled.length > 0) {
      status = 'busy';
    }

    employeeSummaries[emp.id] = {
      employee: emp,
      status,
      activeAssignments,
      queuedAssignments,
      allAssignments: scheduledForEmp,
      activeMaintenance: empMaintenance,
      currentProjectNames: activeAssignments.map((a) => a.project.name),
      currentProjectCompletionDate,
      busyUntilDate,
      totalRemainingHours,
      totalQueueDays,
      parallelDailyHoursSum,
      parallelOverCapacity,
      weeklyMaintenanceHoursReserved: Math.round(weeklyMaintHours * 10) / 10,
      availableDailyDevHours,
      isAvailableToday: status === 'available',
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

    const currentStageStartDate =
      stageAssignments.length > 0
        ? stageAssignments.map((a) => a.computedStartDate).sort()[0]
        : project.currentStage === 'maintenance'
        ? activeMaint?.startDate
        : unassignedStage?.actualStartDate;

    const currentStageEndDate =
      stageAssignments.length > 0
        ? stageAssignments
            .map((a) => a.computedEndDate)
            .sort()
            .slice(-1)[0]
        : project.currentStage === 'maintenance'
        ? activeMaint?.endDate
        : unassignedStage?.expectedCompletionDate ?? project.finalCompletionDate;

    const currentStageRemainingHours =
      stageAssignments.length > 0
        ? stageAssignments.reduce((s, a) => s + a.remainingHours, 0)
        : project.currentStage === 'locked'
        ? project.designEstimateHours + project.devEstimateHours + project.qaEstimateHours
        : (activeMaint?.remainingWorkloadAsOfDate ? activeMaint.totalEstimatedHours : unassignedStage?.remainingHours) ?? 0;

    const isOverdue = stageAssignments.some((a) => a.isOverdue)
      || Boolean(unassignedStage?.expectedCompletionDate && unassignedStage.expectedCompletionDate < todayIso);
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
      const start = project.expectedStartDate || todayIso;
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
            parseISO(todayIso),
            parseISO(activeMaint.startDate)
          )
        )
      );
      maintenanceRemainingDays = differenceInCalendarDays(
        parseISO(activeMaint.endDate),
        parseISO(todayIso)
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
    if (!project) continue;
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
    executionMode?: 'sequential' | 'parallel';
    dailyAllocatedHours?: number;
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
  const parallel = params.executionMode === 'parallel';
  const previewAssignment: Assignment = existing
    ? existing.employeeId === employee.id
      ? existing
      : moveAssignmentToEmployee(existing, employee.id, todayIso)
    : {
        id: '__preview_assignment__',
        projectId: previewProject.id,
        employeeId: employee.id,
        stage,
        status: parallel ? 'in_progress' : 'queued',
        queuePosition: Number.MAX_SAFE_INTEGER,
        estimatedHours: params.durationHours,
        remainingHours: params.durationHours,
        executionMode: parallel ? 'parallel' : 'sequential',
        dailyAllocatedHours: parallel ? params.dailyAllocatedHours || employee.workingHoursPerDay : undefined,
        assignedDate: todayIso,
        actualStartDate: parallel ? todayIso : undefined,
      };
  const revisedState = normalizeEmployeeQueues({
    ...state,
    projects: [...state.projects.filter((item) => item.id !== previewProject.id), previewProject],
    assignments: [...state.assignments.filter((item) => item.id !== previewAssignment.id), previewAssignment],
  }, todayIso);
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
    parallelOverCapacityWarning: parallel && revisedSummary.parallelOverCapacity
      ? `Parallel daily total (${revisedSummary.parallelDailyHoursSum}h/day) exceeds ${employee.name}'s ${revisedSummary.availableDailyDevHours}h/day capacity.`
      : undefined,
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
