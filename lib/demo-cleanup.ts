import type { PayrollData } from './payroll';
import type { LifecycleStage, OperationsState } from './types';

// Earlier releases used fixed IDs for the sample workspace. Keep these IDs recognizable
// even when some sample records were deleted, renamed or imported before this update.
const sampleEmployeeIds = new Set([
  'emp_demo_exec', 'emp_demo_pm', 'emp_demo_admin', 'emp_rafi',
  'emp_sara', 'emp_hamza', 'emp_zaid', 'emp_nishad',
  'emp_hashim', 'emp_ahsan', 'emp_ahmed', 'emp_rustam',
  'emp_hammad', 'emp_ali',
]);
const sampleProjectIds = new Set([
  'proj_pulsepay', 'proj_website_redesign', 'proj_crm_dashboard', 'proj_ai_receptionist',
  'proj_ecommerce', 'proj_booking_app', 'proj_analytics_dash', 'proj_real_estate',
  'proj_mobile_loyalty', 'proj_ranked_arena', 'proj_ai_invoice', 'proj_inventory',
  'proj_logistics', 'proj_reviewdock', 'proj_xaviboost', 'proj_ecompee',
  'proj_lms', 'proj_healthcare', 'proj_ai_doc', 'proj_recruitment',
  'proj_customer_portal', 'proj_restaurant', 'proj_field_service', 'proj_enterprise_admin',
  'proj_financial_reporting', 'proj_extended_maint', 'proj_completed_demo',
]);
const sampleMaintenanceIds = new Set([
  'maint_enterprise_admin', 'maint_financial_reporting', 'maint_vertex_hub', 'maint_apex_completed',
]);

export interface DemoReferences {
  employees: ReadonlySet<string>;
  projects: ReadonlySet<string>;
}

export function demoReferences(state?: OperationsState): DemoReferences {
  return {
    employees: new Set([...sampleEmployeeIds, ...(state?.employees.filter((record) => record.isDemo).map((record) => record.id) ?? [])]),
    projects: new Set([...sampleProjectIds, ...(state?.projects.filter((record) => record.isDemo).map((record) => record.id) ?? [])]),
  };
}

export function removeDemoOperations(state: OperationsState, refs = demoReferences(state)): OperationsState {
  const { employees: employeeIds, projects: projectIds } = refs;
  const maintenanceIds = new Set(sampleMaintenanceIds);
  const maintenanceRecords = state.maintenanceRecords.flatMap((record) => {
    if (record.isDemo || projectIds.has(record.projectId) || maintenanceIds.has(record.id)) {
      maintenanceIds.add(record.id);
      return [];
    }
    return [{ ...record, developerIds: record.developerIds.filter((id) => !employeeIds.has(id)) }];
  });

  const projects = state.projects.filter((project) => !projectIds.has(project.id)).map((project) => {
    const history = { ...project.history };
    for (const stage of Object.keys(history) as LifecycleStage[]) {
      const entry = history[stage];
      const assignedEmployeeIds = entry.assignedEmployeeIds.filter((id) => !employeeIds.has(id));
      if (assignedEmployeeIds.length !== entry.assignedEmployeeIds.length) history[stage] = { ...entry, assignedEmployeeIds };
    }
    return { ...project, history };
  });

  return {
    ...state,
    employees: state.employees.filter((employee) => !employeeIds.has(employee.id)),
    projects,
    assignments: state.assignments.filter((assignment) =>
      !assignment.isDemo && !employeeIds.has(assignment.employeeId) && !projectIds.has(assignment.projectId)),
    maintenanceRecords,
    dismissedNotificationIds: (state.dismissedNotificationIds ?? []).filter((id) => {
      const match = /^maint_(?:completed|today|3d|7d|started)_(.+?)(?:_\d{4}-\d{2}-\d{2})?$/.exec(id);
      return !match || !maintenanceIds.has(match[1]);
    }),
  };
}

export function removeDemoPayroll(data: PayrollData, refs = demoReferences()): PayrollData {
  const { employees, projects } = refs;
  const demoLoans = new Set(data.loans.filter((loan) => loan.id === 'demo-loan' || employees.has(loan.employeeId)).map((loan) => loan.id));
  const demoAgreements = new Set(data.agreements.filter((agreement) => /^demo-agreement-\d+$/.test(agreement.id)
    || employees.has(agreement.employeeId) || projects.has(agreement.projectId)).map((agreement) => agreement.id));
  const demoPayables = new Set((data.outsourcedPayables ?? []).filter((item) =>
    employees.has(item.employeeId) || projects.has(item.projectId)).map((item) => item.id));
  const isDemoSalary = (id: string) => employees.has(id.slice(id.indexOf('/') + 1));
  let periodsChanged = false;
  const periods: PayrollData['periods'] = {};
  for (const [month, period] of Object.entries(data.periods)) {
    const rows = period.rows.filter((row) => !employees.has(row.employeeId) && !isDemoSalary(row.id)).map((row) => {
      const carries = row.carries.filter((carry) => !isDemoSalary(carry.from));
      const repayments = row.repayments.filter((item) => !demoLoans.has(item.loanId) && item.loanId !== 'demo-loan');
      return carries.length === row.carries.length && repayments.length === row.repayments.length ? row : { ...row, carries, repayments };
    });
    const unchanged = rows.length === period.rows.length && rows.every((row, index) => row === period.rows[index]);
    periodsChanged ||= !unchanged;
    // A period whose only employees were samples must be available for real payroll.
    if (rows.length || !period.rows.length) periods[month] = unchanged ? period : { ...period, rows };
  }
  const cleaned: PayrollData = {
    ...data,
    periods: periodsChanged ? periods : data.periods,
    compensation: Object.fromEntries(Object.entries(data.compensation).filter(([id]) => !employees.has(id))),
    payments: data.payments.filter((payment) => !employees.has(payment.employeeId)
      && !(payment.salaryId && isDemoSalary(payment.salaryId))
      && !payment.id.endsWith('/sample-payment')
      && !/^demo-agreement-\d+-payment$/.test(payment.id)
      && !(payment.agreementId && demoAgreements.has(payment.agreementId))
      && !(payment.outsourcedPaymentId && demoPayables.has(payment.outsourcedPaymentId))),
    loans: data.loans.filter((loan) => !demoLoans.has(loan.id)),
    agreements: data.agreements.filter((agreement) => !demoAgreements.has(agreement.id)),
    audit: data.audit.filter((entry) => entry.action !== 'Loaded fictional payroll examples'),
  };
  if (data.outsourcedPayables) cleaned.outsourcedPayables = data.outsourcedPayables.filter((item) => !demoPayables.has(item.id));
  delete cleaned.demoSeeded;
  const changed = 'demoSeeded' in data || periodsChanged || demoLoans.size > 0 || demoAgreements.size > 0 || demoPayables.size > 0
    || cleaned.payments.length !== data.payments.length || cleaned.audit.length !== data.audit.length
    || Object.keys(cleaned.compensation).length !== Object.keys(data.compensation).length;
  return changed ? cleaned : data;
}
