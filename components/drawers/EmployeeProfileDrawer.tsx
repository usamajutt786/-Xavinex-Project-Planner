'use client';

import { employeeRole } from '../../lib/employee-roles';

import React, { useState } from 'react';
import {
  X,
  ArrowUp,
  ArrowDown,
  Pause,
  Play,
  CheckCircle2,
  ArrowLeftRight,
  AlertTriangle,
  ArrowUpDown,
  Wrench,
  CalendarOff,
} from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { canReorderQueueItems } from '../../lib/queue-order';
import {
  ASSIGNMENT_STATUS_LABEL,
  AVAILABILITY_META,
  PRIORITY_META,
  STAGE_META,
  formatHoursAsDuration,
  formatShortDate,
} from '../../lib/theme-helpers';
import type { PriorityLevel } from '../../lib/types';

export default function EmployeeProfileDrawer() {
  const {
    state,
    schedule,
    selectedEmployeeId,
    closeEmployeeDrawer,
    updateEmployee,
    toggleLeaveDate,
    moveQueueItem,
    sortEmployeeQueueByPriority,
    updateAssignment,
    markAssignmentCompleted,
    changeProjectPriority,
    openAssignModal,
    openProjectDrawer,
  } = useOperations();

  const [newLeaveDate, setNewLeaveDate] = useState('');

  if (!selectedEmployeeId) return null;

  const employee = state.employees.find((e) => e.id === selectedEmployeeId);
  if (!employee) return null;

  const summary = schedule.employeeSummaries[employee.id];
  const availMeta = summary
    ? AVAILABILITY_META[summary.status]
    : AVAILABILITY_META.available;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[1px]">
      <div className="flex-1" onClick={closeEmployeeDrawer} />
      <aside className="w-full max-w-2xl bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col h-full overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full action-primary font-semibold text-sm flex items-center justify-center shrink-0">
              {employee.initials}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 font-display truncate">
                  {employee.name}
                </h2>
                <span className={`text-xs ${availMeta.textClass}`}>
                  · {availMeta.label}
                </span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {employeeRole(employee)} ·{' '}
                <span className="font-mono tabular-nums">
                  {employee.workingHoursPerDay}h/day
                </span>
                {summary?.weeklyMaintenanceHoursReserved
                  ? ` · ${summary.weeklyMaintenanceHoursReserved}h/wk maintenance reserved`
                  : ''}
              </div>
            </div>
          </div>

          <button
            onClick={closeEmployeeDrawer}
            aria-label="Close employee queue"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
          {/* Capacity Warning if Parallel Over Capacity */}
          {summary?.parallelOverCapacity && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Parallel daily allocations ({summary.parallelDailyHoursSum}h/day) exceed available capacity ({summary.availableDailyDevHours}h/day).
              </span>
            </div>
          )}

          {/* Summary Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
            <div>
              <div className="text-[11px] text-slate-400">
                Current Ends
              </div>
              <div className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {summary?.currentProjectCompletionDate
                  ? formatShortDate(summary.currentProjectCompletionDate)
                  : 'Free now'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Final Busy Until</div>
              <div className="mt-1 font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                {summary?.busyUntilDate
                  ? formatShortDate(summary.busyUntilDate)
                  : 'Available'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">
                Total Remaining
              </div>
              <div className="mt-1 font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                {formatHoursAsDuration(
                  summary?.totalRemainingHours || 0,
                  employee.workingHoursPerDay
                )}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Queue Count</div>
              <div className="mt-1 font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                {summary?.activeAssignments.length || 0} active ·{' '}
                {summary?.queuedAssignments.length || 0} queued
              </div>
            </div>
          </div>

          {/* Personal Project Queue */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {employee.name}&apos;s Project Queue
              </h3>
              {(summary?.allAssignments.length || 0) > 1 && (
                <button
                  onClick={() => sortEmployeeQueueByPriority(employee.id)}
                  className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-medium flex items-center gap-1.5"
                >
                  <ArrowUpDown className="w-3 h-3" />
                  <span>Break Deadline Ties by Priority</span>
                </button>
              )}
            </div>

            {!summary || summary.allAssignments.length === 0 ? (
              <div className="p-6 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                {employee.name} currently has no active or queued projects and is Available.
              </div>
            ) : (
              <div className="space-y-2.5">
                {summary.allAssignments.map((a) => {
                  const stageMeta = STAGE_META[a.stage];
                  const positions = summary.allAssignments.filter((item) =>
                    item.id === a.id || canReorderQueueItems(a, a.project, item, item.project)
                  ).map((item) => item.queuePosition);
                  const nextStage =
                    a.stage === 'designing'
                      ? 'development'
                      : a.stage === 'development'
                      ? 'qa'
                      : 'maintenance';
                  return (
                    <div
                      key={a.id}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-slate-400">
                              #{a.queuePosition}
                            </span>
                            <button
                              onClick={() => {
                                closeEmployeeDrawer();
                                openProjectDrawer(a.projectId);
                              }}
                              className="font-semibold text-sm text-slate-900 dark:text-slate-100 hover:underline truncate"
                            >
                              {a.project.name}
                            </button>
                            <span className={`text-[11px] ${stageMeta.text}`}>
                              · {stageMeta.shortLabel}
                            </span>
                            {a.isOverdue && (
                              <span className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                                · Overdue
                              </span>
                            )}
                            {a.impactedByOverdue && (
                              <span className="text-[11px] text-amber-600 dark:text-amber-400">
                                · Schedule impacted
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                            {ASSIGNMENT_STATUS_LABEL[a.status]} ·{' '}
                            {formatShortDate(a.computedStartDate)} →{' '}
                            {formatShortDate(a.computedEndDate)} · Est{' '}
                            {a.estimatedHours}h · Rem {a.remainingHours}h
                          </div>
                        </div>

                        {/* Queue Reorder Controls */}
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() =>
                              moveQueueItem(employee.id, a.id, 'up')
                            }
                            disabled={!positions.includes(a.queuePosition - 1)}
                            aria-label="Move up among projects with the same deadline"
                            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-30 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() =>
                              moveQueueItem(employee.id, a.id, 'down')
                            }
                            disabled={!positions.includes(a.queuePosition + 1)}
                            aria-label="Move down among projects with the same deadline"
                            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-30 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <select
                            aria-label="Queue position"
                            disabled={positions.length < 2}
                            value={a.queuePosition}
                            onChange={(e) =>
                              moveQueueItem(
                                employee.id,
                                a.id,
                                parseInt(e.target.value, 10)
                              )
                            }
                            className="h-7 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
                          >
                            {positions.map((position) => (
                              <option key={position} value={position}>
                                Pos {position}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Inline Editable Controls */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={a.project.priority}
                            onChange={(e) =>
                              changeProjectPriority(
                                a.projectId,
                                e.target.value as PriorityLevel
                              )
                            }
                            className={`h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] ${
                              PRIORITY_META[a.project.priority].textClass
                            }`}
                          >
                            <option value="urgent">Urgent</option>
                            <option value="high">High</option>
                            <option value="medium">Medium</option>
                            <option value="low">Low</option>
                          </select>

                          <label className="flex items-center gap-1 text-[11px] text-slate-500">
                            <span>Rem (h):</span>
                            <input
                              type="number"
                              min="1"
                              value={a.remainingHours}
                              onChange={(e) =>
                                updateAssignment(a.id, {
                                  remainingHours: Math.max(
                                    1,
                                    parseFloat(e.target.value) || 1
                                  ),
                                  expectedCompletionDate: undefined,
                                })
                              }
                              className="w-14 h-7 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                            />
                          </label>

                          <button
                            type="button"
                            onClick={() =>
                              updateAssignment(a.id, {
                                executionMode:
                                  a.executionMode === 'parallel'
                                    ? 'sequential'
                                    : 'parallel',
                                status: 'in_progress',
                                dailyAllocatedHours:
                                  a.executionMode === 'parallel'
                                    ? undefined
                                    : Math.round(
                                        employee.workingHoursPerDay / 2
                                      ),
                              })
                            }
                            className={`h-7 px-2 rounded border text-[11px] ${
                              a.executionMode === 'parallel'
                                ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
                                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {a.executionMode === 'parallel'
                              ? 'Parallel Active'
                              : 'Sequential'}
                          </button>

                          {a.executionMode === 'parallel' && (
                            <label className="flex items-center gap-1 text-[11px] text-slate-500">
                              <input
                                type="number"
                                min="0.5"
                                max="12"
                                step="0.5"
                                value={a.dailyAllocatedHours || 4}
                                onChange={(e) =>
                                  updateAssignment(a.id, {
                                    dailyAllocatedHours: Math.max(
                                      0.5,
                                      parseFloat(e.target.value) || 1
                                    ),
                                  })
                                }
                                className="w-12 h-7 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                              />
                              <span>h/day</span>
                            </label>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() =>
                              updateAssignment(a.id, {
                                status:
                                  a.status === 'paused'
                                    ? 'in_progress'
                                    : 'paused',
                              })
                            }
                            className="h-7 px-2 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1"
                          >
                            {a.status === 'paused' ? (
                              <>
                                <Play className="w-3 h-3" />
                                <span>Resume</span>
                              </>
                            ) : (
                              <>
                                <Pause className="w-3 h-3" />
                                <span>Pause</span>
                              </>
                            )}
                          </button>
                          <button
                            onClick={() =>
                              openAssignModal({
                                projectId: a.projectId,
                                stage: a.stage,
                                existingAssignmentId: a.id,
                              })
                            }
                            className="h-7 px-2 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1"
                          >
                            <ArrowLeftRight className="w-3 h-3" />
                            <span>Reassign</span>
                          </button>
                          <button
                            onClick={() =>
                              markAssignmentCompleted(
                                a.id,
                                nextStage === 'maintenance' ? undefined : nextStage
                              )
                            }
                            className="h-7 px-2.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-medium flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Complete</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Maintenance Responsibilities (Visibility without full-calendar block) */}
          {summary && summary.activeMaintenance.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Maintenance Responsibilities
              </h3>
              <div className="space-y-2">
                {summary.activeMaintenance.map((m) => {
                  const p = state.projects.find((pr) => pr.id === m.projectId);
                  return (
                    <div
                      key={m.id}
                      className="p-3 rounded-xl bg-teal-50/40 dark:bg-teal-950/20 border border-teal-200 dark:border-teal-900/60 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2">
                        <Wrench className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {p?.name || 'Project'}
                        </span>
                        <span className="text-slate-500 font-mono text-[11px]">
                          until {formatShortDate(m.endDate)}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-teal-700 dark:text-teal-300">
                        {m.weeklyReservedHours
                          ? `${m.weeklyReservedHours}h/wk reserved`
                          : 'Coverage only'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Working Hours & Leave Dates */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Schedule & Leave Dates
              </span>
              <div className="flex items-center gap-2">
                <label className="text-[11px] text-slate-500">
                  Daily Hours:
                </label>
                <input
                  type="number"
                  min="1"
                  max="16"
                  value={employee.workingHoursPerDay}
                  onChange={(e) =>
                    updateEmployee(employee.id, {
                      workingHoursPerDay: Math.max(
                        1,
                        parseFloat(e.target.value) || 8
                      ),
                    })
                  }
                  className="w-14 h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={newLeaveDate}
                onChange={(e) => setNewLeaveDate(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px]"
              />
              <button
                type="button"
                onClick={() => {
                  if (newLeaveDate) {
                    toggleLeaveDate(employee.id, newLeaveDate);
                    setNewLeaveDate('');
                  }
                }}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 flex items-center gap-1.5"
              >
                <CalendarOff className="w-3.5 h-3.5" />
                <span>Add Leave Date</span>
              </button>
            </div>

            {employee.leaveDates.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {employee.leaveDates.map((d) => (
                  <button
                    key={d}
                    onClick={() => toggleLeaveDate(employee.id, d)}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-mono flex items-center gap-1.5 hover:border-red-300"
                  >
                    <span>{formatShortDate(d)}</span>
                    <X className="w-3 h-3 text-slate-400" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
