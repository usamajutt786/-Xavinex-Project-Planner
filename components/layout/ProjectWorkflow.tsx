'use client';

import { useEffect, useRef } from 'react';
import { ChevronRight, Code2, FolderKanban, Palette, ShieldCheck, Wrench } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { STAGE_META } from '../../lib/theme-helpers';
import type { LifecycleStage, NavSection } from '../../lib/types';

export const WORKFLOW_STEPS = [
  { id: 'all_projects', label: 'Projects', icon: FolderKanban, stage: 'locked' },
  { id: 'designing', label: 'Designing', icon: Palette, stage: 'designing' },
  { id: 'development', label: 'Development', icon: Code2, stage: 'development' },
  { id: 'qa', label: 'QA & Testing', icon: ShieldCheck, stage: 'qa' },
  { id: 'maintenance', label: 'Maintenance', icon: Wrench, stage: 'maintenance' },
] as const;

export function getProjectStageNav(stage: LifecycleStage): NavSection {
  return stage === 'locked' ? 'all_projects' : stage;
}

export default function ProjectWorkflow({ showCounts = false }: { showCounts?: boolean }) {
  const { activeNav, navigateWithFilter, state } = useOperations();
  const navigation = useRef<HTMLElement>(null);
  const inWorkflow = WORKFLOW_STEPS.some((step) => step.id === activeNav);

  useEffect(() => {
    const container = navigation.current;
    const active = container?.querySelector('[aria-current="page"]');
    if (!container || !active) return;
    const track = container.getBoundingClientRect();
    const step = active.getBoundingClientRect();
    if (step.left < track.left || step.right > track.right) {
      container.scrollLeft += step.left - track.left - 6;
    }
  }, [activeNav]);

  return (
    <nav ref={navigation} aria-label="Project workflow" className={`flex gap-0.5 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900 ${inWorkflow ? 'overflow-x-auto' : 'flex-wrap'}`}>
      {WORKFLOW_STEPS.map(({ id, label, icon: Icon, stage }, index) => {
        const current = id === activeNav;
        const meta = STAGE_META[stage];
        const count = showCounts
          ? state.projects.filter((project) =>
              project.currentStage === stage && project.overallStatus !== 'archived'
            ).length
          : undefined;

        return (
          <div key={id} className="flex min-w-max flex-1 items-center">
            {index > 0 && <ChevronRight aria-hidden="true" className="mx-1 hidden size-3.5 shrink-0 text-slate-400 xl:block" />}
            <button
              type="button"
              aria-current={current ? 'page' : undefined}
              onClick={() => {
                if (!current) navigateWithFilter(id);
              }}
              className={`flex flex-1 items-center gap-2.5 rounded-lg px-2.5 text-left text-xs transition-colors sm:px-3 ${showCounts ? 'py-3' : 'py-2'} ${current ? 'bg-blue-50 text-brand-link dark:bg-blue-950 dark:text-brand-light-blue ring-1 ring-inset ring-brand-blue/40' : 'hover:bg-blue-50 dark:hover:bg-slate-800'}`}
            >
              <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${meta.surface} ${meta.text}`}>
                <Icon aria-hidden="true" className="size-4" />
              </span>
              <span className="whitespace-nowrap">
                <span className="block font-semibold">{label}</span>
                {showCounts && (
                  <span className="mt-0.5 block text-slate-500 dark:text-slate-400">
                    {count} {stage === 'locked' ? 'in intake' : 'in stage'}
                  </span>
                )}
              </span>
            </button>
          </div>
        );
      })}
    </nav>
  );
}
