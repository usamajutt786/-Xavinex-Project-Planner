'use client';

import React, { useState } from 'react';
import {
  Search,
  Plus,
  Bell,
  Sun,
  Moon,
  X,
  AlertTriangle,
  CheckCircle2,
  Info,
  Menu,
} from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import type { NavSection } from '../../lib/types';

const NAV_TITLES: Record<NavSection, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Dashboard',
    subtitle: '',
  },
  all_projects: {
    title: 'All Projects',
    subtitle: 'Complete list of projects across every lifecycle stage',
  },
  project_checklists: {
    title: 'Project Checklists',
    subtitle: 'Project onboarding and internal handover',
  },
  designing: {
    title: 'Designing',
    subtitle: 'Unassigned design projects, designer queues, and completion schedule',
  },
  development: {
    title: 'Development',
    subtitle: 'Developer ownership, personal queues, parallel workloads, and unassigned intake',
  },
  qa: {
    title: 'QA & Testing',
    subtitle: 'Testing queues, release verification, and maintenance handoff',
  },
  maintenance: {
    title: 'Maintenance',
    subtitle: 'Calendar-based maintenance commitments, expiry tracking, and reserved capacity',
  },
  overall_queue: {
    title: 'Overall Project Queue',
    subtitle: 'Chronological company schedule across Designing, Development, QA, and Maintenance',
  },
  completed: {
    title: 'Completed Projects',
    subtitle: 'Delivered projects with full historical stage ownership and dates',
  },
  payroll: { title: 'Payroll', subtitle: 'Compensation and payments' },
  team: {
    title: 'Team Management',
    subtitle: 'Team directory, project ownership, and availability',
  },
  drag_drop: {
    title: 'Drag & Drop Planner',
    subtitle: 'Project stages and deadline-ordered employee queues',
  },
  timeline: {
    title: 'Timeline Calendar',
    subtitle: 'Scheduled project blocks and maintenance coverage by team member',
  },
  capacity: {
    title: 'Capacity & Forecasting',
    subtitle: 'Weekly staffing capacity, booked work, and unstaffed demand',
  },
  settings: {
    title: 'Settings',
    subtitle: 'Company working schedule, maintenance defaults, and data controls',
  },
};

interface TopHeaderProps {
  mobileNavOpen: boolean;
  openMobileNav: () => void;
  account: React.ReactNode;
}

export default function TopHeader({ mobileNavOpen, openMobileNav, account }: TopHeaderProps) {
  const {
    state,
    schedule,
    activeNav,
    globalSearch,
    setGlobalSearch,
    openCreateModal,
    openProjectDrawer,
    dismissNotification,
    toggleTheme,
    isHydrated,
  } = useOperations();

  const [notifOpen, setNotifOpen] = useState(false);

  const meta = NAV_TITLES[activeNav];
  const notifications = schedule.notifications;

  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3.5 dark:border-slate-800 dark:bg-slate-900 sm:gap-4 sm:px-5 xl:px-7">
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={openMobileNav}
          aria-label="Open navigation"
          aria-expanded={mobileNavOpen}
          aria-controls="workspace-sidebar"
          className="grid size-8 shrink-0 place-items-center rounded-lg border border-slate-200 text-brand-link dark:border-slate-800 dark:text-brand-light-blue md:hidden"
        >
          <Menu aria-hidden="true" className="size-4" />
        </button>
        <div className="min-w-0">
          <h1 className="truncate font-display text-sm font-bold sm:text-base">{meta.title}</h1>
          {meta.subtitle && (
            <p className="hidden truncate text-xs text-slate-500 dark:text-slate-400 lg:block">{meta.subtitle}</p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
        {/* Global search */}
        <div className="relative hidden w-44 md:block xl:w-60">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            aria-label="Search projects, clients, and team"
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            placeholder="Search projects, clients, team..."
            className="w-full h-9 pl-8 pr-7 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-blue/50"
          />
          {globalSearch && (
            <button
              onClick={() => setGlobalSearch('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Maintenance notifications */}
        <div className="relative">
          <button
            onClick={() => setNotifOpen((v) => !v)}
            aria-label="Maintenance notifications"
            aria-expanded={notifOpen}
            className="relative h-9 w-9 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-950"
          >
            <Bell className="w-4 h-4" />
            {notifications.length > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-brand-orange text-black text-[10px] font-semibold tabular-nums flex items-center justify-center">
                {notifications.length}
              </span>
            )}
          </button>

          {notifOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setNotifOpen(false)}
              />
              <div className="fixed left-3 right-3 top-16 z-50 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96">
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Maintenance Notifications ({notifications.length})
                  </span>
                  <button
                    onClick={() => setNotifOpen(false)}
                    aria-label="Close maintenance notifications"
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      No active maintenance alerts right now.
                    </div>
                  ) : (
                    notifications.map((n) => {
                      const Icon =
                        n.severity === 'urgent' || n.severity === 'warning'
                          ? AlertTriangle
                          : n.severity === 'success'
                          ? CheckCircle2
                          : Info;
                      const iconCls =
                        n.severity === 'urgent'
                          ? 'text-red-600 dark:text-red-400'
                          : n.severity === 'warning'
                          ? 'text-amber-600 dark:text-amber-400'
                          : n.severity === 'success'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-teal-600 dark:text-teal-400';

                      return (
                        <div
                          key={n.id}
                          className="p-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 flex items-start gap-2.5"
                        >
                          <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconCls}`} />
                          <button
                            onClick={() => {
                              openProjectDrawer(n.projectId);
                              setNotifOpen(false);
                            }}
                            className="flex-1 text-left min-w-0"
                          >
                            <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                              {n.title}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {n.description}
                            </div>
                          </button>
                          <button
                            onClick={() => dismissNotification(n.id)}
                            aria-label="Dismiss alert"
                            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Theme toggle */}
        <button
          onClick={toggleTheme}
          aria-label="Toggle color theme"
          className="h-9 w-9 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-950"
        >
          {state.settings.theme === 'dark' ? (
            <Sun className="w-4 h-4" />
          ) : (
            <Moon className="w-4 h-4" />
          )}
        </button>

        {/* Prominent Add Project button */}
        <button
          onClick={() => openCreateModal('locked')}
          disabled={!isHydrated}
          aria-label="Add Project"
          className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-brand-orange px-2.5 text-xs font-bold text-black transition-colors hover:bg-brand-light-orange sm:px-3.5"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Add Project</span>
        </button>
        {account}
      </div>
    </header>
  );
}
