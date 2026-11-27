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
import { PayrollProvider } from '../context/PayrollContext';
import SettingsView from './views/SettingsView';

const PayrollView = dynamic(() => import('./views/PayrollView'), {
  loading: () => <p role="status" className="p-5 text-sm text-slate-500">Loading payroll...</p>,
});

function MainWorkspace() {
  const { activeNav, isHydrated } = useOperations();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const closeMobileNav = useCallback(() => setMobileNavOpen(false), []);

  useEffect(() => {
    mainRef.current?.scrollTo(0, 0);
  }, [activeNav]);

  return (
    <div className="h-dvh flex overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar mobileOpen={mobileNavOpen} closeMobile={closeMobileNav} />

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <TopHeader mobileNavOpen={mobileNavOpen} openMobileNav={() => setMobileNavOpen(true)} />

        <main ref={mainRef} className="flex-1 overflow-y-auto p-3.5 sm:p-5 xl:p-7">
          {!isHydrated ? (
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

export default function OperationsShell() {
  return (
    <MotionConfig reducedMotion="user">
      <OperationsProvider>
        <PayrollProvider><MainWorkspace /></PayrollProvider>
      </OperationsProvider>
    </MotionConfig>
  );
}
