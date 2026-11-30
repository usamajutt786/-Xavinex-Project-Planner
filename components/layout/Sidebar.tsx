'use client';

import { useEffect, useState } from 'react';
import {
  CalendarRange,
  CheckCircle2,
  Gauge,
  KanbanSquare,
  Layers,
  LayoutDashboard,
  ListOrdered,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { STAGE_META } from '../../lib/theme-helpers';
import type { NavSection } from '../../lib/types';
import { WORKFLOW_STEPS } from './ProjectWorkflow';

interface NavItem {
  id: NavSection;
  label: string;
  icon: LucideIcon;
  count?: number;
  color?: string;
}

interface SidebarProps {
  mobileOpen: boolean;
  closeMobile: () => void;
}

export default function Sidebar({ mobileOpen, closeMobile }: SidebarProps) {
  const { state, activeNav, navigateWithFilter } = useOperations();
  const [collapsed, setCollapsed] = useState(false);
  const projects = state.projects.filter((project) => project.overallStatus !== 'archived');

  useEffect(() => {
    if (!mobileOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMobile();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [mobileOpen, closeMobile]);

  const overview: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'overall_queue', label: 'Project Queue', icon: ListOrdered },
  ];
  const workflow: NavItem[] = [
    ...WORKFLOW_STEPS.map(({ id, label, icon, stage }) => ({
      id, label, icon,
      count: id === 'all_projects' ? projects.length : projects.filter((project) => project.currentStage === stage).length,
      color: stage === 'locked' ? undefined : STAGE_META[stage].hex,
    })),
    { id: 'completed', label: 'Completed Projects', icon: CheckCircle2, color: STAGE_META.completed.hex },
  ];
  const planning: NavItem[] = [
    { id: 'team', label: 'Team Management', icon: Users },
    { id: 'payroll', label: 'Payroll', icon: Wallet },
    { id: 'drag_drop', label: 'Drag & Drop Planner', icon: KanbanSquare },
    { id: 'timeline', label: 'Timeline Calendar', icon: CalendarRange },
    { id: 'capacity', label: 'Capacity & Forecasting', icon: Gauge },
  ];

  const hideWhenCollapsed = collapsed ? 'md:hidden' : '';

  const renderItem = ({ id, label, icon: Icon, count, color }: NavItem) => {
    const current = activeNav === id;
    return (
      <button
        key={id}
        type="button"
        aria-label={label}
        aria-current={current ? 'page' : undefined}
        title={collapsed ? label : undefined}
        onClick={() => {
          navigateWithFilter(id);
          closeMobile();
        }}
        className={`group relative flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] transition-colors focus-visible:outline-brand-light-blue ${collapsed ? 'md:justify-center' : ''} ${current ? 'bg-brand-blue/20 font-semibold text-white' : 'text-white/80 hover:bg-white/10 hover:text-white'}`}
      >
        {current && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-brand-blue" />}
        <Icon aria-hidden="true" className="size-4 shrink-0 text-brand-light-blue" style={{ color }} />
        <span className={`min-w-0 flex-1 truncate ${hideWhenCollapsed}`}>{label}</span>
        {count !== undefined && (
          <span className={`min-w-5 rounded-md bg-white/10 px-1.5 py-0.5 text-center text-[11px] tabular-nums text-brand-soft-blue ${hideWhenCollapsed}`}>
            {count}
          </span>
        )}
      </button>
    );
  };

  const renderGroup = (label: string, items: NavItem[]) => (
    <div className="space-y-0.5">
      <p className={`px-2.5 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-brand-light-blue/85 ${hideWhenCollapsed}`}>{label}</p>
      {items.map(renderItem)}
    </div>
  );

  return (
    <>
      {mobileOpen && <div className="fixed inset-0 z-30 bg-black/50 md:hidden" onClick={closeMobile} aria-hidden="true" />}
      <aside
        id="workspace-sidebar"
        className={`fixed inset-y-0 left-0 z-40 w-64 shrink-0 flex-col overflow-clip border-r border-white/10 bg-linear-to-b from-[#102f42] via-[#102a3b] to-[#0b1d29] text-white shadow-sm md:static md:z-auto md:flex ${mobileOpen ? 'flex' : 'hidden'} ${collapsed ? 'md:w-[68px]' : 'md:w-[244px]'}`}
      >
        <div className={`flex h-16 shrink-0 items-center gap-2.5 border-b border-white/10 px-3.5 ${collapsed ? 'md:justify-center' : ''}`}>
          <span className="relative grid size-9 shrink-0 place-items-center rounded-[10px] bg-brand-blue text-brand-ink">
            <Layers aria-hidden="true" className="size-5" strokeWidth={2.4} />
            <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-brand-orange ring-2 ring-[#102f42]" />
          </span>
          <div className={`min-w-0 flex-1 ${hideWhenCollapsed}`}>
            <div className="truncate font-display text-base font-bold">{state.settings.companyName || 'Xavinex'}</div>
            <div className="truncate text-[11px] text-brand-soft-blue">Project Planner</div>
          </div>
          <button type="button" onClick={closeMobile} aria-label="Close navigation" className="rounded-lg p-2 text-white/80 hover:bg-white/10 md:hidden">
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>

        <nav aria-label="Main navigation" className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-y-contain px-3 py-4">
          {renderGroup('Overview', overview)}
          {renderGroup('Project workflow', workflow)}
          {renderGroup('Team & planning', planning)}
        </nav>

        <div className="shrink-0 space-y-1 border-t border-white/10 p-3">
          {renderItem({ id: 'settings', label: 'Settings', icon: Settings })}
          <button
            type="button"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={`hidden min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs text-white/75 hover:bg-white/10 hover:text-white focus-visible:outline-brand-light-blue md:flex ${collapsed ? 'justify-center' : ''}`}
          >
            {collapsed ? <PanelLeftOpen aria-hidden="true" className="size-4" /> : <PanelLeftClose aria-hidden="true" className="size-4" />}
            {!collapsed && <span>Collapse sidebar</span>}
          </button>
        </div>
      </aside>
    </>
  );
}
