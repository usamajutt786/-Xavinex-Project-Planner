import type { Employee, EmployeeCategory, OperationalStage } from './types';

export const employeeRoles = ['Executive', 'Designer', 'Developer', 'Project Manager', 'QA & Tester', 'Administration'];
export const operationalRoles: Record<EmployeeCategory, string> = {
  designers: 'Designer', developers: 'Developer', qa: 'QA & Tester',
};

export function employeeRole(employee: Employee) {
  return employee.role === 'QA & Testing' ? operationalRoles.qa : employee.role ?? operationalRoles[employee.category];
}

export function canAssign(employee: Employee, category: EmployeeCategory) {
  return employee.active && (employeeRole(employee) === operationalRoles[category]
    || Boolean(employee.additionalRoles?.includes(category)));
}

export const stageDepartment: Record<OperationalStage, EmployeeCategory> = {
  designing: 'designers', development: 'developers', qa: 'qa',
};
