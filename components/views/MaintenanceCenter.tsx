'use client';

import { canAssign } from '../../lib/employee-roles';

import React, { useMemo, useState } from 'react';
import {
  Wrench,
  CalendarPlus,
  CheckCircle2,
  Copy,
  PauseCircle,
  PlayCircle,
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  ShieldCheck,
} from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import {
  MAINTENANCE_STATUS_META,
  formatLongDate,
  formatShortDate,
} from '../../lib/theme-helpers';
import type { MaintenanceDurationType } from '../../lib/types';
import {
  ACTION, Breakdown, FIELD, PANEL, PROJECT_LINK, SECONDARY, Spotlight,
  StatusBadge, type BreakdownItem, type Tone,
} from './OperationsOverview';

export default function MaintenanceCenter() {
  const {
    state,
    schedule,
    globalSearch,
    todayIso,
    openProjectDrawer,
    openMaintenanceModal,
    updateMaintenance,
    extendMaintenance,
    completeMaintenanceEarly,
    pushToast,
  } = useOperations();

  const [extendingId, setExtendingId] = useState<string | null>(null);
  const [extendType, setExtendType] =
    useState<MaintenanceDurationType>('calendar_months');
  const [extendVal, setExtendVal] = useState('1');
  const [confirmCompleteId, setConfirmCompleteId] = useState<string | null>(
    null
  );
  const [editingWorkloadId, setEditingWorkloadId] = useState<string | null>(
    null
  );
  const [weeklyHrsDraft, setWeeklyHrsDraft] = useState('4');

  const query = globalSearch.trim().toLowerCase();
  const empMap = useMemo(
    () => new Map(state.employees.map((e) => [e.id, e])),
    [state.employees]
  );
  const developers = useMemo(
    () =>
      state.employees.filter(
        (e) => canAssign(e, 'developers')
      ),
    [state.employees]
  );

  const maintenanceProjects = useMemo(() => {
    return state.projects
      .filter((p) => p.currentStage === 'maintenance' && p.overallStatus !== 'archived')
      .map((p) => schedule.projectForecasts[p.id])
      .filter((f) => Boolean(f && f.activeMaintenance))
      .filter((f) => {
        if (!query) return true;
        const devs = f.assignedEmployees.map((e) => e.name).join(' ');
        return `${f.project.name} ${f.project.clientName} ${devs}`
          .toLowerCase()
          .includes(query);
      })
      .sort((a, b) =>
        (a.activeMaintenance?.endDate || '').localeCompare(
          b.activeMaintenance?.endDate || ''
        )
      );
  }, [state.projects, schedule, query]);

  const qaReadyProjects = useMemo(
    () =>
      state.projects.filter(
        (p) =>
          p.currentStage === 'qa' &&
          p.overallStatus === 'active' &&
          `${p.name} ${p.clientName}`.toLowerCase().includes(query)
      ),
    [state.projects, query]
  );

  const nextExpiry = maintenanceProjects.find(({ activeMaintenance }) =>
    activeMaintenance && activeMaintenance.status !== 'completed' && activeMaintenance.endDate >= todayIso
  );
  const coverage: BreakdownItem[] = [
    { label: 'Active', count: 0, tone: 'blue' },
    { label: 'Expiring soon', count: 0, tone: 'orange' },
    { label: 'Extended', count: 0, tone: 'softBlue' },
    { label: 'On hold', count: 0, tone: 'slate' },
  ];
  for (const { activeMaintenance: record } of maintenanceProjects) {
    const status = record!.status;
    const item = status === 'expired' ? { label: 'Expired', tone: 'red' as const }
      : status === 'completed' ? { label: 'Completed', tone: 'green' as const }
      : status === 'expiring_soon' ? coverage[1] : record!.onHold ? coverage[3]
      : status === 'extended' ? coverage[2] : coverage[0];
    const existing = coverage.find(({ label }) => label === item.label);
    if (existing) existing.count++;
    else coverage.push({ ...item, count: 1 });
  }

  const handleCopyClientMsg = async (
    projectName: string,
    clientName: string,
    startDate: string,
    endDate: string
  ) => {
    const msg = `Hi ${clientName} team,\n\nYour project "${projectName}" is covered under maintenance from ${formatLongDate(
      startDate
    )} through ${formatLongDate(
      endDate
    )}. Please reach out anytime if you need support.\n\nBest regards,\n${
      state.settings.companyName || 'Xavinex'
    } Team`;
    try {
      await navigator.clipboard.writeText(msg);
      pushToast({ type: 'success', title: 'Client maintenance message copied' });
    } catch {
      pushToast({ type: 'info', title: 'Message prepared', description: msg });
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <Spotlight
          icon={CalendarClock}
          label="Next coverage expiration"
          title={nextExpiry?.project.name ?? 'No upcoming expiration'}
          warm={nextExpiry?.activeMaintenance?.status === 'expiring_soon'}
          details={nextExpiry ? <>
            <span>{nextExpiry.project.clientName}</span>
            {nextExpiry.activeMaintenance?.onHold && <StatusBadge tone="slate">On hold</StatusBadge>}
            {nextExpiry.maintenanceRemainingDays !== undefined && (
              <StatusBadge tone={nextExpiry.activeMaintenance?.status === 'expiring_soon' ? 'orange' : 'blue'}>
                {nextExpiry.maintenanceRemainingDays === 0 ? 'Ends today' : `${nextExpiry.maintenanceRemainingDays} ${nextExpiry.maintenanceRemainingDays === 1 ? 'day' : 'days'} left`}
              </StatusBadge>
            )}
          </> : 'Scheduled coverage end dates will appear here.'}
          date={nextExpiry ? { label: 'Coverage ends', value: formatLongDate(nextExpiry.activeMaintenance?.endDate) } : undefined}
          onOpen={nextExpiry ? () => openProjectDrawer(nextExpiry.project.id) : undefined}
        />
        <Breakdown title="Coverage status" total={`${maintenanceProjects.length} ${maintenanceProjects.length === 1 ? 'commitment' : 'commitments'}`} items={coverage} />
      </div>

      <section aria-labelledby="coverage-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="coverage-heading" className="flex items-center gap-2 font-display text-base font-bold"><ShieldCheck aria-hidden="true" className="size-[18px] text-brand-link dark:text-brand-light-blue" /> Maintenance coverage</h2>
          {qaReadyProjects.length > 0 && (
            <button type="button" onClick={() => {
              const handoffs = document.getElementById('maintenance-handoffs');
              handoffs?.focus({ preventScroll: true });
              handoffs?.scrollIntoView({ block: 'start' });
            }} className={SECONDARY}>
              QA handoffs ({qaReadyProjects.length}) <ArrowUpRight aria-hidden="true" className="size-3.5" />
            </button>
          )}
        </div>
      {maintenanceProjects.length === 0 ? (
        <div className={`${PANEL} p-7 text-center text-sm text-slate-500 dark:text-slate-400`}>
          No active maintenance commitments right now.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {maintenanceProjects.map((f) => {
            const rec = f.activeMaintenance!;
            const statusMeta = MAINTENANCE_STATUS_META[rec.status];
            const totalDays = f.maintenanceTotalDays || 30;
            const elapsed = f.maintenanceElapsedDays || 0;
            const remaining = f.maintenanceRemainingDays ?? 0;
            const progressPct = Math.min(
              100,
              Math.max(0, Math.round((elapsed / Math.max(1, totalDays)) * 100))
            );
            const devNames = rec.developerIds
              .map((id) => empMap.get(id)?.name)
              .filter(Boolean)
              .join(', ');

            const urgent = remaining <= state.settings.maintenanceUrgentDays;
            const expiring = remaining <= state.settings.maintenanceWarningDays;
            const tone: Tone = urgent ? 'red' : expiring ? 'orange' : 'blue';
            const statusTone: Tone = rec.status === 'expired' ? 'red' : rec.status === 'expiring_soon' ? 'orange' : rec.status === 'completed' ? 'green' : 'blue';
            const durationUnit = { days: 'day', weeks: 'week', calendar_months: 'calendar month', custom: '' }[rec.durationType];
            return (
              <article
                key={rec.id}
                aria-label={f.project.name}
                className={`min-w-0 space-y-3.5 rounded-2xl border bg-white p-4 text-xs dark:bg-slate-900 ${urgent ? 'border-red-200 dark:border-red-900' : expiring ? 'border-amber-200 dark:border-amber-900' : 'border-slate-200 dark:border-slate-800'}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 basis-40">
                    <button type="button" onClick={() => openProjectDrawer(f.project.id)} className={`${PROJECT_LINK} font-display text-base font-bold`}>
                      <span className="wrap-anywhere">{f.project.name}</span><ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-slate-400" />
                    </button>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{f.project.clientName}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      <StatusBadge tone={statusTone}>{statusMeta.label}</StatusBadge>
                      {rec.onHold && <StatusBadge tone="slate">On hold</StatusBadge>}
                    </div>
                  </div>
                  <div className={`rounded-xl border px-3 py-2 ${urgent ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300' : expiring ? 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300' : 'border-blue-200 bg-blue-50 text-brand-link dark:border-blue-900 dark:bg-blue-950 dark:text-brand-light-blue'}`}>
                    <p className="font-display text-base font-bold tabular-nums">
                      {remaining < 0 ? `${Math.abs(remaining)}d overdue` : remaining === 0 ? 'Ends today' : `${remaining}d left`}
                    </p>
                    <time dateTime={rec.endDate} className="mt-0.5 block text-xs">{formatShortDate(rec.endDate)}</time>
                  </div>
                </div>

                <div className="space-y-2 rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-950/45">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <span className="font-semibold">Coverage period</span>
                    <span className="text-slate-500 dark:text-slate-400">{elapsed} of {totalDays} calendar days elapsed</span>
                  </div>
                  <div role="progressbar" aria-label="Coverage elapsed" aria-valuenow={progressPct} aria-valuetext={`${elapsed} of ${totalDays} calendar days elapsed`} className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div className={`h-full rounded-full ${tone === 'red' ? 'bg-error' : tone === 'orange' ? 'bg-brand-orange' : 'bg-brand-blue'}`} style={{ width: `${progressPct}%` }} />
                  </div>
                  <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-slate-600 dark:text-slate-300">
                    <span>Starts <time dateTime={rec.startDate} className="font-semibold">{formatLongDate(rec.startDate)}</time></span>
                    <span>Ends <time dateTime={rec.endDate} className="font-semibold">{formatLongDate(rec.endDate)}</time></span>
                  </div>
                  <p className="text-slate-500 dark:text-slate-400">{durationUnit ? `${rec.durationValue} ${durationUnit}${rec.durationValue === 1 ? '' : 's'}` : 'Custom period'}</p>
                </div>
                {/* Reserved Capacity & Developer Selector */}
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div className="min-w-0 rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                    <p className="text-slate-500 dark:text-slate-400">Reserved capacity</p>
                    <p className="mt-0.5 font-semibold">
                      {rec.weeklyReservedHours
                        ? `${rec.weeklyReservedHours}h per week`
                        : rec.totalEstimatedHours
                        ? `${rec.totalEstimatedHours}h estimated in total`
                        : rec.specificWorkHours
                        ? `${rec.specificWorkHours}h of specified work`
                        : 'Coverage only'}
                    </p>
                    <div className="mt-1.5 min-w-0">
                      {editingWorkloadId === rec.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            aria-label="Weekly maintenance hours"
                            min="0"
                            step="0.5"
                            value={weeklyHrsDraft}
                            onChange={(e) => setWeeklyHrsDraft(e.target.value)}
                            className="w-16 h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                          />
                          <span className="text-[11px] text-slate-400">h/wk</span>
                          <button
                            onClick={() => {
                              const val = parseFloat(weeklyHrsDraft) || 0;
                              updateMaintenance(rec.id, {
                                weeklyReservedHours: val > 0 ? val : undefined,
                                totalEstimatedHours: undefined,
                              });
                              setEditingWorkloadId(null);
                            }}
                            className={`${ACTION} action-primary`}
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => {
                            setWeeklyHrsDraft(
                              String(rec.weeklyReservedHours || 0)
                            );
                            setEditingWorkloadId(rec.id);
                          }}
                          className={SECONDARY}
                        >
                          Edit Hours
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="min-w-0 rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                    <p className="text-slate-500 dark:text-slate-400">Coverage owner</p>
                    {rec.developerIds.length > 1 && <p className="mt-0.5 wrap-anywhere font-semibold">{devNames}</p>}
                    <select
                      aria-label="Change maintenance developer"
                      value={rec.developerIds[0] || ''}
                      onChange={(e) =>
                        updateMaintenance(rec.id, {
                          developerIds: e.target.value ? [e.target.value] : [],
                        })
                      }
                      className={`${FIELD} mt-1.5 w-full ${rec.developerIds.length === 0 ? 'text-amber-700 dark:text-amber-300' : 'font-semibold'}`}
                    >
                      <option value="">Unassigned</option>
                      {developers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Extend Subpanel */}
                {extendingId === rec.id && (
                  <div className="p-3 rounded-lg bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-900/60 flex flex-wrap items-center gap-2">
                    <span className="font-medium text-indigo-800 dark:text-indigo-200">
                      Extend by
                    </span>
                    <input
                      type="number"
                      aria-label="Extension length"
                      min="1"
                      value={extendVal}
                      onChange={(e) => setExtendVal(e.target.value)}
                      className="w-16 h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                    />
                    <select
                      aria-label="Extension unit"
                      value={extendType}
                      onChange={(e) =>
                        setExtendType(e.target.value as MaintenanceDurationType)
                      }
                      className="h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      <option value="calendar_months">Calendar Month(s)</option>
                      <option value="weeks">Week(s)</option>
                      <option value="days">Day(s)</option>
                    </select>
                    <button
                      onClick={() => {
                        extendMaintenance(
                          rec.id,
                          extendType,
                          parseInt(extendVal, 10) || 1
                        );
                        setExtendingId(null);
                      }}
                      className={`${ACTION} action-primary`}
                    >
                      Apply
                    </button>
                    <button
                      onClick={() => setExtendingId(null)}
                      className={SECONDARY}
                    >
                      Cancel
                    </button>
                  </div>
                )}

                {/* Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      onClick={() => setExtendingId(rec.id)}
                      className={`${SECONDARY} text-brand-link dark:text-brand-light-blue`}
                    >
                      <CalendarPlus className="w-3 h-3" />
                      <span>Extend</span>
                    </button>

                    <button
                      onClick={() =>
                        updateMaintenance(rec.id, { onHold: !rec.onHold })
                      }
                      className={SECONDARY}
                    >
                      {rec.onHold ? (
                        <>
                          <PlayCircle className="w-3 h-3 text-emerald-600" />
                          <span>Release Hold</span>
                        </>
                      ) : (
                        <>
                          <PauseCircle className="w-3 h-3 text-amber-600" />
                          <span>Place on Hold</span>
                        </>
                      )}
                    </button>

                    <button
                      onClick={() =>
                        handleCopyClientMsg(
                          f.project.name,
                          f.project.clientName,
                          rec.startDate,
                          rec.endDate
                        )
                      }
                      className={SECONDARY}
                    >
                      <Copy className="w-3 h-3" />
                      <span>Copy Client Message</span>
                    </button>
                  </div>

                  {confirmCompleteId === rec.id ? (
                    <div className="flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                      <button
                        onClick={() => {
                          completeMaintenanceEarly(rec.id);
                          setConfirmCompleteId(null);
                        }}
                        className={`${ACTION} bg-emerald-600 text-white`}
                      >
                        Confirm Complete
                      </button>
                      <button
                        onClick={() => setConfirmCompleteId(null)}
                        className={SECONDARY}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirmCompleteId(rec.id)}
                      className={`${SECONDARY} text-emerald-700 dark:text-emerald-300`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Complete Early</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
      </section>

      {qaReadyProjects.length > 0 && (
        <section aria-labelledby="maintenance-handoffs" className={PANEL}>
          <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <h2 id="maintenance-handoffs" tabIndex={-1} className="flex items-center gap-2 font-display text-base font-bold"><Wrench aria-hidden="true" className="size-[18px] text-brand-link dark:text-brand-light-blue" /> Start maintenance from QA</h2>
          </div>
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {qaReadyProjects.map((project) => (
              <li key={project.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div className="min-w-0">
                  <button type="button" onClick={() => openProjectDrawer(project.id)} className={`${PROJECT_LINK} text-sm`}>{project.name}<ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-slate-400" /></button>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{project.clientName}</p>
                </div>
                <button type="button" onClick={() => openMaintenanceModal(project.id)} className={`${ACTION} action-primary`}><Wrench aria-hidden="true" className="size-3.5" /> Start Maintenance</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
