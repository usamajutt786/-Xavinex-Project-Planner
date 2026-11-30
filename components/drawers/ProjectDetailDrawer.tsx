'use client';

import React, { useState } from 'react';
import {
  X,
  ExternalLink,
  AlertTriangle,
  ArrowRight,
  RotateCcw,
  Pause,
  Play,
  Archive,
  Wrench,
  UserPlus,
  CheckCircle2,
  SkipForward,
} from 'lucide-react';
import { usePayroll } from '../../context/PayrollContext';
import { useOperations } from '../../context/OperationsContext';
import {
  PRIORITY_META,
  STAGE_META,
  STAGE_ORDER,
  formatHoursAsDuration,
  formatShortDate,
} from '../../lib/theme-helpers';
import type { LifecycleStage, OperationalStage, PriorityLevel } from '../../lib/types';
import ProjectActivityHistory from './ProjectActivityHistory';
import { getProjectStageNav } from '../layout/ProjectWorkflow';

export default function ProjectDetailDrawer() {
  const { ready: payrollReady, openAgreement } = usePayroll();
  const {
    state,
    schedule,
    selectedProjectId,
    closeProjectDrawer,
    updateProject,
    changeProjectPriority,
    pauseProject,
    resumeProject,
    archiveProject,
    deleteProject,
    saving,
    reopenProject,
    transitionProjectStage,
    updateAssignment,
    openAssignModal,
    openMaintenanceModal,
    openEmployeeDrawer,
    activeNav,
    navigateWithFilter,
  } = useOperations();

  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const [confirmArchive, setConfirmArchive] = useState(false);

  if (!selectedProjectId) return null;

  const project = state.projects.find((p) => p.id === selectedProjectId);
  if (!project) return null;

  const forecast = schedule.projectForecasts[project.id];
  const empMap = new Map(state.employees.map((e) => [e.id, e]));
  const currIdx = STAGE_ORDER.indexOf(project.currentStage);
  const nextStage = currIdx < STAGE_ORDER.length - 1 ? STAGE_ORDER[currIdx + 1] : null;
  const prevStage = currIdx > 0 ? STAGE_ORDER[currIdx - 1] : null;

  const isOperationalStage =
    project.currentStage === 'designing' ||
    project.currentStage === 'development' ||
    project.currentStage === 'qa';

  const stageColor = STAGE_META[project.currentStage];
  const stageNav = getProjectStageNav(project.currentStage);
  const maintRecord = state.maintenanceRecords.find(
    (m) => m.projectId === project.id
  );

  const handleStageMove = (target: LifecycleStage, skip = false) => {
    if (target === 'maintenance') {
      openMaintenanceModal(project.id);
      return;
    }
    transitionProjectStage(project.id, target, { skipCurrent: skip });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[1px]">
      <div
        className="flex-1"
        onClick={closeProjectDrawer}
      />
      <aside className="w-full max-w-2xl bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col h-full overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs">
              <span className={`w-2 h-2 rounded-full ${stageColor.dot}`} />
              <span className={`font-medium ${stageColor.text}`}>
                {stageColor.label}
              </span>
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <span className="text-slate-500 dark:text-slate-400">
                {project.clientName}
              </span>
              {project.overallStatus === 'paused' && (
                <>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="text-amber-600 dark:text-amber-400 font-medium">
                    Paused
                  </span>
                </>
              )}
              {forecast?.isOverdue && (
                <>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="text-red-600 dark:text-red-400 font-semibold">
                    Overdue
                  </span>
                </>
              )}
            </div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-1 font-display truncate">
              {project.name}
            </h2>
            {project.description && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {project.description}
              </p>
            )}
            {activeNav !== stageNav && project.overallStatus !== 'archived' && (
              <button
                type="button"
                onClick={() => {
                  closeProjectDrawer();
                  navigateWithFilter(stageNav);
                }}
                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-link hover:underline dark:text-brand-light-blue"
              >
                Open {stageNav === 'all_projects' ? 'Projects' : stageColor.label}
                <ArrowRight aria-hidden="true" className="size-3.5" />
              </button>
            )}
          </div>

          <button
            onClick={closeProjectDrawer}
            aria-label="Close project details"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
          {/* Overdue Warning & Revision Prompt */}
          {forecast?.isOverdue && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/60 space-y-2">
              <div className="flex items-center gap-2 text-red-700 dark:text-red-300 font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Current stage is past its expected completion date — revise remaining duration
                </span>
              </div>
              <div className="space-y-1.5">
                {forecast.currentStageAssignments
                  .filter((a) => a.isOverdue)
                  .map((a) => (
                    <div
                      key={a.id}
                      className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 px-3 py-2 rounded-lg border border-red-200/70 dark:border-red-900/50"
                    >
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {a.employee?.name} · was due{' '}
                        <span className="font-mono">
                          {formatShortDate(a.expectedCompletionDate ?? project.targetDeliveryDate)}
                        </span>
                      </span>
                      <div className="flex items-center gap-2">
                        <label className="text-slate-500">Remaining hrs:</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          key={a.remainingHours}
                          defaultValue={a.remainingHours}
                          onBlur={(event) => {
                            const remainingHours = event.currentTarget.valueAsNumber;
                            if (event.currentTarget.validity.valid && Number.isFinite(remainingHours) && remainingHours !== a.remainingHours) {
                              updateAssignment(a.id, { remainingHours, expectedCompletionDate: undefined });
                            } else {
                              event.currentTarget.value = String(a.remainingHours);
                            }
                          }}
                          className="w-16 h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                        />
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Key Metadata Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
            <div>
              <div className="text-[11px] text-slate-400">Priority</div>
              <select
                value={project.priority}
                onChange={(e) =>
                  changeProjectPriority(project.id, e.target.value as PriorityLevel)
                }
                className={`mt-1 h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 ${
                  PRIORITY_META[project.priority].textClass
                }`}
              >
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>

            <div>
              <div className="text-[11px] text-slate-400">Locked Date</div>
              <div className="mt-1.5 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatShortDate(project.lockedDate)}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-slate-400">
                Committed Delivery
              </div>
              <input
                type="date"
                aria-label="Committed delivery date"
                value={project.targetDeliveryDate || ''}
                onChange={(e) =>
                  updateProject(project.id, {
                    targetDeliveryDate: e.target.value || undefined,
                  })
                }
                className="mt-1 h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px] w-full"
              />
            </div>

            <div>
              <div className="text-[11px] text-slate-400">
                {project.overallStatus === 'paused' ? 'Stage finish if resumed' : 'Current Stage Forecast'}
              </div>
              <div className="mt-1.5 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {formatShortDate(forecast?.currentStageEndDate)}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-slate-400">
                {project.overallStatus === 'paused' ? 'Delivery if resumed' : 'Expected Overall Delivery'}
              </div>
              <div className="mt-1.5 font-mono tabular-nums font-medium text-blue-600 dark:text-blue-400">
                {formatShortDate(forecast?.forecastOverallDeliveryDate)}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-slate-400">
                Remaining Stage Work
              </div>
              <div className="mt-1.5 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatHoursAsDuration(
                  forecast?.currentStageRemainingHours || 0,
                  state.settings.defaultDailyWorkingHours
                )}
              </div>
            </div>
          </div>

          {/* Stage Action Bar */}
          <div className="flex flex-wrap items-center gap-2">
            {isOperationalStage && (
              <button
                onClick={() =>
                  openAssignModal({
                    projectId: project.id,
                    stage: project.currentStage as OperationalStage,
                  })
                }
                className="h-8 px-3 rounded-lg action-primary font-medium flex items-center gap-1.5 whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Assign Employee</span>
              </button>
            )}

            {project.currentStage === 'locked' && (
              <>
                <button
                  onClick={() => handleStageMove('designing')}
                  className="h-8 px-3 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-medium flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>Move to Designing</span>
                </button>
                <button
                  onClick={() => handleStageMove('development', true)}
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium flex items-center gap-1.5 whitespace-nowrap"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  <span>Skip Design → Dev</span>
                </button>
              </>
            )}

            {nextStage && project.currentStage !== 'locked' && (
              <button
                onClick={() => handleStageMove(nextStage)}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium flex items-center gap-1.5 whitespace-nowrap"
              >
                {nextStage === 'maintenance' ? (
                  <Wrench className="w-3.5 h-3.5 text-teal-600" />
                ) : (
                  <ArrowRight className="w-3.5 h-3.5" />
                )}
                <span>
                  {nextStage === 'maintenance'
                    ? 'Start Maintenance'
                    : `Move to ${STAGE_META[nextStage].label}`}
                </span>
              </button>
            )}

            {prevStage &&
              project.currentStage !== 'completed' &&
              project.currentStage !== 'locked' && (
                <button
                  onClick={() => handleStageMove(prevStage)}
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Return to {STAGE_META[prevStage].shortLabel}</span>
                </button>
              )}

            {project.currentStage === 'completed' ? (
              <button
                onClick={() => reopenProject(project.id, 'maintenance')}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium flex items-center gap-1.5 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reopen Project</span>
              </button>
            ) : project.overallStatus === 'paused' ? (
              <button
                onClick={() => resumeProject(project.id)}
                className="h-8 px-3 rounded-lg border border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 font-medium flex items-center gap-1.5 whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Resume</span>
              </button>
            ) : (
              <button
                onClick={() => pauseProject(project.id)}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center gap-1.5 whitespace-nowrap"
              >
                <Pause className="w-3.5 h-3.5" />
                <span>Pause</span>
              </button>
            )}

            {!confirmArchive ? (
              <button
                onClick={() => setConfirmArchive(true)}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-red-50 dark:hover:bg-red-950/30 text-slate-500 hover:text-red-600 flex items-center gap-1.5 whitespace-nowrap"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>Archive</span>
              </button>
            ) : (
              <button
                onClick={() => {
                  archiveProject(project.id);
                  setConfirmArchive(false);
                  closeProjectDrawer();
                }}
                className="h-8 px-3 rounded-lg bg-red-600 text-white font-medium flex items-center gap-1.5 whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Confirm Archive</span>
              </button>
            )}
            {project.overallStatus === 'archived' && (
              <button type="button" disabled={saving}
                className="h-8 rounded-lg border border-red-200 px-3 text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950"
                onClick={async () => {
                  if (window.confirm('Permanently delete this archived project and its assignments?')) {
                    if (await deleteProject(project.id)) closeProjectDrawer();
                  }
                }}>
                Delete project
              </button>
            )}
          </div>

          <ProjectActivityHistory key={project.id} projectId={project.id} />

          {/* Active Stage Assignments (Editable remaining hours) */}
          {forecast && forecast.currentStageAssignments.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Active Stage Assignments
              </h3>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {forecast.currentStageAssignments.map((a) => (
                  <div
                    key={a.id}
                    className="p-3 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <button
                        onClick={() => {
                          closeProjectDrawer();
                          openEmployeeDrawer(a.employeeId);
                        }}
                        className="font-semibold text-slate-900 dark:text-slate-100 hover:underline"
                      >
                        {a.employee?.name}
                      </button>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                        Queue #{a.queuePosition} · {formatShortDate(a.computedStartDate)} →{' '}
                        {formatShortDate(a.computedEndDate)}
                      </div>
                      {payrollReady && a.employee?.employmentType === 'outsourced' &&
                        <button type="button" className="mt-1 text-[11px] font-semibold text-brand-link hover:underline dark:text-brand-light-blue"
                          onClick={() => { closeProjectDrawer(); openAgreement({ projectId: project.id, employeeId: a.employeeId }); }}>
                          Add outsourced payment
                        </button>}
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="text-[11px] text-slate-500">
                        Est (h):
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={a.estimatedHours}
                        onChange={(e) =>
                          updateAssignment(a.id, {
                            estimatedHours: Math.max(0, Number(e.target.value)),
                          })
                        }
                        className="w-14 h-7 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono tabular-nums"
                      />
                      <label className="text-[11px] text-slate-500">
                        Rem (h):
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="1000000"
                        step="0.01"
                        key={a.remainingHours}
                        defaultValue={a.remainingHours}
                        onBlur={(event) => {
                          const remainingHours = event.currentTarget.valueAsNumber;
                          if (event.currentTarget.validity.valid && Number.isFinite(remainingHours) && remainingHours !== a.remainingHours) {
                            updateAssignment(a.id, { remainingHours });
                          } else {
                            event.currentTarget.value = String(a.remainingHours);
                          }
                        }}
                        className="w-14 h-7 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono tabular-nums"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Stage Estimate Durations */}
          <div className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Original Stage Estimates (Hours)
            </h3>
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  Designing (h)
                </label>
                <input
                  type="number"
                  min="0"
                  value={project.designEstimateHours}
                  onChange={(e) =>
                    updateProject(project.id, {
                      designEstimateHours: Math.max(
                        0,
                        parseFloat(e.target.value) || 0
                      ),
                    })
                  }
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  Development (h)
                </label>
                <input
                  type="number"
                  min="0"
                  value={project.devEstimateHours}
                  onChange={(e) =>
                    updateProject(project.id, {
                      devEstimateHours: Math.max(
                        0,
                        parseFloat(e.target.value) || 0
                      ),
                    })
                  }
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  QA & Testing (h)
                </label>
                <input
                  type="number"
                  min="0"
                  value={project.qaEstimateHours}
                  onChange={(e) =>
                    updateProject(project.id, {
                      qaEstimateHours: Math.max(
                        0,
                        parseFloat(e.target.value) || 0
                      ),
                    })
                  }
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Maintenance Summary */}
          {maintRecord && (
            <div className="p-3.5 rounded-xl bg-teal-50/50 dark:bg-teal-950/20 border border-teal-200 dark:border-teal-900/60 space-y-1.5">
              <div className="font-semibold text-teal-800 dark:text-teal-300">
                Maintenance Commitment
              </div>
              <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
                <div>
                  <span className="text-slate-500 block font-sans">Start</span>
                  <span>{formatShortDate(maintRecord.startDate)}</span>
                </div>
                <div>
                  <span className="text-slate-500 block font-sans">End</span>
                  <span>{formatShortDate(maintRecord.endDate)}</span>
                </div>
                <div>
                  <span className="text-slate-500 block font-sans">
                    Reserved
                  </span>
                  <span>
                    {maintRecord.weeklyReservedHours
                      ? `${maintRecord.weeklyReservedHours}h/wk`
                      : 'Coverage only'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Project Lifecycle History */}
          <div className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Project Lifecycle History
            </h3>
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
              {STAGE_ORDER.map((st) => {
                const entry = project.history[st];
                const meta = STAGE_META[st];
                const names = (entry?.assignedEmployeeIds || [])
                  .map((id) => empMap.get(id)?.name)
                  .filter(Boolean);
                const isCurrent = project.currentStage === st;
                const start = isCurrent ? forecast?.currentStageStartDate ?? entry?.actualStartDate : entry?.actualStartDate;
                const finish = isCurrent ? forecast?.currentStageEndDate ?? entry?.expectedCompletionDate : entry?.expectedCompletionDate;
                return (
                  <div
                    key={st}
                    className={`p-3 flex flex-wrap items-center justify-between gap-2 ${
                      isCurrent
                        ? 'bg-slate-50 dark:bg-slate-800/50'
                        : 'bg-white dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`w-2 h-2 rounded-full ${meta.dot}`} />
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {meta.label}
                      </span>
                      <span className="text-[11px] text-slate-500 capitalize">
                        · {entry?.status?.replace('_', ' ') || 'pending'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums text-right">
                      <div>
                        {names.length > 0 ? names.join(', ') : '—'}
                      </div>
                      <div>
                        {start ? `Start ${formatShortDate(start)}` : ''}
                        {entry?.actualCompletionDate
                          ? ` · Done ${formatShortDate(entry.actualCompletionDate)}`
                          : finish
                          ? ` · ${isCurrent && project.overallStatus === 'paused' ? 'If resumed' : 'Exp'} ${formatShortDate(finish)}`
                          : ''}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Notes & External Link */}
          <div className="space-y-2 pb-4">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Notes & External Reference
              </h3>
              {!editingNotes && (
                <button
                  onClick={() => {
                    setNotesDraft(project.notes || '');
                    setEditingNotes(true);
                  }}
                  className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Edit Notes
                </button>
              )}
            </div>
            {editingNotes ? (
              <div className="space-y-2">
                <textarea
                  rows={3}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => setEditingNotes(false)}
                    className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => {
                      updateProject(project.id, { notes: notesDraft });
                      setEditingNotes(false);
                    }}
                    className="px-3 py-1 rounded action-primary"
                  >
                    Save
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                {project.notes || 'No notes recorded.'}
              </div>
            )}
            {project.externalLink && (
              <a
                href={project.externalLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400 hover:underline"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open external project link</span>
              </a>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
