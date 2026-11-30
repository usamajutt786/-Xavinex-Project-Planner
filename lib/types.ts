export type NavSection =
  | 'dashboard'
  | 'all_projects'
  | 'designing'
  | 'development'
  | 'qa'
  | 'maintenance'
  | 'overall_queue'
  | 'completed'
  | 'team'
  | 'payroll'
  | 'drag_drop'
  | 'timeline'
  | 'capacity'
  | 'settings';

export type EmployeeCategory = 'designers' | 'developers' | 'qa';
export type EmploymentType = 'in_house' | 'outsourced';

export type LifecycleStage =
  | 'locked'
  | 'designing'
  | 'development'
  | 'qa'
  | 'maintenance'
  | 'completed';

export type OperationalStage = 'designing' | 'development' | 'qa';

export type PriorityLevel = 'urgent' | 'high' | 'medium' | 'low';

export type DurationUnit = 'hours' | 'days' | 'weeks' | 'months';

export type AssignmentStatus =
  | 'queued'
  | 'in_progress'
  | 'paused'
  | 'ready_for_next'
  | 'completed';

export type ProjectOverallStatus = 'active' | 'paused' | 'archived' | 'completed';

export type MaintenanceDurationType =
  | 'days'
  | 'weeks'
  | 'calendar_months'
  | 'custom';

export type MaintenanceStatus =
  | 'active'
  | 'expiring_soon'
  | 'expired'
  | 'extended'
  | 'completed';

export type EmployeeAvailabilityStatus =
  | 'available'
  | 'busy'
  | 'overloaded'
  | 'on_leave'
  | 'inactive';

export interface StageHistoryRecord {
  stage: LifecycleStage;
  status: 'pending' | 'in_progress' | 'completed' | 'skipped' | 'returned';
  assignedEmployeeIds: string[];
  estimatedHours: number;
  remainingHours?: number;
  actualStartDate?: string;
  expectedCompletionDate?: string;
  actualCompletionDate?: string;
  notes?: string;
}

export interface Employee {
  id: string;
  name: string;
  initials: string;
  category: EmployeeCategory;
  role?: string;
  additionalRoles?: EmployeeCategory[];
  employmentType?: EmploymentType; // Older employee records may have no type.
  workingHoursPerDay: number;
  workingDays: number[]; // 0=Sun..6=Sat
  availabilityDate?: string;
  active: boolean;
  leaveDates: string[]; // YYYY-MM-DD
  notes?: string;
  isDemo?: boolean;
}

export interface Project {
  id: string;
  name: string;
  clientName: string;
  description?: string;
  lockedDate: string; // YYYY-MM-DD
  expectedStartDate?: string;
  targetDeliveryDate?: string;
  priority: PriorityLevel;
  currentStage: LifecycleStage;
  overallStatus: ProjectOverallStatus;
  designEstimateHours: number;
  devEstimateHours: number;
  qaEstimateHours: number;
  defaultMaintenanceMonths: number;
  projectManagerName?: string;
  externalLink?: string;
  notes?: string;
  history: Record<LifecycleStage, StageHistoryRecord>;
  finalCompletionDate?: string;
  createdAt: string;
  updatedAt: string;
  isDemo?: boolean;
}

export interface Assignment {
  id: string;
  projectId: string;
  employeeId: string;
  stage: OperationalStage;
  status: AssignmentStatus;
  queuePosition: number;
  estimatedHours: number;
  remainingHours: number;
  executionMode: 'sequential' | 'parallel';
  dailyAllocatedHours?: number; // used when executionMode === 'parallel'
  assignedDate: string;
  scheduledStartDate?: string;
  expectedCompletionDate?: string;
  actualStartDate?: string;
  actualCompletionDate?: string;
  notes?: string;
  isDemo?: boolean;
}

export interface MaintenanceRecord {
  id: string;
  projectId: string;
  developerIds: string[];
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  durationType: MaintenanceDurationType;
  durationValue: number;
  status: MaintenanceStatus;
  totalEstimatedHours?: number;
  remainingWorkloadAsOfDate?: string;
  weeklyReservedHours?: number;
  specificWorkHours?: number;
  onHold?: boolean;
  extendedCount?: number;
  notes?: string;
  completedAt?: string;
  isDemo?: boolean;
}

export interface Holiday {
  date: string; // YYYY-MM-DD
  label: string;
}

export interface CompanySettings {
  companyName: string;
  defaultDailyWorkingHours: number;
  workingDays: number[]; // e.g., [1,2,3,4,5]
  timezone: string; // default Asia/Karachi
  holidays: Holiday[];
  defaultMaintenanceDurationMonths: number;
  maintenanceWarningDays: number; // e.g., 7
  maintenanceUrgentDays: number; // e.g., 3
  theme: 'light' | 'dark' | 'system';
}

export interface OperationsState {
  version: number;
  projects: Project[];
  employees: Employee[];
  assignments: Assignment[];
  maintenanceRecords: MaintenanceRecord[];
  settings: CompanySettings;
  dismissedNotificationIds: string[];
}

export interface ScheduledAssignment extends Assignment {
  project: Project;
  employee?: Employee;
  computedStartDate: string;
  computedEndDate: string;
  effectiveDailyHours: number;
  isOverdue: boolean;
  impactedByOverdue: boolean;
}

export interface EmployeeScheduleSummary {
  employee: Employee;
  status: EmployeeAvailabilityStatus;
  activeAssignments: ScheduledAssignment[];
  queuedAssignments: ScheduledAssignment[];
  allAssignments: ScheduledAssignment[];
  activeMaintenance: MaintenanceRecord[];
  currentProjectNames: string[];
  currentProjectCompletionDate?: string;
  busyUntilDate?: string;
  totalRemainingHours: number;
  totalQueueDays: number;
  parallelDailyHoursSum: number;
  parallelOverCapacity: boolean;
  weeklyMaintenanceHoursReserved: number;
  availableDailyDevHours: number;
  isAvailableToday: boolean;
}

export interface ProjectForecastSummary {
  project: Project;
  currentStageAssignments: ScheduledAssignment[];
  assignedEmployees: Employee[];
  isUnassigned: boolean;
  isOverdue: boolean;
  hasScheduleImpact: boolean;
  currentStageStartDate?: string;
  currentStageEndDate?: string;
  currentStageRemainingHours: number;
  forecastOverallDeliveryDate?: string;
  activeMaintenance?: MaintenanceRecord;
  maintenanceElapsedDays?: number;
  maintenanceTotalDays?: number;
  maintenanceRemainingDays?: number;
}

export interface MaintenanceNotification {
  id: string;
  projectId: string;
  projectName: string;
  clientName: string;
  type: 'started' | 'expiring_7d' | 'expiring_3d' | 'expires_today' | 'completed';
  title: string;
  description: string;
  date: string;
  severity: 'info' | 'warning' | 'urgent' | 'success';
}

export interface AssignmentPreviewResult {
  employeeId: string;
  employeeName: string;
  projectDurationHours: number;
  queuePosition: number;
  expectedStartDate?: string;
  expectedCompletionDate?: string;
  currentBusyUntilDate?: string;
  revisedBusyUntilDate?: string;
  parallelOverCapacityWarning?: string;
}

export interface OverallQueueFilterPreset {
  stage?: LifecycleStage | 'all';
  employeeId?: string;
  priority?: PriorityLevel | 'all';
  quickRange?:
    | 'all'
    | 'today'
    | 'tomorrow'
    | 'next_7'
    | 'next_30'
    | 'overdue';
  unassignedOnly?: boolean;
  queuedOnly?: boolean;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'info' | 'warning' | 'error';
  title: string;
  description?: string;
  handoffProjectId?: string;
}
