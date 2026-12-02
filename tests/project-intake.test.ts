import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCapacityOutlook } from '../lib/capacity-outlook';
import { createEmptyState } from '../lib/operations-state';
import { checklistItems, checklistProgress, editChecklist, technicalChecklistGroups, templateChecklistIds, type ProjectChecklist } from '../lib/project-checklists';
import { buildProjectIntake, type ProjectIntake } from '../lib/project-intake';
import { operationPatch as operationsPatchSchema, operations as operationsBackupSchema } from '../lib/server/schemas';
import { applyAutomaticMaintenanceExpirations, applyProjectScheduleTransitions, computeFullSchedule, synchronizeEmployeeSchedules } from '../lib/scheduling-engine';
import type { Employee, OperationsState, ProjectOverallStatus } from '../lib/types';
import { operationsPatch } from '../lib/workspace';

const today = '2026-11-25';
const employee: Employee = {
  id: 'developer', name: 'Developer', initials: 'DE', category: 'developers', active: true,
  workingHoursPerDay: 8, workingDays: [1, 2, 3, 4, 5], leaveDates: [],
};

function intake(patch: Partial<ProjectIntake>) {
  let id = 0;
  return buildProjectIntake({
    name: 'Project', clientName: 'Client', lockedDate: '2026-09-01', priority: 'medium', currentStage: 'locked',
    designEstimateHours: 20, devEstimateHours: 40, qaEstimateHours: 10, defaultMaintenanceMonths: 1,
    assignees: {}, ...patch,
  }, today, () => String(++id));
}

test('starts existing development work and preserves the exact remaining hours across the selected developers', () => {
  const { project, assignments } = intake({
    currentStage: 'development', assignees: { development: ['developer', 'second', 'third'], qa: ['historical'] },
    actualStartDate: '2026-11-19', stageExpectedCompletionDate: '2026-11-30', remainingHours: 10,
  });
  assert.deepEqual(assignments.map((item) => item.remainingHours), [3.34, 3.33, 3.33]);
  assert.ok(assignments.every(({ status }) => status === 'in_progress'));
  assert.equal(project.history.designing.status, 'completed');
  assert.deepEqual(project.history.qa.assignedEmployeeIds, ['historical']);
  const state = { ...createEmptyState(), projects: [project], assignments, employees: [
    employee, { ...employee, id: 'second' }, { ...employee, id: 'third' },
  ] };
  const schedule = computeFullSchedule(state, today);
  assert.equal(schedule.scheduledAssignments[0].computedStartDate, '2026-11-19');
  assert.equal(schedule.scheduledAssignments[0].expectedCompletionDate, '2026-11-30');
  assert.equal(schedule.employeeSummaries.developer.status, 'busy');
  assert.equal(schedule.projectForecasts[project.id].currentStageRemainingHours, 10);
});

test('keeps an unassigned stage workload and dates visible without creating an employee reservation', () => {
  const { project, assignments } = intake({
    currentStage: 'qa', remainingHours: 0, actualStartDate: '2026-11-20', stageExpectedCompletionDate: '2026-11-30',
  });
  const schedule = computeFullSchedule({ ...createEmptyState(), projects: [project], assignments }, today);
  const forecast = schedule.projectForecasts[project.id];
  assert.equal(forecast.isUnassigned, true);
  assert.equal(forecast.currentStageStartDate, '2026-11-20');
  assert.equal(forecast.currentStageEndDate, '2026-11-30');
  assert.equal(project.history.qa.remainingHours, 0);
  assert.deepEqual(assignments, []);
});

test('uses the original maintenance window and reserves its remaining workload over the time left', () => {
  const { project, assignments, maintenanceRecord } = intake({
    currentStage: 'maintenance', remainingHours: 15,
    maintenance: { developerIds: [employee.id], startDate: '2026-09-01', endDate: '2026-11-30' },
  });
  assert.ok(maintenanceRecord);
  const state = { ...createEmptyState(), projects: [project], assignments, maintenanceRecords: [maintenanceRecord], employees: [employee] };
  const schedule = computeFullSchedule(state, today);
  const coverage = schedule.employeeSummaries.developer;
  assert.equal(coverage.activeMaintenance[0].startDate, '2026-09-01');
  assert.equal(coverage.activeMaintenance[0].endDate, '2026-11-30');
  assert.equal(coverage.availableDailyDevHours, 5);
  assert.equal(applyAutomaticMaintenanceExpirations(state, '2026-12-01').projects[0].finalCompletionDate, '2026-11-30');
});

test('records a completed project without adding work to a queue', () => {
  const { project, assignments, maintenanceRecord } = intake({
    currentStage: 'completed', completionDate: '2026-11-20', assignees: { development: [employee.id] },
  });
  assert.equal(project.finalCompletionDate, '2026-11-20');
  assert.equal(project.history.completed.actualCompletionDate, '2026-11-20');
  assert.deepEqual(project.history.development.assignedEmployeeIds, [employee.id]);
  assert.deepEqual(assignments, []);
  assert.equal(maintenanceRecord, undefined);
});

function developerQueue(...hours: number[]): OperationsState {
  const entries = hours.map((estimate, index) => {
    const { project, assignments } = intake({ currentStage: 'development', name: `Project ${index + 1}`,
      devEstimateHours: estimate, qaEstimateHours: 0, assignees: { development: [employee.id] } });
    const position = index + 1;
    return { project: { ...project, id: `project-${position}` }, assignment: {
      ...assignments[0], id: `assignment-${position}`, projectId: `project-${position}`, queuePosition: position,
    } };
  });
  return { ...createEmptyState(), employees: [employee], projects: entries.map(({ project }) => project),
    assignments: entries.map(({ assignment }) => assignment) };
}

function changeStatus(state: OperationsState, status: ProjectOverallStatus, date: string) {
  const current = synchronizeEmployeeSchedules(state, date);
  return synchronizeEmployeeSchedules(applyProjectScheduleTransitions(current, {
    ...current, projects: current.projects.map((project, index) => index ? project : { ...project, overallStatus: status }),
  }, date), date);
}

test('preserves five working days when a project is paused for three working days', () => {
  const initial = synchronizeEmployeeSchedules(developerQueue(48, 24), today);
  assert.equal(computeFullSchedule(initial, today).projectForecasts['project-1'].currentStageEndDate, '2026-12-02');
  const paused = changeStatus(initial, 'paused', '2026-11-26');
  assert.equal(paused.assignments[0].remainingHours, 40);
  const during = computeFullSchedule(paused, '2026-11-27');
  assert.equal(during.employeeSummaries.developer.totalRemainingHours, 56);
  assert.equal(during.employeeSummaries.developer.activeAssignments[0].projectId, 'project-2');
  assert.equal(during.projectForecasts['project-1'].currentStageEndDate, '2026-12-07');
  const resumed = changeStatus(paused, 'active', '2026-12-01');
  assert.equal(resumed.assignments[0].remainingHours, 40);
  assert.equal(resumed.assignments[1].status, 'ready_for_next');
  const summary = computeFullSchedule(resumed, '2026-12-01').employeeSummaries.developer;
  assert.equal(summary.activeAssignments[0].computedStartDate, '2026-12-01');
  assert.equal(summary.activeAssignments[0].computedEndDate, '2026-12-07');
  assert.equal(summary.totalRemainingHours, 40);
});

test('accounts for a single active assignment, including legacy parallel work and missed refreshes', () => {
  const input = developerQueue(...Array<number>(10).fill(16));
  input.assignments[0] = { ...input.assignments[0], status: 'in_progress', executionMode: 'parallel', dailyAllocatedHours: 4 };
  input.assignments[1] = { ...input.assignments[1], status: 'in_progress', executionMode: 'parallel', dailyAllocatedHours: 4 };
  input.settings = { ...input.settings, holidays: [{ date: '2026-11-26', label: 'Holiday' }] };
  input.employees = [{ ...employee, leaveDates: ['2026-11-27'] }];
  const initial = synchronizeEmployeeSchedules(input, today);
  assert.equal(initial.assignments.filter((item) => item.status === 'in_progress').length, 1);
  assert.ok(initial.assignments.every((item) => item.executionMode === 'sequential'));
  const following = synchronizeEmployeeSchedules(initial, '2026-12-02');
  assert.deepEqual(following.assignments.map((item) => item.remainingHours), [0, 8, 16, 16, 16, 16, 16, 16, 16, 16]);
  assert.equal(following.assignments[1].status, 'in_progress');
  assert.equal(synchronizeEmployeeSchedules(following, '2026-12-02'), following);
  const forecast = computeFullSchedule(following, '2026-12-02').employeeSummaries.developer;
  assert.equal(forecast.activeAssignments.length, 1);
  assert.equal(forecast.totalRemainingHours, 136);
  assert.equal(forecast.queuedAssignments[0].computedStartDate, '2026-12-03');
});

test('reprioritizes queued hours and leaves a resumed project queued while a replacement is active', () => {
  const initial = synchronizeEmployeeSchedules(developerQueue(16, 32, 7.5), today);
  const paused = changeStatus(initial, 'paused', today);
  const resumed = changeStatus(paused, 'active', '2026-11-26');
  const schedule = computeFullSchedule({ ...resumed, projects: resumed.projects.map((project, index) =>
    index === 2 ? { ...project, priority: 'urgent' } : project) }, '2026-11-26');
  const summary = schedule.employeeSummaries.developer;
  assert.equal(summary.activeAssignments[0].projectId, 'project-2');
  assert.deepEqual(summary.queuedAssignments.map((item) => item.projectId), ['project-3', 'project-1']);
  assert.equal(summary.queuedAssignments[0].computedEndDate, '2026-12-01');
  assert.equal(summary.queuedAssignments[0].remainingHours, 7.5);
  assert.equal(summary.queuedAssignments[1].remainingHours, 16);
});

test('schedules short assignments in sequence within the same working day', () => {
  const initial = synchronizeEmployeeSchedules(developerQueue(1.25, 2.75, 6), today);
  const summary = computeFullSchedule(initial, today).employeeSummaries.developer;
  assert.equal(summary.activeAssignments.length, 1);
  assert.deepEqual(summary.allAssignments.map((item) => [item.remainingWorkStartDate, item.firstDayStartHour, item.lastDayEndHour]), [
    [today, 0, 1.25], [today, 1.25, 4], [today, 4, 2],
  ]);
  assert.equal(summary.nextAvailableDate, '2026-11-26');
  const tomorrow = synchronizeEmployeeSchedules(initial, '2026-11-26');
  assert.deepEqual(tomorrow.assignments.map((item) => [item.status, item.remainingHours]), [
    ['ready_for_next', 0], ['ready_for_next', 0], ['in_progress', 2],
  ]);
  assert.equal(synchronizeEmployeeSchedules(tomorrow, '2026-11-26'), tomorrow);
});

test('pauses a maintenance window and releases reserved hours until the project resumes', () => {
  const { project, maintenanceRecord } = intake({ currentStage: 'maintenance', remainingHours: 40,
    maintenance: { developerIds: [employee.id], startDate: today, endDate: '2026-11-27' } });
  assert.ok(maintenanceRecord);
  const state = { ...createEmptyState(), projects: [project], employees: [employee], maintenanceRecords: [maintenanceRecord] };
  assert.equal(computeFullSchedule(state, today).employeeSummaries.developer.nextAvailableDate, '2026-11-30');
  const paused = changeStatus(state, 'paused', '2026-11-26');
  const during = applyAutomaticMaintenanceExpirations(paused, '2026-11-30');
  assert.equal(during.projects[0].overallStatus, 'paused');
  const pausedSchedule = computeFullSchedule(during, '2026-11-30');
  assert.equal(pausedSchedule.projectForecasts[project.id].currentStageEndDate, '2026-12-01');
  assert.equal(pausedSchedule.employeeSummaries.developer.availableDailyDevHours, 8);
  assert.equal(changeStatus(during, 'active', '2026-11-30').maintenanceRecords[0].endDate, '2026-12-01');
});

test('reports weekly staffed, scheduled, and open hours separately from paused and unstaffed demand', () => {
  const state = developerQueue(1.25, 2.75, 16, 12);
  state.employees = [{ ...employee, additionalRoles: ['qa'], leaveDates: ['2026-11-27'] }];
  state.settings = { ...state.settings, holidays: [{ date: '2026-11-26', label: 'Holiday' }] };
  state.projects[2] = { ...state.projects[2], overallStatus: 'paused' };
  state.assignments = state.assignments.filter((assignment) => assignment.projectId !== 'project-4');
  let nextId = 0;
  const { project, maintenanceRecord } = buildProjectIntake({ name: 'Coverage', clientName: 'Client', lockedDate: today,
    priority: 'medium', currentStage: 'maintenance', designEstimateHours: 0, devEstimateHours: 0, qaEstimateHours: 0,
    defaultMaintenanceMonths: 1, assignees: {}, remainingHours: 10,
    maintenance: { developerIds: [employee.id], startDate: today, endDate: today },
  }, today, () => `coverage-${++nextId}`);
  assert.ok(maintenanceRecord);
  state.projects.push(project);
  state.maintenanceRecords.push(maintenanceRecord);
  const outlook = buildCapacityOutlook(computeFullSchedule(state, today), state.settings, today, 2);
  assert.deepEqual(outlook.weeks.map(({ start, end }) => [start, end]), [['2026-11-25', '2026-11-29'], ['2026-11-30', '2026-12-06']]);
  assert.deepEqual(outlook.weeks[0].hours, { staffed: 8, projects: 4, maintenance: 2, open: 2 });
  assert.deepEqual(outlook.weeks[0].departments.developers, outlook.weeks[0].hours);
  assert.equal(outlook.weeks[0].departments.qa.staffed, 0);
  assert.deepEqual(outlook.totals, { staffed: 48, projects: 4, maintenance: 2, open: 42 });
  assert.deepEqual(outlook.workRemaining.development, { assigned: 4, unstaffed: 12, paused: 16 });
  assert.equal(outlook.people[0].status, 'available');
  assert.deepEqual(outlook.people[0].nextOpen, { date: today, hours: 2 });
  assert.equal(outlook.people[0].assignedHours, 4);
  assert.deepEqual(outlook.people[0].weeks[0], outlook.weeks[0].hours);
});

test('identifies fully booked staff, forecast deadline misses, and the first remaining opening', () => {
  const state = developerQueue(10);
  state.projects[0].targetDeliveryDate = today;
  state.employees.push({ ...employee, id: 'on-leave', leaveDates: [today] });
  const { people } = buildCapacityOutlook(computeFullSchedule(state, today), state.settings, today, 2);
  const busy = people.find((person) => person.employee.id === employee.id);
  assert.equal(busy?.status, 'busy');
  assert.equal(busy?.deadlineRisk, 1);
  assert.deepEqual(busy?.nextOpen, { date: '2026-11-26', hours: 6 });
  const onLeave = people.find((person) => person.employee.id === 'on-leave');
  assert.equal(onLeave?.status, 'off');
  assert.equal(onLeave?.deadlineRisk, 0);
  assert.deepEqual(onLeave?.nextOpen, { date: '2026-11-26', hours: 8 });
});

test('all projects start with the three checklists and progress excludes Not Applicable items', () => {
  const existing = intake({ currentStage: 'development' }).project;
  const newProject = intake({}).project;
  assert.deepEqual((['business', 'design', 'technical'] as const).map((category) =>
    checklistItems(existing.checklist, category).length), [7, 7, 13]);
  assert.deepEqual(technicalChecklistGroups.map(({ items }) => items.length), [6, 7]);
  assert.deepEqual(checklistItems(existing.checklist), checklistItems(newProject.checklist));
  assert.deepEqual(checklistProgress(checklistItems(existing.checklist)), { complete: 0, applicable: 27, percent: 0 });
  let checklist = editChecklist(existing.checklist, { itemId: 'internal-meeting', status: 'complete' });
  for (const itemId of templateChecklistIds.filter((id) => id !== 'internal-meeting')) {
    checklist = editChecklist(checklist, { itemId, status: 'not_applicable' });
  }
  assert.deepEqual(checklistProgress(checklistItems(checklist)), { complete: 1, applicable: 1, percent: 100 });
  checklist = editChecklist(checklist, { itemId: 'internal-meeting', status: 'pending' });
  assert.equal(checklistProgress(checklistItems(checklist)).percent, 0);
  checklist = editChecklist(checklist, { itemId: 'internal-meeting', status: 'not_applicable' });
  assert.deepEqual(checklistProgress(checklistItems(checklist)), { complete: 0, applicable: 0, percent: 100 });
});

test('project checklist updates and backups preserve custom items and reject credential values', () => {
  const state = developerQueue(8, 12);
  const customId = 'd375ac14-ae52-40a3-a289-805a75101ca9';
  const custom = { id: customId, category: 'technical', label: 'Confirm staging API key was received', status: 'pending' } as const;
  let checklist = editChecklist(state.projects[0].checklist, { add: custom });
  assert.deepEqual(checklistProgress(checklistItems(checklist)), { complete: 0, applicable: 28, percent: 0 });
  checklist = editChecklist(checklist, { itemId: customId, status: 'not_applicable' });
  assert.deepEqual(checklistProgress(checklistItems(checklist)), { complete: 0, applicable: 27, percent: 0 });
  checklist = editChecklist(checklist, { itemId: customId, status: 'complete' });
  const updated = { ...state, projects: [{ ...state.projects[0], checklist }, state.projects[1]] };
  const patch = operationsPatchSchema.parse(JSON.parse(JSON.stringify(operationsPatch(state, updated))));
  assert.equal(patch.projects?.put.length, 1);
  assert.deepEqual(patch.projects?.put[0].checklist, checklist);
  assert.equal(updated.projects[1].checklist, undefined);
  assert.deepEqual(operationsBackupSchema.parse(updated).projects[0].checklist, checklist);
  assert.ok(!operationsPatchSchema.safeParse({ ...patch, projects: { remove: [], put: [{ ...updated.projects[0],
    checklist: { ...checklist, customItems: [{ ...custom, label: 'Password: example-value' }] },
  }] } }).success);
});

test('shows equivalent legacy progress and saves new edits without reapplying translated statuses', () => {
  const legacy: ProjectChecklist = {
    statuses: { 'docs-pm': 'complete', 'docs-dev': 'not_applicable', users: 'complete', hosting: 'complete',
      scope: 'complete', services: 'not_applicable', handover: 'complete', 'client-meeting': 'complete' },
    customItems: [{ id: 'd375ac14-ae52-40a3-a289-805a75101ca9', label: 'Staging Access', category: 'technical', status: 'complete' }],
  };
  const statusOf = (checklist: ProjectChecklist, id: string) => checklistItems(checklist).find((item) => item.id === id)?.status;
  assert.equal(statusOf(legacy, 'docs-shared'), 'pending');
  assert.equal(statusOf(legacy, 'internal-meeting'), 'pending');
  assert.equal(statusOf(legacy, 'client-kickoff'), 'pending');
  assert.equal(statusOf(legacy, 'scope'), 'complete');
  assert.equal(statusOf(legacy, 'domain'), 'complete');
  assert.equal(statusOf(legacy, 'hosting-vps'), 'complete');
  assert.equal(statusOf(legacy, 'email-service'), 'not_applicable');
  assert.equal(statusOf(legacy, 'authentication'), 'not_applicable');
  const allShared: ProjectChecklist = { ...legacy, statuses: { ...legacy.statuses, 'docs-dev': 'complete' } };
  assert.equal(statusOf(allShared, 'docs-shared'), 'complete');
  const edited = editChecklist(allShared, { itemId: 'user-roles', status: 'pending' });
  assert.equal(edited.templateVersion, 2);
  assert.equal(statusOf(edited, 'user-roles'), 'pending');
  assert.equal(statusOf(edited, 'user-functionalities'), 'complete');
  assert.equal(edited.statuses.handover, 'complete');
  assert.deepEqual(edited.customItems, legacy.customItems);
  const state = developerQueue(8);
  const updated = { ...state, projects: [{ ...state.projects[0], checklist: edited }] };
  assert.deepEqual(operationsPatchSchema.parse(operationsPatch(state, updated)).projects?.put[0].checklist, edited);
});
