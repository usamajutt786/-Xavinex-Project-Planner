import { addDays, endOfWeek, format, parseISO } from 'date-fns';
import { canAssign } from './employee-roles';
import { isOperationalStage } from './project-intake';
import { employeeWorkCalendar, type ComputedScheduleData } from './scheduling-engine';
import type { CompanySettings, EmployeeCategory, EmployeeScheduleSummary, OperationalStage } from './types';

export interface CapacityHours {
  staffed: number;
  projects: number;
  maintenance: number;
  open: number;
}

export interface CapacityPerson {
  employee: EmployeeScheduleSummary['employee'];
  department: EmployeeCategory;
  assignedHours: number;
  deadlineRisk: number;
  today: CapacityHours;
  status: 'available' | 'busy' | 'off';
  nextOpen?: { date: string; hours?: number };
  weeks: CapacityHours[];
}

const emptyHours = (): CapacityHours => ({ staffed: 0, projects: 0, maintenance: 0, open: 0 });
const emptyDepartments = () => ({ designers: emptyHours(), developers: emptyHours(), qa: emptyHours() });

function addHours(total: CapacityHours, hours: CapacityHours) {
  total.staffed += hours.staffed;
  total.projects += hours.projects;
  total.maintenance += hours.maintenance;
  total.open += hours.open;
}

export function buildCapacityOutlook(schedule: ComputedScheduleData, settings: CompanySettings, today: string, weekCount: number) {
  const staff = Object.values(schedule.employeeSummaries).flatMap((summary) => {
    const { employee } = summary;
    // Shared staff contribute their hours once, under their primary planning department.
    const departments: EmployeeCategory[] = [employee.category, 'designers', 'developers', 'qa'];
    const department = departments.find((category) => canAssign(employee, category));
    if (!department) return [];
    const bookings = [...summary.activeAssignments, ...summary.queuedAssignments];
    const person: CapacityPerson = {
      employee, department,
      assignedHours: bookings.reduce((total, assignment) => total + assignment.remainingHours, 0),
      deadlineRisk: bookings.filter((assignment) => {
        const deadline = assignment.expectedCompletionDate ?? assignment.project.targetDeliveryDate;
        return deadline && assignment.computedEndDate > deadline;
      }).length,
      today: emptyHours(), status: 'off', weeks: [],
    };
    return [{ summary, person, calendar: employeeWorkCalendar(settings, employee, summary.activeMaintenance), bookings }];
  });
  const totals = emptyHours();
  let from = parseISO(today);
  const weeks = Array.from({ length: weekCount }, (_, weekIndex) => {
    const end = endOfWeek(from, { weekStartsOn: 1 });
    const week = { start: format(from, 'yyyy-MM-dd'), end: format(end, 'yyyy-MM-dd'), hours: emptyHours(), departments: emptyDepartments() };
    for (const { person } of staff) person.weeks.push(emptyHours());
    for (let day = from; day <= end; day = addDays(day, 1)) {
      const date = format(day, 'yyyy-MM-dd');
      for (const { summary, person, calendar, bookings } of staff) {
        if (summary.employee.availabilityDate && date < summary.employee.availabilityDate) continue;
        const staffed = calendar.scheduledHours(date);
        if (!staffed) continue;
        const available = calendar.capacity(date);
        const booked = bookings.reduce((sum, assignment) => {
          const start = assignment.remainingWorkStartDate;
          if (!start || date < start || date > assignment.computedEndDate) return sum;
          const startHour = date === start ? assignment.firstDayStartHour : 0;
          const endHour = date === assignment.computedEndDate ? assignment.lastDayEndHour : available;
          return sum + Math.max(0, endHour - startHour);
        }, 0);
        const projects = Math.min(available, booked);
        const hours = { staffed, projects, maintenance: staffed - available, open: Math.round((available - projects) * 1_000_000) / 1_000_000 };
        if (date === today) {
          person.today = hours;
          person.status = hours.open > 0 ? 'available' : 'busy';
        }
        if (hours.open > 0 && !person.nextOpen) person.nextOpen = { date, hours: hours.open };
        addHours(week.hours, hours);
        addHours(week.departments[person.department], hours);
        addHours(person.weeks[weekIndex], hours);
      }
    }
    addHours(totals, week.hours);
    from = addDays(end, 1);
    return week;
  });

  const people = staff.map(({ summary, person }) => {
    if (!person.nextOpen && summary.nextAvailableDate) person.nextOpen = { date: summary.nextAvailableDate };
    return person;
  });

  const workRemaining: Record<OperationalStage, { assigned: number; unstaffed: number; paused: number }> = {
    designing: { assigned: 0, unstaffed: 0, paused: 0 }, development: { assigned: 0, unstaffed: 0, paused: 0 }, qa: { assigned: 0, unstaffed: 0, paused: 0 },
  };
  for (const forecast of Object.values(schedule.projectForecasts)) {
    const { project, currentStageAssignments, currentStageRemainingHours } = forecast;
    if (!isOperationalStage(project.currentStage)) continue;
    const demand = workRemaining[project.currentStage];
    if (project.overallStatus === 'paused') {
      demand.paused += currentStageRemainingHours;
    } else if (project.overallStatus === 'active') {
      if (forecast.isUnassigned) demand.unstaffed += currentStageRemainingHours;
      for (const assignment of currentStageAssignments) {
        if (assignment.status === 'paused') demand.paused += assignment.remainingHours;
        else if (!assignment.employee?.active) demand.unstaffed += assignment.remainingHours;
        else demand.assigned += assignment.remainingHours;
      }
    }
  }
  return { totals, weeks, workRemaining, people };
}
