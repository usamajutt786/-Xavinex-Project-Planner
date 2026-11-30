'use client';

import { canAssign, stageDepartment } from '../../lib/employee-roles';

import React, { useEffect, useState } from 'react';
import { X, Plus } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { convertDurationToHours } from '../../lib/scheduling-engine';
import { isOperationalStage } from '../../lib/project-intake';
import { AVAILABILITY_META, STAGE_META, STAGE_ORDER } from '../../lib/theme-helpers';
import type { DurationUnit, LifecycleStage, OperationalStage, PriorityLevel } from '../../lib/types';

type AssigneeStage = OperationalStage | 'maintenance';
const operationalStages = ['designing', 'development', 'qa'] as const;
const assignmentCategory = { ...stageDepartment, maintenance: 'developers' } as const;
const intakeLabel = 'block space-y-1 text-[11px] font-medium text-slate-600 dark:text-slate-300';
const intakeInput = 'w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono';
const assignmentPanel = 'p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3';

export default function CreateProjectModal() {
  const {
    state,
    schedule,
    todayIso,
    isCreateModalOpen,
    createModalInitialStage,
    closeCreateModal,
    createProject,
    waitForSave,
    saving,
    isHydrated,
  } = useOperations();

  const [name, setName] = useState('');
  const [clientName, setClientName] = useState('');
  const [description, setDescription] = useState('');
  const [lockedDate, setLockedDate] = useState(todayIso);
  const [expectedStartDate, setExpectedStartDate] = useState('');
  const [targetDeliveryDate, setTargetDeliveryDate] = useState('');
  const [priority, setPriority] = useState<PriorityLevel>('medium');
  const [currentStage, setCurrentStage] =
    useState<LifecycleStage>('locked');

  const [designVal, setDesignVal] = useState('3');
  const [designUnit, setDesignUnit] = useState<DurationUnit>('days');
  const [devVal, setDevVal] = useState('2');
  const [devUnit, setDevUnit] = useState<DurationUnit>('weeks');
  const [qaVal, setQaVal] = useState('2');
  const [qaUnit, setQaUnit] = useState<DurationUnit>('days');
  const [maintMonths, setMaintMonths] = useState(
    String(state.settings.defaultMaintenanceDurationMonths || 1)
  );

  const [assignees, setAssignees] = useState<Partial<Record<AssigneeStage, string[]>>>({});
  const [actualStartDate, setActualStartDate] = useState('');
  const [stageCompletionDate, setStageCompletionDate] = useState('');
  const [remainingHours, setRemainingHours] = useState('');
  const [maintenanceStartDate, setMaintenanceStartDate] = useState(todayIso);
  const [maintenanceEndDate, setMaintenanceEndDate] = useState('');
  const [completionDate, setCompletionDate] = useState(todayIso);
  const [projectManagerName, setProjectManagerName] = useState('');
  const [externalLink, setExternalLink] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (isCreateModalOpen) {
      queueMicrotask(() => {
        setName('');
        setClientName('');
        setDescription('');
        setLockedDate(todayIso);
        setExpectedStartDate('');
        setTargetDeliveryDate('');
        setPriority('medium');
        setCurrentStage(createModalInitialStage || 'locked');
        setDesignVal('3');
        setDesignUnit('days');
        setDevVal('2');
        setDevUnit('weeks');
        setQaVal('2');
        setQaUnit('days');
        setMaintMonths(
          String(state.settings.defaultMaintenanceDurationMonths || 1)
        );
        setAssignees({});
        setActualStartDate('');
        setStageCompletionDate('');
        setRemainingHours('');
        setMaintenanceStartDate(todayIso);
        setMaintenanceEndDate('');
        setCompletionDate(todayIso);
        setProjectManagerName('');
        setExternalLink('');
        setNotes('');
        setError('');
      });
    }
  }, [
    isCreateModalOpen,
    createModalInitialStage,
    todayIso,
    state.settings.defaultMaintenanceDurationMonths,
  ]);

  if (!isCreateModalOpen) return null;

  const hrsPerDay = state.settings.defaultDailyWorkingHours || 8;
  const daysPerWeek = Math.max(1, state.settings.workingDays.length || 5);

  const ongoing = isOperationalStage(currentStage);
  const assignmentStage = ongoing || currentStage === 'maintenance' ? currentStage : undefined;

  function renderAssignees(stage: AssigneeStage, current = false) {
    const candidates = state.employees.filter((employee) => canAssign(employee, assignmentCategory[stage]));
    const selected = assignees[stage] ?? [];
    return (
      <fieldset key={stage} className="space-y-1.5">
        <legend className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
          {current ? (stage === 'maintenance' ? 'Maintenance Developers (Optional)' : 'Current Team Members (Optional)') : STAGE_META[stage].label}
        </legend>
        {candidates.length ? (
          <div className="flex flex-wrap gap-2">
            {candidates.map((employee) => {
              const checked = selected.includes(employee.id);
              const summary = schedule.employeeSummaries[employee.id];
              return (
                <button
                  type="button"
                  key={employee.id}
                  aria-pressed={checked}
                  onClick={() => setAssignees((previous) => ({
                    ...previous,
                    [stage]: checked ? selected.filter((id) => id !== employee.id) : [...selected, employee.id],
                  }))}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                    checked
                      ? 'action-primary'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <span>{employee.name}</span>
                  <span className={`text-[10px] ${checked ? 'opacity-75' : 'text-slate-500 dark:text-slate-400'}`}>
                    {summary ? AVAILABILITY_META[summary.status].label : 'Available'}
                  </span>
                </button>
              );
            })}
          </div>
        ) : <p className="text-slate-500 dark:text-slate-400">No active team members are eligible for this stage.</p>}
      </fieldset>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !isHydrated) return;
    if (!name.trim() || !clientName.trim()) {
      setError('Project name and client name are required.');
      return;
    }

    setError('');
    if (ongoing && actualStartDate && stageCompletionDate && stageCompletionDate < actualStartDate) {
      setError('Expected stage completion must be on or after the actual start date.');
      return;
    }
    if (currentStage === 'maintenance' && (!maintenanceStartDate || !maintenanceEndDate || maintenanceEndDate < maintenanceStartDate)) {
      setError('Enter a maintenance end date on or after the original start date.');
      return;
    }
    const workload = remainingHours === '' ? undefined : Number(remainingHours);

    const designEstimateHours = convertDurationToHours(
      parseFloat(designVal) || 0,
      designUnit,
      hrsPerDay,
      daysPerWeek
    );
    const devEstimateHours = convertDurationToHours(
      parseFloat(devVal) || 0,
      devUnit,
      hrsPerDay,
      daysPerWeek
    );
    const qaEstimateHours = convertDurationToHours(
      parseFloat(qaVal) || 0,
      qaUnit,
      hrsPerDay,
      daysPerWeek
    );

    createProject({
      name,
      clientName,
      description,
      lockedDate: lockedDate || todayIso,
      expectedStartDate: expectedStartDate || undefined,
      targetDeliveryDate: targetDeliveryDate || undefined,
      priority,
      currentStage,
      designEstimateHours,
      devEstimateHours,
      qaEstimateHours,
      defaultMaintenanceMonths: Math.max(1, parseInt(maintMonths, 10) || 1),
      assignees,
      actualStartDate: ongoing && actualStartDate ? actualStartDate : undefined,
      stageExpectedCompletionDate: ongoing && stageCompletionDate ? stageCompletionDate : undefined,
      remainingHours: ongoing || currentStage === 'maintenance' ? workload : undefined,
      completionDate: currentStage === 'completed' ? completionDate : undefined,
      maintenance: currentStage === 'maintenance' ? {
        developerIds: assignees.maintenance ?? [],
        startDate: maintenanceStartDate, endDate: maintenanceEndDate,
      } : undefined,
      projectManagerName,
      externalLink,
      notes,
    });
    if (await waitForSave()) closeCreateModal();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[1px]">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
              Add New Project
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Choose the stage the project is in today.
            </p>
          </div>
          <button
            onClick={closeCreateModal}
            aria-label="Close dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-5 space-y-4 text-xs"
        >
          {error && (
            <div className="px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Core Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Project Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Horizon Customer Portal"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Client Name *
              </label>
              <input
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="e.g., Horizon Group"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
              Project Description (Optional)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief scope summary for leadership..."
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Dates, Priority & Stage */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Project Locked Date
              </label>
              <input
                type="date"
                value={lockedDate}
                onChange={(e) => setLockedDate(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Expected Start Date
              </label>
              <input
                type="date"
                value={expectedStartDate}
                onChange={(e) => setExpectedStartDate(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Target Delivery Date (Optional)
              </label>
              <input
                type="date"
                value={targetDeliveryDate}
                onChange={(e) => setTargetDeliveryDate(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Initial Stage
              </label>
              <select
                aria-label="Initial Stage"
                value={currentStage}
                onChange={(e) =>
                  setCurrentStage(e.target.value as LifecycleStage)
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {STAGE_ORDER.map((stage) => (
                  <option key={stage} value={stage}>
                    {stage === 'locked' ? 'Locked / Unassigned' : STAGE_META[stage].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {currentStage !== 'locked' && (
            <fieldset className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {ongoing && (
                  <>
                    <label className={intakeLabel}>
                      Actual Stage Start Date
                      <input type="date" max={todayIso} value={actualStartDate} onChange={(event) => setActualStartDate(event.target.value)} className={intakeInput} />
                    </label>
                    <label className={intakeLabel}>
                      Expected Stage Completion Date
                      <input type="date" min={actualStartDate || undefined} value={stageCompletionDate} onChange={(event) => setStageCompletionDate(event.target.value)} className={intakeInput} />
                    </label>
                  </>
                )}
                {currentStage === 'maintenance' && (
                  <>
                    <label className={intakeLabel}>
                      Original Maintenance Start Date
                      <input type="date" required max={todayIso} value={maintenanceStartDate} onChange={(event) => setMaintenanceStartDate(event.target.value)} className={intakeInput} />
                    </label>
                    <label className={intakeLabel}>
                      Expected Maintenance End Date
                      <input type="date" required min={maintenanceStartDate || undefined} value={maintenanceEndDate} onChange={(event) => setMaintenanceEndDate(event.target.value)} className={intakeInput} />
                    </label>
                  </>
                )}
                {currentStage === 'completed' ? (
                  <label className={intakeLabel}>
                    Actual Completion Date
                    <input type="date" required max={todayIso} value={completionDate} onChange={(event) => setCompletionDate(event.target.value)} className={intakeInput} />
                  </label>
                ) : (
                  <label className={intakeLabel}>
                    Remaining Estimated Workload (hours)
                    <input type="number" min="0" max="1000000" step="0.01" value={remainingHours} onChange={(event) => setRemainingHours(event.target.value)} className={intakeInput} />
                  </label>
                )}
              </div>
              {ongoing && <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">Enter the total hours remaining. The planner splits them evenly across selected team members.</p>}
            </fieldset>
          )}

          {assignmentStage && (
            <div className={assignmentPanel}>
              {renderAssignees(assignmentStage, true)}
            </div>
          )}

          {/* Stage Duration Estimates */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Estimated Stage Durations
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Designing Duration
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={designVal}
                    onChange={(e) => setDesignVal(e.target.value)}
                    className="w-20 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono tabular-nums"
                  />
                  <select
                    value={designUnit}
                    onChange={(e) =>
                      setDesignUnit(e.target.value as DurationUnit)
                    }
                    className="flex-1 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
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
                  Development Duration
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={devVal}
                    onChange={(e) => setDevVal(e.target.value)}
                    className="w-20 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono tabular-nums"
                  />
                  <select
                    value={devUnit}
                    onChange={(e) => setDevUnit(e.target.value as DurationUnit)}
                    className="flex-1 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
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
                  QA & Testing Duration
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={qaVal}
                    onChange={(e) => setQaVal(e.target.value)}
                    className="w-20 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono tabular-nums"
                  />
                  <select
                    value={qaUnit}
                    onChange={(e) => setQaUnit(e.target.value as DurationUnit)}
                    className="flex-1 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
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
                  Maintenance Commitment (Calendar Months)
                </label>
                <input
                  type="number"
                  min="1"
                  max="24"
                  value={maintMonths}
                  onChange={(e) => setMaintMonths(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Optional Assignments */}
          <details className={assignmentPanel}>
            <summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {currentStage === 'completed' ? 'Previous Team Members (Optional)' : 'Other Stage Assignees (Optional)'}
            </summary>
            {operationalStages.filter((stage) => stage !== assignmentStage).map((stage) => renderAssignees(stage))}
          </details>

          {/* Metadata & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Project Manager Name (Optional)
              </label>
              <input
                type="text"
                value={projectManagerName}
                onChange={(e) => setProjectManagerName(e.target.value)}
                placeholder="e.g., Usman Raza"
                className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                External PM Link (Optional)
              </label>
              <input
                type="url"
                value={externalLink}
                onChange={(e) => setExternalLink(e.target.value)}
                placeholder="https://..."
                className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
              Internal Notes (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Client constraints, dependencies, or kickoff notes..."
              className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={closeCreateModal}
              className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !isHydrated}
              className="h-9 px-4 rounded-lg action-primary font-medium flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Project</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
