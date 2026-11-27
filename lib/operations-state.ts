import type { CompanySettings, OperationsState } from './types';

export const DEFAULT_SETTINGS: CompanySettings = {
  companyName: 'Xavinex',
  defaultDailyWorkingHours: 8,
  workingDays: [1, 2, 3, 4, 5],
  timezone: 'Asia/Karachi',
  holidays: [],
  defaultMaintenanceDurationMonths: 1,
  maintenanceWarningDays: 7,
  maintenanceUrgentDays: 3,
  theme: 'light',
};

export function createEmptyState(
  settings: CompanySettings = DEFAULT_SETTINGS
): OperationsState {
  return {
    version: 1,
    projects: [],
    employees: [],
    assignments: [],
    maintenanceRecords: [],
    settings,
    dismissedNotificationIds: [],
  };
}
