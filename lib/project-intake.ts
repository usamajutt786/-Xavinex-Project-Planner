import { differenceInCalendarDays } from 'date-fns';
import { STAGE_ORDER } from './theme-helpers';
import type { Assignment, LifecycleStage, MaintenanceRecord, OperationalStage, PriorityLevel, Project } from './types';

export interface ProjectIntake {
  name: string;
  clientName: string;
  description?: string;
  lockedDate: string;
  expectedStartDate?: string;
  targetDeliveryDate?: string;
  priority: PriorityLevel;
  currentStage: LifecycleStage;
  designEstimateHours: number;
  devEstimateHours: number;
  qaEstimateHours: number;
  defaultMaintenanceMonths: number;
  assignees: Partial<Record<OperationalStage, string[]>>;
  actualStartDate?: string;
  stageExpectedCompletionDate?: string;
  remainingHours?: number;
  completionDate?: string;
  maintenance?: { developerIds: string[]; startDate: string; endDate: string };
  projectManagerName?: string;
  externalLink?: string;
  notes?: string;
}

const operationalStages = ['designing', 'development', 'qa'] as const;
export function isOperationalStage(stage: LifecycleStage): stage is OperationalStage {
  return operationalStages.some((item) => item === stage);
}

function stageEstimates(input: Pick<Project, 'designEstimateHours' | 'devEstimateHours' | 'qaEstimateHours'>) {
  return { designing: input.designEstimateHours, development: input.devEstimateHours, qa: input.qaEstimateHours };
}

export function getStageWorkEstimate(project: Project, stage: OperationalStage, fallback = 0) {
  return project.history[stage].remainingHours ?? (stageEstimates(project)[stage] || fallback);
}

function splitHours(total: number, index: number, count: number) {
  const hundredths = Math.round(total * 100);
  return (Math.floor(hundredths / count) + Number(index < hundredths % count)) / 100;
}

export function buildProjectIntake(input: ProjectIntake, today: string, nextId: () => string) {
  const id = nextId();
  const { currentStage, lockedDate } = input;
  const stageIndex = STAGE_ORDER.indexOf(currentStage);
  const estimates = stageEstimates(input);
  const history = {} as Project['history'];
  for (const [index, stage] of STAGE_ORDER.entries()) {
    const operational = isOperationalStage(stage);
    history[stage] = {
      stage,
      status: index < stageIndex || stage === 'completed' && currentStage === 'completed'
        ? 'completed' : index === stageIndex ? 'in_progress' : 'pending',
      assignedEmployeeIds: operational ? input.assignees[stage] ?? [] : [],
      estimatedHours: operational ? estimates[stage] : 0,
    };
  }
  history.locked.actualStartDate = lockedDate;
  if (currentStage !== 'locked') history.locked.actualCompletionDate = lockedDate;

  const assignments: Assignment[] = [];
  let maintenanceRecord: MaintenanceRecord | undefined;
  let finalCompletionDate: string | undefined;
  if (isOperationalStage(currentStage)) {
    const stage = history[currentStage];
    stage.actualStartDate = input.actualStartDate;
    stage.expectedCompletionDate = input.stageExpectedCompletionDate;
    const assignees = stage.assignedEmployeeIds;
    if (!assignees.length) stage.remainingHours = input.remainingHours;
    const planned = stage.estimatedHours || { designing: 24, development: 40, qa: 16 }[currentStage];
    assignees.forEach((employeeId, index) => {
      const estimatedHours = currentStage === 'development' && input.remainingHours === undefined
        ? Math.max(4, Math.round(planned / assignees.length))
        : splitHours(planned, index, assignees.length);
      assignments.push({
        id: nextId(), projectId: id, employeeId, stage: currentStage,
        status: input.actualStartDate ? 'in_progress' : 'queued',
        queuePosition: Number.MAX_SAFE_INTEGER,
        estimatedHours,
        remainingHours: input.remainingHours === undefined ? estimatedHours : splitHours(input.remainingHours, index, assignees.length),
        executionMode: 'sequential', assignedDate: today,
        actualStartDate: input.actualStartDate, expectedCompletionDate: input.stageExpectedCompletionDate,
      });
    });
  } else if (currentStage === 'maintenance' && input.maintenance) {
    const { developerIds, startDate, endDate } = input.maintenance;
    history.maintenance = {
      ...history.maintenance, assignedEmployeeIds: developerIds, estimatedHours: input.remainingHours ?? 0,
      actualStartDate: startDate, expectedCompletionDate: endDate,
    };
    maintenanceRecord = {
      id: nextId(), projectId: id, developerIds, startDate, endDate, durationType: 'custom',
      durationValue: differenceInCalendarDays(endDate, startDate),
      status: 'active', totalEstimatedHours: input.remainingHours,
      remainingWorkloadAsOfDate: input.remainingHours === undefined ? undefined : today,
    };
  } else if (currentStage === 'completed') {
    finalCompletionDate = input.completionDate ?? today;
    history.completed.actualStartDate = finalCompletionDate;
    history.completed.actualCompletionDate = finalCompletionDate;
  }

  const project: Project = {
    id, name: input.name.trim(), clientName: input.clientName.trim(), description: input.description?.trim(),
    lockedDate, expectedStartDate: input.expectedStartDate, targetDeliveryDate: input.targetDeliveryDate,
    priority: input.priority, currentStage, overallStatus: currentStage === 'completed' ? 'completed' : 'active',
    designEstimateHours: input.designEstimateHours, devEstimateHours: input.devEstimateHours, qaEstimateHours: input.qaEstimateHours,
    defaultMaintenanceMonths: input.defaultMaintenanceMonths, projectManagerName: input.projectManagerName?.trim(),
    externalLink: input.externalLink?.trim(), notes: input.notes?.trim(),
    history, finalCompletionDate, createdAt: today, updatedAt: today,
  };
  return { project, assignments, maintenanceRecord };
}
