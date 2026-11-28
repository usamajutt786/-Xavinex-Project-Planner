'use client';

import { canAssign } from '../../lib/employee-roles';

import React, { useEffect, useMemo, useState } from 'react';
import { X, Wrench, Copy, Check } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { calculateMaintenanceEndDate } from '../../lib/scheduling-engine';
import { formatLongDate } from '../../lib/theme-helpers';
import type { MaintenanceDurationType } from '../../lib/types';

export default function StartMaintenanceModal() {
  const {
    state,
    todayIso,
    maintenanceModalProjectId,
    closeMaintenanceModal,
    startMaintenance,
    waitForSave,
    saving,
    pushToast,
  } = useOperations();

  const project = useMemo(
    () =>
      maintenanceModalProjectId
        ? state.projects.find((p) => p.id === maintenanceModalProjectId)
        : undefined,
    [maintenanceModalProjectId, state.projects]
  );

  const developers = useMemo(
    () =>
      state.employees.filter(
        (e) => canAssign(e, 'developers')
      ),
    [state.employees]
  );

  const [selectedDevIds, setSelectedDevIds] = useState<string[]>([]);
  const [startDate, setStartDate] = useState(todayIso);
  const [durationType, setDurationType] =
    useState<MaintenanceDurationType>('calendar_months');
  const [durationValue, setDurationValue] = useState('1');
  const [customEndDate, setCustomEndDate] = useState('');
  const [workloadMode, setWorkloadMode] = useState<'none' | 'weekly' | 'total'>(
    'none'
  );
  const [workloadHours, setWorkloadHours] = useState('4');
  const [notes, setNotes] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (project) {
      queueMicrotask(() => {
        // Automatically prefill developer(s) who completed Development
        const devHistoryIds =
          project.history.development?.assignedEmployeeIds || [];
        const activeDevIds = state.assignments
          .filter(
            (a) =>
              a.projectId === project.id &&
              a.stage === 'development' &&
              a.employeeId
          )
          .map((a) => a.employeeId);
        const prefilled = Array.from(new Set([...devHistoryIds, ...activeDevIds]));
        setSelectedDevIds(prefilled);
        setStartDate(todayIso);
        setDurationType('calendar_months');
        setDurationValue(String(project.defaultMaintenanceMonths || 1));
        setCustomEndDate('');
        setWorkloadMode('none');
        setWorkloadHours('4');
        setNotes('');
        setCopied(false);
      });
    }
  }, [project, state.assignments, todayIso]);

  const computedEndDate = useMemo(() => {
    return calculateMaintenanceEndDate(
      startDate || todayIso,
      durationType,
      parseInt(durationValue, 10) || 1,
      customEndDate || undefined
    );
  }, [startDate, todayIso, durationType, durationValue, customEndDate]);

  if (!project) return null;

  const toggleDev = (devId: string) => {
    setSelectedDevIds((prev) =>
      prev.includes(devId) ? prev.filter((id) => id !== devId) : [...prev, devId]
    );
  };

  const handleCopyMessage = async () => {
    const msg = `Hi ${project.clientName} team,\n\nWe are pleased to confirm that "${project.name}" has officially entered its committed maintenance period.\n• Maintenance Start Date: ${formatLongDate(startDate)}\n• Maintenance End Date: ${formatLongDate(computedEndDate)}\n\nPlease let us know if you need any assistance during this support window.\n\nBest regards,\n${state.settings.companyName || 'Xavinex'} Team`;
    try {
      await navigator.clipboard.writeText(msg);
      setCopied(true);
      pushToast({
        type: 'success',
        title: 'Client confirmation message copied',
      });
      setTimeout(() => setCopied(false), 2500);
    } catch {
      pushToast({
        type: 'info',
        title: 'Message ready',
        description: msg,
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const hrs = Math.max(0, parseFloat(workloadHours) || 0);
    startMaintenance({
      projectId: project.id,
      developerIds: selectedDevIds,
      startDate: startDate || todayIso,
      durationType,
      durationValue: parseInt(durationValue, 10) || 1,
      customEndDate: durationType === 'custom' ? computedEndDate : undefined,
      weeklyReservedHours:
        workloadMode === 'weekly' && hrs > 0 ? hrs : undefined,
      totalEstimatedHours:
        workloadMode === 'total' && hrs > 0 ? hrs : undefined,
      notes,
    });
    if (await waitForSave()) closeMaintenanceModal();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[1px]">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
                Start Maintenance — {project.name}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Client: {project.clientName} · Calendar-based duration
              </p>
            </div>
          </div>
          <button
            onClick={closeMaintenanceModal}
            aria-label="Close dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-5 space-y-4 text-xs"
        >
          {/* Maintenance Developers */}
          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Assigned Maintenance Developer(s) (Prefilled from Development)
            </label>
            <div className="flex flex-wrap gap-2">
              {developers.map((dev) => {
                const selected = selectedDevIds.includes(dev.id);
                return (
                  <button
                    type="button"
                    key={dev.id}
                    onClick={() => toggleDev(dev.id)}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs transition-colors ${
                      selected
                        ? 'bg-teal-600 text-white border-teal-600'
                        : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {dev.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Start Date & Calendar Duration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Maintenance Start Date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Duration Type
              </label>
              <select
                value={durationType}
                onChange={(e) =>
                  setDurationType(e.target.value as MaintenanceDurationType)
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="calendar_months">Calendar Months</option>
                <option value="weeks">Weeks</option>
                <option value="days">Calendar Days</option>
                <option value="custom">Custom End Date</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {durationType !== 'custom' ? (
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Duration Value
                </label>
                <input
                  type="number"
                  min="1"
                  value={durationValue}
                  onChange={(e) => setDurationValue(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                />
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Custom End Date
                </label>
                <input
                  type="date"
                  value={customEndDate || computedEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
            )}

            <div className="p-2.5 rounded-lg bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900/60">
              <div className="text-[10px] uppercase tracking-wider text-teal-700 dark:text-teal-300 font-semibold">
                Calculated Expiry Date
              </div>
              <div className="text-sm font-mono font-semibold text-teal-900 dark:text-teal-100 mt-0.5">
                {formatLongDate(computedEndDate)}
              </div>
            </div>
          </div>

          {/* Optional Reserved Workload */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              Optional Reserved Maintenance Workload
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Leave as &ldquo;Coverage only&rdquo; so the developer&apos;s regular schedule is not blocked, or reserve exact support hours.
            </p>
            <div className="flex flex-wrap gap-2">
              <select
                value={workloadMode}
                onChange={(e) =>
                  setWorkloadMode(e.target.value as 'none' | 'weekly' | 'total')
                }
                className="flex-1 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="none">Coverage only (0h capacity lock)</option>
                <option value="weekly">Weekly reserved hours</option>
                <option value="total">Total estimated hours</option>
              </select>
              {workloadMode !== 'none' && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={workloadHours}
                    onChange={(e) => setWorkloadHours(e.target.value)}
                    className="w-20 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                  />
                  <span className="text-slate-500">
                    {workloadMode === 'weekly' ? 'hrs/wk' : 'hrs total'}
                  </span>
                </div>
              )}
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
              placeholder="SLA scope, warranty details..."
              className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleCopyMessage}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium flex items-center gap-1.5 whitespace-nowrap"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copied ? 'Copied' : 'Copy Client Message'}</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={closeMaintenanceModal}
                className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-9 px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-medium flex items-center gap-1.5 whitespace-nowrap"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Confirm Start Maintenance</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
