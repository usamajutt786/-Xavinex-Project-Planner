import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEmptyState } from '../lib/operations-state';
import { buildProjectIntake, type ProjectIntake } from '../lib/project-intake';
import { applyAutomaticMaintenanceExpirations, computeFullSchedule } from '../lib/scheduling-engine';
import type { Employee } from '../lib/types';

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
