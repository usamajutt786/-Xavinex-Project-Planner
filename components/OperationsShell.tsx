'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import dynamic from 'next/dynamic';
import { OperationsProvider, useOperations } from '../context/OperationsContext';
import Sidebar from './layout/Sidebar';
import TopHeader from './layout/TopHeader';
import ProjectWorkflow, { WORKFLOW_STEPS } from './layout/ProjectWorkflow';
import ToastContainer from './layout/ToastContainer';
import CreateProjectModal from './modals/CreateProjectModal';
import AssignEmployeeModal from './modals/AssignEmployeeModal';
import StartMaintenanceModal from './modals/StartMaintenanceModal';
import ProjectDetailDrawer from './drawers/ProjectDetailDrawer';
import EmployeeProfileDrawer from './drawers/EmployeeProfileDrawer';
import ExecutiveOverview from './views/ExecutiveOverview';
import AllProjectsView from './views/AllProjectsView';
import StageModuleView from './views/StageModuleView';
import MaintenanceCenter from './views/MaintenanceCenter';
import OverallQueueView from './views/OverallQueueView';
import CompletedProjectsView from './views/CompletedProjectsView';
import TeamResourcesView from './views/TeamResourcesView';
import DragDropPlannerView from './views/DragDropPlannerView';
import TimelineCalendar from './views/TimelineCalendar';
import CapacityForecasting from './views/CapacityForecasting';
import ProjectChecklistsView from './views/ProjectChecklistsView';
import { PayrollProvider } from '../context/PayrollContext';
import LogoutButton from './auth/LogoutButton';
import SettingsView from './views/SettingsView';

const PayrollView = dynamic(() => import('./views/PayrollView'), {
  loading: () => <p role="status" className="p-5 text-sm text-slate-500">Loading payroll...</p>,
});

function MainWorkspace({ name }: { name: string }) {
  const { activeNav, isHydrated, loadError, reload, saving } = useOperations();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const closeMobileNav = useCallback(() => setMobileNavOpen(false), []);

  useEffect(() => {
    mainRef.current?.scrollTo(0, 0);
  }, [activeNav]);

  return (
    <div id="workspace-shell" className="h-dvh flex overflow-clip bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar mobileOpen={mobileNavOpen} closeMobile={closeMobileNav} />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-clip">
        <TopHeader mobileNavOpen={mobileNavOpen} openMobileNav={() => setMobileNavOpen(true)}
          account={<LogoutButton name={name} />} />
        {saving && <p role="status" className="border-b border-blue-100 bg-blue-50 px-4 py-1.5 text-xs text-slate-700 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-100">Saving workspace…</p>}

        <main ref={mainRef} className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain p-3.5 sm:p-5 xl:p-7">
          {loadError ? (
            <div role="alert" className="mx-auto max-w-xl rounded-xl border border-red-200 bg-white p-5 text-sm dark:border-red-900 dark:bg-slate-900">
              <p>{loadError}</p>
              <button type="button" onClick={() => void reload()} className="mt-3 font-bold text-brand-link dark:text-brand-light-blue">Retry</button>
            </div>
          ) : !isHydrated ? (
            <div aria-busy="true" aria-label="Loading workspace" className="space-y-4 motion-safe:animate-pulse max-w-[1440px] mx-auto">
              <div className="h-48 rounded-2xl bg-blue-50 dark:bg-blue-950" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-16 rounded-xl bg-slate-200/70 dark:bg-slate-800/70"
                  />
                ))}
              </div>
            </div>
          ) : (
            <>
              {WORKFLOW_STEPS.some((step) => step.id === activeNav) && (
                <div className="mx-auto mb-5 max-w-[1440px]">
                  <ProjectWorkflow showCounts />
                </div>
              )}
              {activeNav === 'dashboard' && <ExecutiveOverview />}
              {activeNav === 'all_projects' && <AllProjectsView />}
              {activeNav === 'project_checklists' && <ProjectChecklistsView />}
              {activeNav === 'designing' && <StageModuleView stage="designing" />}
              {activeNav === 'development' && (
                <StageModuleView stage="development" />
              )}
              {activeNav === 'qa' && <StageModuleView stage="qa" />}
              {activeNav === 'maintenance' && <MaintenanceCenter />}
              {activeNav === 'overall_queue' && <OverallQueueView />}
              {activeNav === 'completed' && <CompletedProjectsView />}
              {activeNav === 'team' && <TeamResourcesView />}
              {activeNav === 'payroll' && <PayrollView />}
              {activeNav === 'drag_drop' && <DragDropPlannerView />}
              {activeNav === 'timeline' && <TimelineCalendar />}
              {activeNav === 'capacity' && <CapacityForecasting />}
              {activeNav === 'settings' && <SettingsView />}
            </>
          )}
        </main>
      </div>

      {/* Global Modals, Slide-over Drawers & Toasts */}
      <ProjectDetailDrawer />
      <EmployeeProfileDrawer />
      <CreateProjectModal />
      <AssignEmployeeModal />
      <StartMaintenanceModal />
      <ToastContainer />
    </div>
  );
}

export default function OperationsShell({ name }: { name: string }) {
  return (
    <MotionConfig reducedMotion="user">
      <OperationsProvider>
        <PayrollProvider><MainWorkspace name={name} /></PayrollProvider>
      </OperationsProvider>
    </MotionConfig>
  );
}
