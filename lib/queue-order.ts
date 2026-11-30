import type { Assignment, Project } from './types';
import { PRIORITY_META } from './theme-helpers';

export function compareQueueDeadlines(left?: string, right?: string): number {
  if (!left) return right ? 1 : 0;
  if (!right) return -1;
  return left.localeCompare(right);
}

export function isQueuedWorkVisible(assignment: Assignment, project?: Project): project is Project {
  return Boolean(
    project &&
    assignment.status !== 'completed' &&
    project.overallStatus !== 'archived' &&
    project.overallStatus !== 'completed' &&
    assignment.stage === project.currentStage
  );
}

function getQueueGroup(assignment: Assignment, project: Project): number {
  if (assignment.status === 'ready_for_next' || assignment.remainingHours <= 0) return 3;
  if (assignment.status === 'paused' || project.overallStatus === 'paused') return 2;
  return assignment.status === 'in_progress' ? 0 : 1;
}

export function canReorderQueueItems(left: Assignment, leftProject: Project, right: Assignment, rightProject: Project): boolean {
  const group = getQueueGroup(left, leftProject);
  return (group === 1 || group === 2) &&
    group === getQueueGroup(right, rightProject) &&
    leftProject.priority === rightProject.priority &&
    compareQueueDeadlines(leftProject.targetDeliveryDate, rightProject.targetDeliveryDate) === 0;
}

export function compareEmployeeQueue(left: Assignment, leftProject: Project, right: Assignment, rightProject: Project) {
  const group = getQueueGroup(left, leftProject);
  return group - getQueueGroup(right, rightProject) ||
    (group === 0 ? Number(Boolean(right.workProgressDate)) - Number(Boolean(left.workProgressDate)) :
      PRIORITY_META[rightProject.priority].weight - PRIORITY_META[leftProject.priority].weight ||
      compareQueueDeadlines(leftProject.targetDeliveryDate, rightProject.targetDeliveryDate)) ||
    left.queuePosition - right.queuePosition;
}

export function moveAssignmentToEmployee(assignment: Assignment, employeeId: string, todayIso: string): Assignment {
  const status = assignment.status === 'in_progress' ? 'queued' : assignment.status;
  return {
    ...assignment,
    employeeId,
    queuePosition: Number.MAX_SAFE_INTEGER,
    status,
    assignedDate: todayIso,
    actualStartDate: undefined,
    scheduledStartDate: undefined,
    workProgressDate: undefined,
    expectedCompletionDate: undefined,
  };
}
