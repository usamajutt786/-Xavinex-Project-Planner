'use client';

import { usePayroll } from '../../context/PayrollContext';
import { canAssign } from '../../lib/employee-roles';

import React, { useEffect, useMemo, useState } from 'react';
import { X, AlertTriangle, CheckCircle2, ArrowRight, Users } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import {
  convertDurationToHours,
  previewNewAssignment,
} from '../../lib/scheduling-engine';
import {
  AVAILABILITY_META,
  CATEGORY_META,
  formatHoursAsDuration,
  formatShortDate,
} from '../../lib/theme-helpers';
import type { DurationUnit, EmployeeCategory } from '../../lib/types';

export default function AssignEmployeeModal() {
  const { openAgreement, ready: payrollReady } = usePayroll();
  const {
    state,
    schedule,
    todayIso,
    assignModal,
    closeAssignModal,
    assignEmployee,
    closeProjectDrawer,
    assignMultipleDevelopers,
    reassignAssignment,
    waitForSave,
    saving,
  } = useOperations();

  const project = useMemo(
    () =>
      assignModal
        ? state.projects.find((p) => p.id === assignModal.projectId)
        : undefined,
    [assignModal, state.projects]
  );

  const stageCategory: EmployeeCategory =
    assignModal?.stage === 'designing'
      ? 'designers'
      : assignModal?.stage === 'development'
      ? 'developers'
      : 'qa';

  const candidates = useMemo(
    () =>
      state.employees.filter(
        (e) => canAssign(e, stageCategory)
      ),
    [state.employees, stageCategory]
  );

  const defaultHours = useMemo(() => {
    if (!project || !assignModal) return 40;
    if (assignModal.stage === 'designing') return project.designEstimateHours || 24;
    if (assignModal.stage === 'development') return project.devEstimateHours || 64;
    return project.qaEstimateHours || 16;
  }, [project, assignModal]);

  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [multiDevMode, setMultiDevMode] = useState(false);
  const [multiAllocations, setMultiAllocations] = useState<
    Record<string, { selected: boolean; hours: number }>
  >({});

  const [durationVal, setDurationVal] = useState('5');
  const [durationUnit, setDurationUnit] = useState<DurationUnit>('days');
  const [executionMode, setExecutionMode] = useState<'sequential' | 'parallel'>(
    'sequential'
  );
  const [dailyAllocatedHours, setDailyAllocatedHours] = useState('4');

  useEffect(() => {
    if (assignModal && project && !saving) {
      queueMicrotask(() => {
        const avail = candidates.find(
          (c) => schedule.employeeSummaries[c.id]?.status === 'available'
        );
        const firstId = avail?.id || candidates[0]?.id || '';
        setSelectedEmpId(firstId);
        setMultiDevMode(false);
        const map: Record<string, { selected: boolean; hours: number }> = {};
        candidates.forEach((c) => {
          map[c.id] = {
            selected: false,
            hours: Math.max(8, Math.round(defaultHours / 2)),
          };
        });
        setMultiAllocations(map);
        setDurationVal(String(defaultHours));
        setDurationUnit('hours');
        setExecutionMode('sequential');
        setDailyAllocatedHours('4');
      });
    }
  }, [assignModal, project, candidates, defaultHours, schedule.employeeSummaries, saving]);

  const estimatedHours = useMemo(() => {
    const hrsPerDay = state.settings.defaultDailyWorkingHours || 8;
    const daysPerWeek = Math.max(1, state.settings.workingDays.length || 5);
    return convertDurationToHours(
      parseFloat(durationVal) || 0,
      durationUnit,
      hrsPerDay,
      daysPerWeek
    );
  }, [durationVal, durationUnit, state.settings]);

  const preview = useMemo(() => {
    if (!assignModal || !selectedEmpId || multiDevMode) return null;
    return previewNewAssignment(
      state,
      schedule,
      {
        employeeId: selectedEmpId,
        projectId: assignModal.projectId,
        stage: assignModal.stage,
        assignmentId: assignModal.existingAssignmentId,
        durationHours: Math.max(1, estimatedHours),
        executionMode,
        dailyAllocatedHours:
          executionMode === 'parallel'
            ? parseFloat(dailyAllocatedHours) || 4
            : undefined,
      },
      todayIso
    );
  }, [
    assignModal,
    selectedEmpId,
    multiDevMode,
    state,
    schedule,
    estimatedHours,
    executionMode,
    dailyAllocatedHours,
    todayIso,
  ]);

  if (!assignModal || !project) return null;

  const isReassign = Boolean(assignModal.existingAssignmentId);
  const roleLabel = CATEGORY_META[stageCategory].singularLabel;


  const handleConfirm = async (withAgreement = false) => {
    if (saving) return;
    if (isReassign && assignModal.existingAssignmentId) {
      if (!selectedEmpId) return;
      reassignAssignment(assignModal.existingAssignmentId, selectedEmpId);
      if (!await waitForSave()) return;
      closeAssignModal();
      if (withAgreement) {
        closeProjectDrawer();
        openAgreement({ projectId: project.id, employeeId: selectedEmpId });
      }
      return;
    }

    if (multiDevMode && assignModal.stage === 'development') {
      const chosen = Object.entries(multiAllocations)
        .filter(([, v]) => v.selected && v.hours > 0)
        .map(([employeeId, v]) => ({ employeeId, estimatedHours: v.hours }));
      if (chosen.length === 0) return;
      assignMultipleDevelopers({
        projectId: project.id,
        allocations: chosen,
      });
      if (!await waitForSave()) return;
      closeAssignModal();
      return;
    }

    if (!selectedEmpId) return;
    assignEmployee({
      projectId: project.id,
      employeeId: selectedEmpId,
      stage: assignModal.stage,
      estimatedHours: Math.max(1, estimatedHours),
      executionMode,
      dailyAllocatedHours:
        executionMode === 'parallel'
          ? parseFloat(dailyAllocatedHours) || 4
          : undefined,
    });
    if (!await waitForSave()) return;
    closeAssignModal();
    if (withAgreement) {
      closeProjectDrawer();
      openAgreement({ projectId: project.id, employeeId: selectedEmpId });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[1px]">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
              {isReassign ? `Reassign ${roleLabel}` : `Assign ${roleLabel}`} —{' '}
              {project.name}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Client: {project.clientName} · All active{' '}
              {CATEGORY_META[stageCategory].label.toLowerCase()} shown below
            </p>
          </div>
          <button
            onClick={closeAssignModal}
            aria-label="Close dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {/* Multi-developer toggle for Development stage */}
          {!isReassign && assignModal.stage === 'development' && (
            <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>
                  Assign multiple developers with separate hour estimates?
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMultiDevMode((v) => !v)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                  multiDevMode
                    ? 'action-primary'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                {multiDevMode ? 'Single Developer' : 'Multiple Developers'}
              </button>
            </div>
          )}

          {/* Employee Selection List */}
          {candidates.length === 0 ? (
            <div className="p-6 text-center text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              No active {CATEGORY_META[stageCategory].label.toLowerCase()} found. Add one in Team Management first.
            </div>
          ) : multiDevMode ? (
            <div className="space-y-2">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Select developers and specify each developer&apos;s estimated hours (project total is not auto-duplicated):
              </div>
              {candidates.map((emp) => {
                const sum = schedule.employeeSummaries[emp.id];
                const availMeta = sum
                  ? AVAILABILITY_META[sum.status]
                  : AVAILABILITY_META.available;
                const row = multiAllocations[emp.id] || {
                  selected: false,
                  hours: 32,
                };
                return (
                  <div
                    key={emp.id}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                      row.selected
                        ? 'border-slate-900 dark:border-slate-100 bg-slate-50 dark:bg-slate-800/50'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <label className="flex items-center gap-3 cursor-pointer flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) =>
                          setMultiAllocations((prev) => ({
                            ...prev,
                            [emp.id]: { ...row, selected: e.target.checked },
                          }))
                        }
                        className="rounded border-slate-300"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                          <span>{emp.name}</span>
                          <span className={`text-[11px] ${availMeta.textClass}`}>
                            · {availMeta.label}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {sum?.currentProjectNames.length
                            ? `Current: ${sum.currentProjectNames.join(', ')} (ends ${formatShortDate(sum.currentProjectCompletionDate)})`
                            : 'No active projects'}
                          {' · '}
                          Queued: {sum?.queuedAssignments.length || 0}
                          {sum?.busyUntilDate
                            ? ` · Busy until ${formatShortDate(sum.busyUntilDate)}`
                            : ''}
                        </div>
                      </div>
                    </label>
                    {row.selected && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="number"
                          min="1"
                          value={row.hours}
                          onChange={(e) =>
                            setMultiAllocations((prev) => ({
                              ...prev,
                              [emp.id]: {
                                ...row,
                                hours: Math.max(1, parseFloat(e.target.value) || 0),
                              },
                            }))
                          }
                          className="w-16 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                        />
                        <span className="text-slate-500">hrs</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {candidates.map((emp) => {
                const sum = schedule.employeeSummaries[emp.id];
                const availMeta = sum
                  ? AVAILABILITY_META[sum.status]
                  : AVAILABILITY_META.available;
                const isSelected = selectedEmpId === emp.id;

                return (
                  <button
                    type="button"
                    key={emp.id}
                    onClick={() => setSelectedEmpId(emp.id)}
                    className={`w-full text-left p-3 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'border-slate-900 dark:border-slate-100 bg-slate-50 dark:bg-slate-800/60'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {emp.name}
                        </span>
                        <span className={`text-[11px] ${availMeta.textClass}`}>
                          · {availMeta.label}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {sum && sum.currentProjectNames.length > 0 ? (
                          <>
                            Current: {sum.currentProjectNames.join(', ')} (ends{' '}
                            <span className="font-mono">
                              {formatShortDate(sum.currentProjectCompletionDate)}
                            </span>
                            )
                          </>
                        ) : (
                          'Immediate start available'
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0 font-mono tabular-nums text-[11px]">
                      <div className="text-slate-700 dark:text-slate-300">
                        {sum?.queuedAssignments.length || 0} queued ·{' '}
                        {formatHoursAsDuration(
                          sum?.totalRemainingHours || 0,
                          emp.workingHoursPerDay
                        )}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400">
                        {sum?.busyUntilDate
                          ? `Busy until ${formatShortDate(sum.busyUntilDate)}`
                          : 'Free now'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Duration and execution mode */}
          {!isReassign && !multiDevMode && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Estimated Duration
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min="1"
                    step="0.5"
                    value={durationVal}
                    onChange={(e) => setDurationVal(e.target.value)}
                    className="w-16 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                  />
                  <select
                    value={durationUnit}
                    onChange={(e) =>
                      setDurationUnit(e.target.value as DurationUnit)
                    }
                    className="flex-1 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="hours">Hours</option>
                    <option value="days">Working days</option>
                    <option value="weeks">Weeks</option>
                    <option value="months">Months</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Execution Mode
                </label>
                <select
                  value={executionMode}
                  onChange={(e) =>
                    setExecutionMode(
                      e.target.value as 'sequential' | 'parallel'
                    )
                  }
                  className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="sequential">Sequential Queue</option>
                  <option value="parallel">Parallel Active</option>
                </select>
              </div>
            </div>
          )}

          {!isReassign && !multiDevMode && executionMode === 'parallel' && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <div className="font-medium text-slate-800 dark:text-slate-200">
                  Daily Allocated Hours for {project.name}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Used to schedule parallel projects concurrently without over-allocating.
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min="1"
                  max="12"
                  step="0.5"
                  value={dailyAllocatedHours}
                  onChange={(e) => setDailyAllocatedHours(e.target.value)}
                  className="w-16 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                />
                <span className="text-slate-500">h/day</span>
              </div>
            </div>
          )}

          {/* Live Before/After Assignment Preview */}
          {preview && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Assignment Preview
                </span>
                <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
                  Queue #{preview.queuePosition} · {preview.projectDurationHours}h
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                <div>
                  <div className="text-[10px] text-slate-400">Expected Start</div>
                  <div className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                    {formatShortDate(preview.expectedStartDate)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">
                    Expected Finish
                  </div>
                  <div className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                    {formatShortDate(preview.expectedCompletionDate)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">
                    Current Busy Until
                  </div>
                  <div className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {preview.currentBusyUntilDate
                      ? formatShortDate(preview.currentBusyUntilDate)
                      : 'Free now'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">
                    Revised Busy Until
                  </div>
                  <div className="font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-1">
                    <ArrowRight className="w-3 h-3" />
                    <span>{formatShortDate(preview.revisedBusyUntilDate)}</span>
                  </div>
                </div>
              </div>

              {preview.parallelOverCapacityWarning && (
                <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 flex items-center gap-2 text-[11px]">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{preview.parallelOverCapacityWarning}</span>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={closeAssignModal}
            className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium"
          >
            Cancel
          </button>
          {payrollReady && !multiDevMode && candidates.some((employee) => employee.id === selectedEmpId && employee.employmentType === 'outsourced') &&
            <button type="button" onClick={() => void handleConfirm(true)} disabled={saving}
              className="min-h-9 rounded-lg border border-brand-blue px-3 text-xs font-semibold text-brand-link dark:text-brand-light-blue">
              {isReassign ? 'Reassign' : 'Assign'} &amp; add payment record
            </button>}
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={saving || (!multiDevMode && !selectedEmpId)}
            className="h-9 px-4 rounded-lg action-primary disabled:opacity-40 text-xs font-medium flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>
              {isReassign ? 'Confirm Reassignment' : 'Confirm Assignment'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
