import { isDeepStrictEqual } from 'node:util';
import { canAssign, employeeRole, operationalRoles, stageDepartment } from '../employee-roles';
import { normalizeEmployeeQueues } from '../queue-order';
import { computeFullSchedule } from '../scheduling-engine';
import type { OperationsState } from '../types';
import type { OperationsPatch } from '../workspace';
import { HttpError } from './http';

export function mergeRecords<T extends { id: string }>(current: T[], put: T[], remove: string[] = []) {
  const records = new Map(current.map((item) => [item.id, item]));
  remove.forEach((id) => records.delete(id));
  put.forEach((item) => records.set(item.id, item));
  return [...records.values()];
}

export function applyOperationsPatch(current: OperationsState, patch: OperationsPatch): OperationsState {
  return {
    ...current,
    projects: patch.projects ? mergeRecords(current.projects, patch.projects.put, patch.projects.remove) : current.projects,
    employees: patch.employees ? mergeRecords(current.employees, patch.employees.put, patch.employees.remove) : current.employees,
    assignments: patch.assignments ? mergeRecords(current.assignments, patch.assignments.put, patch.assignments.remove) : current.assignments,
    maintenanceRecords: patch.maintenanceRecords
      ? mergeRecords(current.maintenanceRecords, patch.maintenanceRecords.put, patch.maintenanceRecords.remove) : current.maintenanceRecords,
    settings: patch.settings ?? current.settings,
    dismissedNotificationIds: patch.dismissedNotificationIds ?? current.dismissedNotificationIds,
  };
}

export function validateOperations(current: OperationsState, next: OperationsState, today: string, importing = false) {
  const projects = new Map(next.projects.map((item) => [item.id, item]));
  const employees = new Map(next.employees.map((item) => [item.id, item]));
  const priorAssignments = new Map(current.assignments.map((item) => [item.id, item]));
  const priorProjects = new Map(current.projects.map((item) => [item.id, item]));
  const priorMaintenance = new Map(current.maintenanceRecords.map((item) => [item.id, item]));
  const activeAssignments = new Set<string>();

  for (const project of next.projects) {
    if (project.overallStatus !== 'archived' && (project.currentStage === 'completed') !== (project.overallStatus === 'completed')) {
      throw new HttpError(422, 'The project stage and completion status must agree.');
    }
    for (const entry of Object.values(project.history)) {
      const existing = priorProjects.get(project.id)?.history[entry.stage].assignedEmployeeIds;
      if (entry.assignedEmployeeIds.some((id) => !employees.has(id) && !existing?.includes(id)
        && !(importing && ['completed', 'skipped', 'returned'].includes(entry.status)))) {
        throw new HttpError(422, 'Project history refers to an employee outside this workspace.');
      }
    }
  }
  for (const assignment of next.assignments) {
    const employee = employees.get(assignment.employeeId);
    const project = projects.get(assignment.projectId);
    const previous = priorAssignments.get(assignment.id);
    if (!employee || !project) throw new HttpError(422, 'Choose a project and an employee from this workspace.');
    if (assignment.status === 'completed' || project.overallStatus === 'archived' || project.currentStage === 'completed') continue;
    const category = stageDepartment[assignment.stage];
    const roleAllowed = employeeRole(employee) === operationalRoles[category] || employee.additionalRoles?.includes(category);
    if (!roleAllowed || (!employee.active && (previous?.employeeId !== employee.id || previous.stage !== assignment.stage) && !importing)) {
      throw new HttpError(422, 'Choose an eligible team member or reassign their existing projects before changing their role.');
    }
    if (assignment.executionMode === 'parallel' && (assignment.dailyAllocatedHours === undefined
      || assignment.dailyAllocatedHours <= 0 || assignment.dailyAllocatedHours > employee.workingHoursPerDay)) {
      if (previous?.employeeId !== assignment.employeeId || previous?.dailyAllocatedHours !== assignment.dailyAllocatedHours) {
        throw new HttpError(422, 'Parallel hours must fit within the employee’s working day.');
      }
    }
    const key = JSON.stringify([assignment.projectId, assignment.stage, employee.id]);
    if (activeAssignments.has(key)) throw new HttpError(422, 'This employee already has an assignment for the project stage.');
    activeAssignments.add(key);
  }

  const activeMaintenance = new Set<string>();
  for (const record of next.maintenanceRecords) {
    const project = projects.get(record.projectId);
    const previous = priorMaintenance.get(record.id);
    if (!project) throw new HttpError(422, 'Maintenance requires a project in this workspace.');
    if (record.status !== 'completed' && project.currentStage === 'maintenance') {
      if (activeMaintenance.has(project.id)) throw new HttpError(422, 'This project already has an active maintenance period.');
      activeMaintenance.add(project.id);
      for (const id of record.developerIds) {
        const employee = employees.get(id);
        if ((!employee || !canAssign(employee, 'developers')) && !previous?.developerIds.includes(id)) {
          throw new HttpError(422, 'Choose an active maintenance developer in this workspace.');
        }
      }
    }
  }

  const normalized = normalizeEmployeeQueues(next, today);
  const changedAllocation = normalized.assignments.some((assignment) => {
    const old = priorAssignments.get(assignment.id);
    return assignment.executionMode === 'parallel' && assignment.status === 'in_progress'
      && (!old || old.status !== assignment.status || old.employeeId !== assignment.employeeId
        || old.executionMode !== assignment.executionMode || old.dailyAllocatedHours !== assignment.dailyAllocatedHours);
  });
  if (changedAllocation && !importing) {
    const schedules = computeFullSchedule(normalized, today).employeeSummaries;
    const prior = computeFullSchedule(current, today).employeeSummaries;
    for (const [id, summary] of Object.entries(schedules)) {
      if (summary.parallelOverCapacity && summary.parallelDailyHoursSum > (prior[id]?.parallelDailyHoursSum ?? 0) + 0.01) {
        throw new HttpError(422, `Parallel assignments exceed ${summary.employee.name}’s available daily hours.`);
      }
    }
  }
  return normalized;
}

export function operationActivity(before: OperationsState, after: OperationsState) {
  const events: { entity: string; recordId: string; projectId?: string; action: string; details?: object }[] = [];
  for (const group of ['projects', 'employees', 'assignments', 'maintenanceRecords'] as const) {
    const old = new Map(before[group].map((item) => [item.id, item]));
    const updated = new Set(after[group].map((item) => item.id));
    for (const item of after[group]) {
      const previous = old.get(item.id);
      if (isDeepStrictEqual(previous, item)) continue;
      let details;
      if ('currentStage' in item && previous && 'currentStage' in previous && item.currentStage !== previous.currentStage) {
        details = { from: previous.currentStage, to: item.currentStage, stageHistory: previous.history[previous.currentStage] };
      }
      if ('endDate' in item && previous && 'endDate' in previous && item.endDate !== previous.endDate) {
        details = { previousEndDate: previous.endDate, endDate: item.endDate, extensionCount: item.extendedCount };
      }
      const projectId = group === 'projects' ? item.id : 'projectId' in item ? item.projectId : undefined;
      events.push({ entity: group, recordId: item.id, projectId, action: previous ? 'updated' : 'created', details });
    }
    for (const id of old.keys()) if (!updated.has(id)) events.push({ entity: group, recordId: id, action: 'deleted' });
  }
  return events;
}
