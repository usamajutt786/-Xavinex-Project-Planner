import type { Assignment, OperationsState, Project } from './types';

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
    project.currentStage !== 'completed'
  );
}

function getQueueGroup(assignment: Assignment, project: Project): number {
  if (assignment.status === 'paused' || project.overallStatus === 'paused') return 2;
  return assignment.status === 'in_progress' ? 0 : 1;
}

export function canReorderQueueItems(left: Assignment, leftProject: Project, right: Assignment, rightProject: Project): boolean {
  const group = getQueueGroup(left, leftProject);
  return group !== 0 &&
    group === getQueueGroup(right, rightProject) &&
    compareQueueDeadlines(leftProject.targetDeliveryDate, rightProject.targetDeliveryDate) === 0;
}

export function normalizeEmployeeQueues(state: OperationsState, todayIso: string): OperationsState {
  const projects = new Map(state.projects.map((project) => [project.id, project]));
  const queues = new Map<string, { assignment: Assignment; group: number; deadline?: string }[]>();

  for (const assignment of state.assignments) {
    const project = projects.get(assignment.projectId);
    if (!isQueuedWorkVisible(assignment, project)) continue;
    const queue = queues.get(assignment.employeeId) ?? [];
    queue.push({ assignment, group: getQueueGroup(assignment, project), deadline: project.targetDeliveryDate });
    queues.set(assignment.employeeId, queue);
  }

  const changes = new Map<string, Assignment>();
  for (const queue of queues.values()) {
    queue.sort((left, right) =>
      left.group - right.group ||
      (left.group === 0 ? 0 : compareQueueDeadlines(left.deadline, right.deadline)) ||
      left.assignment.queuePosition - right.assignment.queuePosition
    );
    queue.forEach(({ assignment, group }, index) => {
      const queuePosition = index + 1;
      const startsNow = index === 0 && group === 1 && assignment.status === 'queued';
      if (assignment.queuePosition !== queuePosition || startsNow) {
        changes.set(assignment.id, {
          ...assignment,
          queuePosition,
          ...(startsNow ? {
            status: 'in_progress',
            actualStartDate: assignment.actualStartDate ?? todayIso,
          } : {}),
        });
      }
    });
  }

  return changes.size === 0 ? state : {
    ...state,
    assignments: state.assignments.map((assignment) => changes.get(assignment.id) ?? assignment),
  };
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
    expectedCompletionDate: undefined,
  };
}
