'use client';

import React, { useMemo, useState } from 'react';
import { Eye, RotateCcw, CheckCircle2 } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { formatShortDate } from '../../lib/theme-helpers';

export default function CompletedProjectsView() {
  const {
    state,
    globalSearch,
    openProjectDrawer,
    reopenProject,
  } = useOperations();

  const [empFilter, setEmpFilter] = useState('all');
  const [clientFilter, setClientFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState('all');
  const [yearFilter, setYearFilter] = useState('all');

  const empMap = useMemo(
    () => new Map(state.employees.map((e) => [e.id, e.name])),
    [state.employees]
  );

  const completedProjects = useMemo(
    () => state.projects.filter((p) => p.currentStage === 'completed'),
    [state.projects]
  );

  const clients = useMemo(
    () =>
      Array.from(new Set(completedProjects.map((p) => p.clientName))).sort(),
    [completedProjects]
  );

  const years = useMemo(() => {
    const yrs = completedProjects
      .map((p) => (p.finalCompletionDate || p.updatedAt).slice(0, 4))
      .filter(Boolean);
    return Array.from(new Set(yrs)).sort().reverse();
  }, [completedProjects]);

  const query = globalSearch.trim().toLowerCase();

  const filtered = useMemo(() => {
    return completedProjects.filter((p) => {
      const allIds = [
        ...(p.history.designing?.assignedEmployeeIds || []),
        ...(p.history.development?.assignedEmployeeIds || []),
        ...(p.history.qa?.assignedEmployeeIds || []),
        ...(p.history.maintenance?.assignedEmployeeIds || []),
      ];
      if (empFilter !== 'all' && !allIds.includes(empFilter)) return false;
      if (clientFilter !== 'all' && p.clientName !== clientFilter) return false;

      const compDate = p.finalCompletionDate || p.updatedAt;
      if (yearFilter !== 'all' && !compDate.startsWith(yearFilter)) return false;
      if (
        monthFilter !== 'all' &&
        compDate.slice(5, 7) !== monthFilter.padStart(2, '0')
      ) {
        return false;
      }

      if (query) {
        const names = allIds.map((id) => empMap.get(id) || '').join(' ');
        if (
          !`${p.name} ${p.clientName} ${names}`.toLowerCase().includes(query)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [
    completedProjects,
    empFilter,
    clientFilter,
    yearFilter,
    monthFilter,
    query,
    empMap,
  ]);

  const formatIds = (ids?: string[]) => {
    if (!ids || ids.length === 0) return '—';
    return ids.map((id) => empMap.get(id) || 'Former').join(', ');
  };

  return (
    <div className="space-y-4 max-w-[1440px] mx-auto">
      {/* Filters */}
      <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2.5 text-xs">
        <select
          value={empFilter}
          onChange={(e) => setEmpFilter(e.target.value)}
          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        >
          <option value="all">All Employees</option>
          {state.employees.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>

        <select
          value={clientFilter}
          onChange={(e) => setClientFilter(e.target.value)}
          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        >
          <option value="all">All Clients</option>
          {clients.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        >
          <option value="all">All Months</option>
          {[
            'Jan',
            'Feb',
            'Mar',
            'Apr',
            'May',
            'Jun',
            'Jul',
            'Aug',
            'Sep',
            'Oct',
            'Nov',
            'Dec',
          ].map((m, idx) => (
            <option key={m} value={String(idx + 1)}>
              {m}
            </option>
          ))}
        </select>

        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
        >
          <option value="all">All Years</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-400 bg-slate-50/70 dark:bg-slate-950/60">
                <th className="py-2.5 px-3.5">Project / Client</th>
                <th className="py-2.5 px-3">Designer</th>
                <th className="py-2.5 px-3">Developer(s)</th>
                <th className="py-2.5 px-3">QA</th>
                <th className="py-2.5 px-3">Locked</th>
                <th className="py-2.5 px-3">Design Done</th>
                <th className="py-2.5 px-3">Dev Done</th>
                <th className="py-2.5 px-3">Delivered</th>
                <th className="py-2.5 px-3">Maint Period</th>
                <th className="py-2.5 px-3">Final Completed</th>
                <th className="py-2.5 px-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={11}
                    className="py-10 text-center text-slate-500 dark:text-slate-400"
                  >
                    No completed projects match these filters.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr
                    key={p.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="py-2.5 px-3.5">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{p.name}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 pl-5">
                        {p.clientName}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      {formatIds(p.history.designing?.assignedEmployeeIds)}
                    </td>
                    <td className="py-2.5 px-3">
                      {formatIds(p.history.development?.assignedEmployeeIds)}
                    </td>
                    <td className="py-2.5 px-3">
                      {formatIds(p.history.qa?.assignedEmployeeIds)}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-[11px]">
                      {formatShortDate(p.lockedDate)}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-[11px]">
                      {formatShortDate(p.history.designing?.actualCompletionDate)}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-[11px]">
                      {formatShortDate(
                        p.history.development?.actualCompletionDate
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-[11px]">
                      {formatShortDate(
                        p.history.qa?.actualCompletionDate ||
                          p.targetDeliveryDate
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-[11px]">
                      {p.history.maintenance?.actualStartDate
                        ? `${formatShortDate(
                            p.history.maintenance.actualStartDate
                          )} → ${formatShortDate(
                            p.history.maintenance.actualCompletionDate
                          )}`
                        : '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      {formatShortDate(p.finalCompletionDate || p.updatedAt)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => openProjectDrawer(p.id)}
                          className="h-7 px-2 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                        >
                          <Eye className="w-3 h-3" />
                          <span>History</span>
                        </button>
                        <button
                          onClick={() => reopenProject(p.id, 'maintenance')}
                          className="h-7 px-2 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reopen</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
