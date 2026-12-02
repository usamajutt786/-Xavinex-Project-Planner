import { addDays, format, parseISO } from 'date-fns';
import type { Project, ProjectForecastSummary } from './types';

export type WorkflowLane = 'unassigned' | 'queued' | 'working' | 'handoff' | 'paused' | 'closed';

export function getWorkflowLane(project: Project, forecast?: ProjectForecastSummary): WorkflowLane {
  const assignments = forecast?.currentStageAssignments ?? [];
  if (project.overallStatus === 'archived' || project.overallStatus === 'completed' || project.currentStage === 'completed') return 'closed';
  if (project.overallStatus === 'paused' || (project.currentStage === 'maintenance' && forecast?.activeMaintenance?.onHold) ||
      (assignments.length > 0 && assignments.every(({ status }) => status === 'paused'))) return 'paused';
  if (project.currentStage === 'locked' || forecast?.isUnassigned ||
      (project.currentStage === 'maintenance' && !forecast?.assignedEmployees.length)) return 'unassigned';
  if (assignments.length > 0 && assignments.every(({ status }) => status === 'ready_for_next')) return 'handoff';
  if (assignments.some(({ status }) => status === 'in_progress')) return 'working';
  if (assignments.some(({ status }) => status === 'queued')) return 'queued';
  return 'working';
}

export type WorkflowRisk = { label: string; date?: string; severity: 'red' | 'orange' };

export function getWorkflowRisk(project: Project, forecast: ProjectForecastSummary | undefined, today: string, maintenanceWarningDays: number): WorkflowRisk | undefined {
  const lane = getWorkflowLane(project, forecast);
  if (lane === 'closed' || project.overallStatus === 'paused') return;
  if (project.currentStage === 'maintenance') {
    const coverage = forecast?.activeMaintenance;
    if (!coverage || coverage.status === 'completed') return;
    if (coverage.status === 'expired' || coverage.endDate < today) {
      return { label: 'Coverage expired', date: coverage.endDate, severity: 'red' };
    }
    if (coverage.status === 'expiring_soon' || (forecast?.maintenanceRemainingDays ?? Infinity) <= maintenanceWarningDays) {
      return { label: 'Coverage ending', date: coverage.endDate, severity: 'orange' };
    }
    return;
  }
  if (lane === 'paused') return;

  const targets = [
    { date: project.targetDeliveryDate, finish: forecast?.forecastOverallDeliveryDate },
    { date: lane === 'handoff' ? undefined : project.history[project.currentStage]?.expectedCompletionDate, finish: forecast?.currentStageEndDate },
    ...(forecast?.currentStageAssignments ?? [])
      .filter(({ status }) => status === 'in_progress' || status === 'queued')
      .map(({ expectedCompletionDate, computedEndDate }) => ({ date: expectedCompletionDate, finish: computedEndDate })),
  ].filter((target): target is { date: string; finish: string | undefined } => Boolean(target.date))
    .sort((a, b) => a.date.localeCompare(b.date));

  const oldest = targets[0]?.date;
  if (forecast?.isOverdue || (oldest && oldest < today)) return { label: 'Overdue', date: oldest, severity: 'red' };
  const delayed = targets.find(({ date, finish }) => finish && finish > date);
  if (delayed) return { label: 'Forecast delay', date: delayed.date, severity: 'red' };
  if (oldest && oldest <= format(addDays(parseISO(today), 7), 'yyyy-MM-dd')) {
    return { label: oldest === today ? 'Due today' : 'Due soon', date: oldest, severity: 'orange' };
  }
  if (forecast?.hasScheduleImpact) return { label: 'Queue affected', severity: 'orange' };
}
