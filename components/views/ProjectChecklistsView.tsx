'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, ChevronRight, ClipboardCheck, Code2, Info, Palette, Plus } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import {
  checklistItems, checklistLabelIsSafe, checklistLabelMaxLength, checklistProgress, checklistSections, technicalChecklistGroups,
  type ChecklistCategory, type ChecklistEdit, type ChecklistItem,
} from '../../lib/project-checklists';
import type { Project } from '../../lib/types';
import { FIELD, PANEL, StageBadge } from './OperationsOverview';

const categoryStyle = {
  business: { icon: ClipboardCheck, tint: 'bg-blue-50 text-brand-link dark:bg-blue-950 dark:text-brand-light-blue', fill: 'bg-brand-blue' },
  design: { icon: Palette, tint: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300', fill: 'bg-brand-orange' },
  technical: { icon: Code2, tint: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300', fill: 'bg-emerald-500' },
} as const;

const technicalIds = new Set<string>(technicalChecklistGroups.flatMap(({ items }) => items.map(([id]) => id)));
type OnEdit = (edit: ChecklistEdit) => Promise<boolean>;

function ProgressBar({ percent, label, fill = 'bg-brand-blue', inverse = false }: {
  percent: number; label: string; fill?: string; inverse?: boolean;
}) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
      className={`h-1.5 overflow-hidden rounded-full ${inverse ? 'bg-white/20' : 'bg-slate-100 dark:bg-slate-800'}`}>
      <div className={`h-full rounded-full motion-safe:transition-[width] ${fill}`} style={{ width: `${percent}%` }} />
    </div>
  );
}

function CustomItemForm({ category, onEdit }: { category: ChecklistCategory; onEdit: OnEdit }) {
  const details = useRef<HTMLDetailsElement>(null);
  const [label, setLabel] = useState('');
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);

  async function addItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (adding) return;
    const title = label.trim();
    if (!title) return setError('Enter an item name.');
    if (!checklistLabelIsSafe(title)) return setError('Remove credential values from the item name.');

    setError('');
    setAdding(true);
    const saved = await onEdit({ add: { id: crypto.randomUUID(), category, label: title, status: 'pending' } });
    setAdding(false);
    if (saved) {
      setLabel('');
      if (details.current) {
        details.current.open = false;
        details.current.querySelector('summary')?.focus();
      }
    }
  }

  return (
    <details ref={details} className="border-t border-slate-200 px-3 py-1.5 dark:border-slate-800">
      <summary className="inline-flex min-h-8 w-fit cursor-pointer list-none items-center gap-1.5 rounded-lg px-2 text-xs font-bold text-brand-link hover:bg-blue-50 dark:text-brand-light-blue dark:hover:bg-blue-950 [&::-webkit-details-marker]:hidden">
        <Plus aria-hidden="true" className="size-3.5" /> Add custom item
      </summary>
      <form onSubmit={addItem} autoComplete="off" className="space-y-1.5 px-1 pb-2">
        <label htmlFor={`checklist-item-${category}`} className="block text-xs font-semibold">Item name</label>
        <div className="flex gap-2">
          <input id={`checklist-item-${category}`} type="text" value={label} maxLength={checklistLabelMaxLength} required
            onChange={(event) => { setLabel(event.target.value); setError(''); }} className={`${FIELD} flex-1`} />
          <button type="submit" className="action-primary rounded-lg px-3 text-xs font-bold disabled:opacity-50" disabled={adding}>
            {adding ? 'Adding…' : 'Add'}
          </button>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-300">Track receipt only. Keep credential values out.</p>
        {error && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{error}</p>}
      </form>
    </details>
  );
}

function ItemList({ items, onEdit }: { items: ChecklistItem[]; onEdit: OnEdit }) {
  return (
    <ul className="space-y-0.5">
      {items.map((item) => <ChecklistRow key={item.id} item={item} onEdit={onEdit} />)}
    </ul>
  );
}

function ChecklistRow({ item, onEdit }: { item: ChecklistItem; onEdit: OnEdit }) {
  const [showHelp, setShowHelp] = useState(false);
  const skipped = item.status === 'not_applicable';
  const complete = item.status === 'complete';
  const helpId = `checklist-help-${item.id}`;

  return (
    <li className={`rounded-lg ${skipped ? 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300' : complete ? 'bg-blue-50/80 dark:bg-blue-950/70' : 'hover:bg-slate-50 dark:hover:bg-slate-950'}`}>
      <div className="flex min-w-0 items-center gap-0.5 px-1.5">
        <label className={`flex min-h-9 min-w-0 flex-1 items-center gap-2 py-1.5 text-xs font-medium leading-snug ${skipped ? 'line-through' : 'cursor-pointer'}`}>
          <input type="checkbox" checked={complete} disabled={skipped} aria-describedby={showHelp ? helpId : undefined}
            onChange={(event) => void onEdit({ itemId: item.id, status: event.target.checked ? 'complete' : 'pending' })}
            className="size-3.5 shrink-0 cursor-pointer accent-brand-dark-blue disabled:cursor-default" />
          <span className="wrap-anywhere">{item.label}</span>
        </label>
        {item.help && (
          <button type="button" aria-label={`About ${item.label}`} aria-expanded={showHelp} aria-controls={helpId}
            onClick={() => setShowHelp(!showHelp)} className="grid size-7 shrink-0 place-items-center rounded-md text-brand-link hover:bg-white dark:text-brand-light-blue dark:hover:bg-slate-800">
            <Info aria-hidden="true" className="size-3.5" />
          </button>
        )}
        <button type="button" aria-label={`Not applicable: ${item.label}`} title="Not applicable" aria-pressed={skipped}
          onClick={() => void onEdit({ itemId: item.id, status: skipped ? 'pending' : 'not_applicable' })}
          className={`min-h-7 shrink-0 rounded-md px-1.5 text-[10px] font-bold ${skipped ? 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-white' : 'text-slate-500 hover:bg-slate-100 hover:text-brand-link dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-brand-light-blue'}`}>
          N/A
        </button>
      </div>
      {item.help && <p id={helpId} hidden={!showHelp} className="px-2 pb-2 pl-7 text-xs leading-snug text-slate-600 dark:text-slate-300">{item.help}</p>}
    </li>
  );
}

function CategoryPanel({ category, label, items, selected, onEdit }: {
  category: ChecklistCategory; label: string; items: ChecklistItem[]; selected: boolean; onEdit: OnEdit;
}) {
  const progress = checklistProgress(items);
  const { icon: Icon, tint, fill } = categoryStyle[category];
  const isTechnical = category === 'technical';
  const customItems = isTechnical ? items.filter((item) => !technicalIds.has(item.id)) : [];

  return (
    <section id={`checklist-${category}`} aria-labelledby={`checklist-heading-${category}`}
      className={`${PANEL} min-w-0 flex-col overflow-hidden shadow-sm ${selected ? 'flex' : 'hidden md:flex'} ${isTechnical ? 'md:col-span-2 xl:col-span-1' : ''}`}>
      <div className={`${tint} space-y-2 px-3 py-3.5`}>
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/75 dark:bg-slate-900/70"><Icon aria-hidden="true" className="size-4" /></span>
          <h3 id={`checklist-heading-${category}`} className="flex-1 font-display text-sm font-extrabold leading-tight">{label}</h3>
          <span className="shrink-0 font-display text-base font-extrabold tabular-nums">{progress.percent}%</span>
        </div>
        <ProgressBar percent={progress.percent} label={`${label} completion`} fill={fill} />
      </div>
      <div className="flex-1 p-2">
        {isTechnical ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              {technicalChecklistGroups.map((group) => (
                <div key={group.id} className="min-w-0 rounded-lg border border-slate-100 px-1 pb-1 dark:border-slate-800">
                  <h4 className="px-1.5 py-2 text-xs font-bold text-slate-600 dark:text-slate-300">{group.label}</h4>
                  <ItemList items={items.filter((item) => group.items.some(([id]) => id === item.id))} onEdit={onEdit} />
                </div>
              ))}
            </div>
            {customItems.length > 0 && <div className="mt-2"><ItemList items={customItems} onEdit={onEdit} /></div>}
          </>
        ) : <ItemList items={items} onEdit={onEdit} />}
      </div>
      <CustomItemForm category={category} onEdit={onEdit} />
    </section>
  );
}

function ChecklistDetail({ project, onBack, onEdit }: { project: Project; onBack: () => void; onEdit: OnEdit }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [selected, setSelected] = useState<ChecklistCategory>('business');
  useEffect(() => { heading.current?.focus(); }, []);
  const progress = checklistProgress(checklistItems(project.checklist));
  const sections = checklistSections.map((section) => ({ ...section, items: checklistItems(project.checklist, section.id) }));

  return (
    <div className="space-y-3">
      <section aria-labelledby="project-checklist-heading" className="grid gap-3 rounded-2xl bg-brand-ink p-3.5 text-white sm:grid-cols-[minmax(0,1fr)_minmax(11rem,15rem)] sm:items-center sm:gap-5 sm:p-4">
        <div className="flex min-w-0 items-center gap-3">
          <button type="button" aria-label="All project checklists" title="All project checklists" onClick={onBack}
            className="grid size-9 shrink-0 place-items-center rounded-lg border border-white/20 text-white hover:bg-white/15">
            <ArrowLeft aria-hidden="true" className="size-4" />
          </button>
          <div className="min-w-0 space-y-1.5">
            <h2 ref={heading} id="project-checklist-heading" tabIndex={-1} className="font-display text-xl font-extrabold tracking-tight wrap-anywhere focus:outline-none sm:text-2xl">{project.name}</h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-blue-200"><span className="wrap-anywhere">{project.clientName}</span><StageBadge stage={project.currentStage} /></div>
          </div>
        </div>
        <div className="rounded-xl bg-white/10 px-3 py-2.5">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-2" aria-live="polite">
            <span className="text-xs font-semibold text-blue-200">{progress.applicable ? `Overall · ${progress.complete}/${progress.applicable}` : 'No applicable items'}</span>
            <strong className="font-display text-xl tabular-nums">{progress.percent}%</strong>
          </div>
          <ProgressBar percent={progress.percent} label="Overall completion" fill="bg-brand-light-blue" inverse />
        </div>
      </section>

      <div role="group" aria-label="Checklist category" className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 md:hidden dark:bg-slate-800">
        {sections.map(({ id, label, items }) => (
          <button type="button" key={id} aria-pressed={id === selected} aria-controls={`checklist-${id}`} onClick={() => setSelected(id)}
            className={`rounded-lg px-1 py-1.5 text-xs font-bold ${id === selected ? 'bg-white text-brand-link shadow-sm dark:bg-slate-900 dark:text-brand-light-blue' : 'text-slate-600 dark:text-slate-300'}`}>
            <span className="block">{id === 'business' ? 'Business' : label}</span>
            <span className="block tabular-nums">{checklistProgress(items).percent}%</span>
          </button>
        ))}
      </div>

      <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.65fr)]">
        {sections.map(({ id, label, items }) => <CategoryPanel key={id} category={id} label={label} items={items} selected={selected === id} onEdit={onEdit} />)}
      </div>
    </div>
  );
}

function ProjectList({ projects, onOpen, heading, empty }: {
  projects: Project[]; onOpen: (id: string) => void; heading: ReactNode; empty: string;
}) {
  return (
    <section aria-labelledby="checklists-heading" className={`${PANEL} overflow-hidden shadow-sm`}>
      <div className="flex items-center gap-2.5 border-b border-slate-200 bg-blue-50 px-4 py-3 dark:border-slate-800 dark:bg-blue-950/60">
        <ClipboardCheck aria-hidden="true" className="size-5 text-brand-link dark:text-brand-light-blue" />
        {heading}
      </div>
      {projects.length ? (
        <ul className="divide-y divide-slate-200 dark:divide-slate-800">
          {projects.map((project) => {
            const progress = checklistProgress(checklistItems(project.checklist));
            return (
              <li key={project.id}>
                <button type="button" onClick={() => onOpen(project.id)}
                  className="group grid w-full grid-cols-[minmax(0,1fr)_minmax(4rem,7rem)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-3 text-left hover:bg-slate-50 sm:grid-cols-[minmax(9rem,1fr)_minmax(7rem,10rem)_minmax(7rem,11rem)_auto] dark:hover:bg-slate-950">
                  <span className="min-w-0">
                    <strong className="block text-sm font-extrabold wrap-anywhere">{project.name}</strong>
                    <span className="block text-xs text-slate-600 wrap-anywhere dark:text-slate-300">{project.clientName}</span>
                  </span>
                  <span className="col-start-1 row-start-2 sm:col-start-2 sm:row-start-1"><StageBadge stage={project.currentStage} /></span>
                  <span className="col-start-2 row-span-2 row-start-1 text-right sm:col-start-3 sm:row-span-1">
                    <strong className="text-sm font-extrabold text-brand-link tabular-nums dark:text-brand-light-blue">{progress.percent}%</strong>
                    <span aria-hidden="true" className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <span className="block h-full rounded-full bg-brand-blue" style={{ width: `${progress.percent}%` }} />
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" className="col-start-3 row-span-2 row-start-1 size-4 shrink-0 text-brand-link dark:text-brand-light-blue sm:col-start-4 sm:row-span-1" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : <p className="p-4 text-sm text-slate-600 dark:text-slate-300">{empty}</p>}
    </section>
  );
}

export default function ProjectChecklistsView() {
  const { state, globalSearch, updateProjectChecklist } = useOperations();
  const [projectId, setProjectId] = useState<string | null>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const shouldFocusList = useRef(false);
  const project = state.projects.find((item) => item.id === projectId);
  const search = globalSearch.trim().toLowerCase();

  useEffect(() => {
    if (!project && shouldFocusList.current) {
      listHeading.current?.focus();
      shouldFocusList.current = false;
    }
  }, [project]);

  return (
    <div className="mx-auto max-w-[1240px]">
      {project ? <ChecklistDetail key={project.id} project={project}
        onBack={() => { shouldFocusList.current = true; setProjectId(null); }}
        onEdit={(edit) => updateProjectChecklist(project.id, edit)} /> : (
        <ProjectList projects={state.projects.filter(({ name, clientName }) => `${name} ${clientName}`.toLowerCase().includes(search))}
          onOpen={setProjectId} empty={search && state.projects.length ? 'No projects match your search.' : 'No projects yet.'}
          heading={<h2 ref={listHeading} id="checklists-heading" tabIndex={-1} className="font-display text-base font-extrabold focus:outline-none">Choose a project</h2>} />
      )}
    </div>
  );
}
