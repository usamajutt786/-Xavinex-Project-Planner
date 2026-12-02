import { z } from 'zod';
import { arrangements, isoDate, isoMonth, simplePaymentMethods } from '../payroll';
import { employeeRoles } from '../employee-roles';
import { checklistLabelIsSafe, checklistLabelMaxLength, storedChecklistIds } from '../project-checklists';

export const id = z.string().regex(/^[a-zA-Z0-9_-][a-zA-Z0-9_./:-]{0,159}$/)
  .refine((value) => !['__proto__', 'prototype', 'constructor'].includes(value));
const title = z.string().trim().min(1).max(240);
const text = z.string().max(10000);
const notes = text.optional();
export const date = z.string().refine(isoDate);
const timestamp = z.string().max(40).refine((value) => isoDate(value) || z.iso.datetime({ offset: true }).safeParse(value).success);
export const month = z.string().refine(isoMonth);
const count = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const money = count.max(999999999999);
const hours = z.number().min(0).max(1000000);
export const monthlyHours = z.number().min(0).max(1000).multipleOf(0.01);
const dayHours = z.number().positive().max(24);
const weekdays = z.array(z.number().int().min(0).max(6)).min(1).max(7).refine((days) => new Set(days).size === days.length);
const ids = z.array(id).max(10000).refine((items) => new Set(items).size === items.length);
const stage = z.enum(['locked', 'designing', 'development', 'qa', 'maintenance', 'completed']);
const category = z.enum(['designers', 'developers', 'qa']);
const priority = z.enum(['urgent', 'high', 'medium', 'low']);
export const timezone = z.string().min(1).max(100).refine((value) => {
  try { new Intl.DateTimeFormat('en-CA', { timeZone: value }); return true; } catch { return false; }
});
const stageEntry = z.strictObject({
  stage, status: z.enum(['pending', 'in_progress', 'completed', 'skipped', 'returned']), assignedEmployeeIds: ids,
  estimatedHours: hours, remainingHours: hours.optional(), actualStartDate: date.optional(), expectedCompletionDate: date.optional(),
  actualCompletionDate: date.optional(), notes,
});
const externalLink = z.string().max(2048).refine((value) => {
  if (!value) return true;
  try { return ['https:', 'http:'].includes(new URL(value).protocol); } catch { return false; }
});
const projectChecklist = z.strictObject({
  templateVersion: z.literal(2).optional(),
  statuses: z.partialRecord(z.enum(storedChecklistIds), z.enum(['complete', 'not_applicable'])),
  customItems: z.array(z.strictObject({
    id: z.uuid(), category: z.enum(['business', 'design', 'technical']),
    label: z.string().trim().min(1).max(checklistLabelMaxLength).refine(checklistLabelIsSafe),
    status: z.enum(['pending', 'complete', 'not_applicable']),
  })).refine((items) => new Set(items.map((item) => item.id)).size === items.length),
});
const project = z.strictObject({
  id, name: title, clientName: title, description: notes, lockedDate: date, expectedStartDate: date.optional(),
  targetDeliveryDate: date.optional(), priority, currentStage: stage, overallStatus: z.enum(['active', 'paused', 'archived', 'completed']),
  pausedAt: date.optional(),
  designEstimateHours: hours, devEstimateHours: hours, qaEstimateHours: hours, defaultMaintenanceMonths: count.max(1200),
  projectManagerName: notes, externalLink: externalLink.optional(), notes, history: z.record(stage, stageEntry),
  checklist: projectChecklist.optional(),
  isDemo: z.boolean().optional(), finalCompletionDate: date.optional(), createdAt: timestamp, updatedAt: timestamp,
}).refine((item) => Object.entries(item.history).every(([key, value]) => key === value.stage));
export const employee = z.strictObject({
  id, name: title, initials: z.string().max(24), category, role: z.enum([...employeeRoles, 'QA & Testing']).optional(),
  additionalRoles: z.array(category).max(3).optional(), employmentType: z.enum(['in_house', 'outsourced']).optional(),
  workingHoursPerDay: dayHours, workingDays: weekdays, availabilityDate: date.optional(), active: z.boolean(),
  leaveDates: z.array(date).max(5000), notes, isDemo: z.boolean().optional(),
});
const assignment = z.strictObject({
  id, projectId: id, employeeId: id, stage: z.enum(['designing', 'development', 'qa']),
  status: z.enum(['queued', 'in_progress', 'paused', 'ready_for_next', 'completed']), queuePosition: count,
  estimatedHours: hours, remainingHours: hours, executionMode: z.enum(['sequential', 'parallel']),
  dailyAllocatedHours: z.number().min(0).max(24).optional(), assignedDate: date, scheduledStartDate: date.optional(),
  workProgressDate: date.optional(),
  expectedCompletionDate: date.optional(), actualStartDate: date.optional(), actualCompletionDate: date.optional(), notes, isDemo: z.boolean().optional(),
});
const maintenance = z.strictObject({
  id, projectId: id, developerIds: ids, startDate: date, endDate: date,
  durationType: z.enum(['days', 'weeks', 'calendar_months', 'custom']), durationValue: count.max(100000),
  status: z.enum(['active', 'expiring_soon', 'expired', 'extended', 'completed']),
  totalEstimatedHours: hours.optional(), remainingWorkloadAsOfDate: date.optional(), weeklyReservedHours: hours.optional(), specificWorkHours: hours.optional(),
  onHold: z.boolean().optional(), extendedCount: count.optional(), notes, completedAt: date.optional(), isDemo: z.boolean().optional(),
}).refine((item) => item.endDate >= item.startDate);
export const settings = z.strictObject({
  companyName: title, defaultDailyWorkingHours: dayHours, workingDays: weekdays, timezone,
  holidays: z.array(z.strictObject({ date, label: title })).max(5000),
  defaultMaintenanceDurationMonths: count.max(1200), maintenanceWarningDays: count.max(3650),
  maintenanceUrgentDays: count.max(3650), theme: z.enum(['light', 'dark', 'system']),
});
const modelList = <T extends z.ZodType<{ id: string }>>(schema: T) => z.array(schema).max(10000)
  .refine((items) => new Set(items.map((item) => item.id)).size === items.length);
const changes = <T extends z.ZodType<{ id: string }>>(schema: T) => z.strictObject({ put: modelList(schema), remove: ids });
export const operationPatch = z.strictObject({
  projects: changes(project).optional(), employees: changes(employee).optional(), assignments: changes(assignment).optional(),
  maintenanceRecords: changes(maintenance).optional(), settings: settings.optional(), dismissedNotificationIds: ids.optional(),
});
export const operations = z.strictObject({
  version: z.literal(1), projects: modelList(project), employees: modelList(employee), assignments: modelList(assignment),
  maintenanceRecords: modelList(maintenance), settings, dismissedNotificationIds: ids.default([]),
});

const labels = z.array(title).min(1).max(100);
export const payrollSettings = z.strictObject({
  currency: z.literal('PKR'), dailyHours: dayHours, workingDays: weekdays, overtimeMultiplier: z.number().positive().max(10),
  hoursMode: z.enum(['calendar', 'manual']), manualHours: monthlyHours, payDay: count.min(1).max(31),
  rounding: z.enum(['paisa', 'rupee']), categories: labels, deductionCategories: labels, methods: labels,
});
export const compensation = z.strictObject({
  mode: z.enum(['monthly', 'project']), monthlySalary: money, dailyHours: dayHours.optional(),
  useTeamWorkingDays: z.boolean().optional(), overtime: z.boolean(), multiplier: z.number().positive().max(10).optional(),
  startDate: date.optional(), paymentMethod: z.string().max(240), bankAccount: notes, projectAmount: money, paymentTerms: notes,
});
const adjustment = z.strictObject({ id, amount: money, category: title, description: text, date, notes: text });
export const extras = z.strictObject({
  bonus: money, subscription: money, incentive: money, previous: money, deduction: money,
  recognition: money.optional(), otherAddition: money.optional(), otherDeduction: money.optional(),
});
export const salary = z.strictObject({
  id, employeeId: id, name: title, role: title, outsourced: z.boolean(), basic: money, expected: monthlyHours,
  actualHours: monthlyHours.optional(), regular: monthlyHours, leave: monthlyHours, paidAdjustment: monthlyHours, overtime: monthlyHours,
  overtimeApproved: z.boolean(), overtimeEligible: z.boolean(), multiplier: z.number().positive().max(10),
  rateSnapshot: z.strictObject({ regular: count, overtime: count }).optional(),
  additions: modelList(adjustment.extend({ approved: z.boolean() })), deductions: modelList(adjustment),
  repayments: z.array(z.strictObject({ loanId: id, amount: money })).max(1000),
  carries: z.array(z.strictObject({ from: id, amount: money })).max(1000),
  method: z.string().max(240), hold: z.boolean(), confirmedAt: timestamp.nullable().optional(), extras: extras.optional(),
  addedAfterFinalization: z.literal(true).optional(),
});
const period = z.strictObject({
  month, status: z.enum(['Draft', 'Ready for Payment', 'Finalized']), expectedOverride: monthlyHours.optional(), dueDate: date,
  rounding: z.enum(['paisa', 'rupee']), rows: modelList(salary), finalizedAt: timestamp.optional(), recoveredPreviously: z.boolean().optional(),
});
export const loan = z.strictObject({
  id, employeeId: id, name: title, kind: z.enum(['Advance', 'Loan']), date, amount: money.min(1), monthly: money.min(1), notes: text,
}).refine((item) => item.monthly <= item.amount);
const installment = z.strictObject({
  id, name: title, amount: money.min(1), trigger: z.enum(['date', 'completion', 'milestone']), expectedDate: date, reachedDate: date.optional(),
});
export const agreement = z.strictObject({
  id, projectId: id, projectName: title, employeeId: id, name: title, role: title, amount: money.min(1),
  arrangement: z.enum(arrangements), terms: text, notes: text, method: z.string().max(240), installments: modelList(installment).min(1),
}).refine((item) => item.installments.reduce((total, part) => total + part.amount, 0) === item.amount);
export const paymentMethod = z.enum(simplePaymentMethods);
export const payment = z.strictObject({
  id, salaryId: id.optional(), agreementId: id.optional(), installmentId: id.optional(), standaloneOutsourced: z.literal(true).optional(),
  outsourcedPaymentId: id.optional(), employeeId: id, name: title, role: title, project: z.string().max(240).optional(), period: month.optional(),
  amount: money.min(1), date, method: title, reference: text, transaction: text, notes: text,
  proof: z.strictObject({ name: title, data: z.string().max(2800000).regex(/^data:(?:application\/pdf|image\/(?:png|jpeg|webp|gif));base64,[a-zA-Z0-9+/=]+$/) }).optional(),
}).refine((item) => Number(Boolean(item.salaryId && item.period)) + Number(Boolean(item.agreementId && item.installmentId))
  + Number(Boolean(item.standaloneOutsourced)) + Number(Boolean(item.outsourcedPaymentId)) === 1
  && Boolean(item.salaryId) === Boolean(item.period) && Boolean(item.agreementId) === Boolean(item.installmentId));
export const payableInput = z.strictObject({ id, employeeId: id, projectId: id, amount: money.min(1), notes: text });
const payable = payableInput.extend({ name: title, role: title, project: title, createdDate: date });
export const audit = z.strictObject({ date: timestamp, action: title, subject: z.string().max(1000) });
export const payrollBackup = z.strictObject({
  settings: payrollSettings, compensation: z.record(id, compensation), periods: z.record(month, period),
  payments: modelList(payment), loans: modelList(loan), agreements: modelList(agreement),
  outsourcedPayables: modelList(payable).optional(), demoSeeded: z.boolean().optional(), audit: z.array(audit).max(10000),
});
