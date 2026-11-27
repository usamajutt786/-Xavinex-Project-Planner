'use client';

import React from 'react';
import { ArrowRight, CheckCircle2, AlertTriangle, Info, XCircle, X } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { STAGE_META } from '../../lib/theme-helpers';
import { getProjectStageNav } from './ProjectWorkflow';

export default function ToastContainer() {
  const { state, activeNav, navigateWithFilter, closeProjectDrawer, toasts, dismissToast } = useOperations();

  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 left-4 z-[100] ml-auto flex max-w-sm flex-col gap-2">
      {toasts.map((toast) => {
        const project = toast.handoffProjectId
          ? state.projects.find((item) => item.id === toast.handoffProjectId && item.overallStatus !== 'archived')
          : undefined;
        const destination = project ? getProjectStageNav(project.currentStage) : undefined;
        const Icon =
          toast.type === 'success'
            ? CheckCircle2
            : toast.type === 'error'
            ? XCircle
            : toast.type === 'warning'
            ? AlertTriangle
            : Info;

        const iconColor =
          toast.type === 'success'
            ? 'text-emerald-600 dark:text-emerald-400'
            : toast.type === 'error'
            ? 'text-red-600 dark:text-red-400'
            : toast.type === 'warning'
            ? 'text-amber-600 dark:text-amber-400'
            : 'text-indigo-600 dark:text-indigo-400';

        return (
          <div
            key={toast.id}
            role="status"
            className="pointer-events-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-3.5 flex items-start gap-3"
          >
            <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {toast.title}
              </div>
              {toast.description && (
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {toast.description}
                </div>
              )}
              {project && destination && destination !== activeNav && (
                <button
                  type="button"
                  onClick={() => {
                    closeProjectDrawer();
                    navigateWithFilter(destination);
                    dismissToast(toast.id);
                  }}
                  className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-brand-link hover:underline dark:text-brand-light-blue"
                >
                  Open {destination === 'all_projects' ? 'Projects' : STAGE_META[project.currentStage].label}
                  <ArrowRight aria-hidden="true" className="size-3.5" />
                </button>
              )}
            </div>
            <button
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
