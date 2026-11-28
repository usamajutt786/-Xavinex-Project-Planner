'use client';

import { canAssign } from '../../lib/employee-roles';

import { useMemo, useState } from 'react';
import { DndContext, DragOverlay, PointerSensor, useDndContext, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { AlertTriangle, ArrowDownToLine, ArrowRight, ArrowUpRight, CalendarClock, CheckCircle2, Columns3, GripVertical, Layers3, UsersRound, X } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { previewNewAssignment } from '../../lib/scheduling-engine';
import { compareQueueDeadlines } from '../../lib/queue-order';
import { ASSIGNMENT_STATUS_LABEL, CATEGORY_META, PRIORITY_META, STAGE_META, STAGE_ORDER, formatHoursAsDuration, formatShortDate } from '../../lib/theme-helpers';
import type { Employee, EmployeeCategory, LifecycleStage, OperationalStage, Project } from '../../lib/types';
import { departments, field, PlanningBanner, StaffAvatar, staffStatus, staffTones } from './PlanningUI';

function getStageDeadline(project: Project, maintenanceEnd?: string) {
  return (project.currentStage === 'maintenance' && maintenanceEnd) || project.targetDeliveryDate;
}

type BoardLane = { id: string; label: string };
type BoardCardData = {
  id: string;
  origin: string;
  project: Project;
  status?: string;
  owner?: string;
  queuePosition?: number;
  deadline?: string;
  start?: string;
  end?: string;
  workload?: string;
  overdue?: boolean;
  inProgress?: boolean;
};

function PlannerCard({ card, destinations, onOpen, onMove }: {
  card: BoardCardData;
  destinations: BoardLane[];
  onOpen: () => void;
  onMove: (id: string, target: string) => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({ id: card.id, data: { origin: card.origin, card } });
  const stage = STAGE_META[card.project.currentStage];
  const priority = PRIORITY_META[card.project.priority];
  return (
    <article ref={setNodeRef} className={'overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs transition-opacity dark:border-slate-800 dark:bg-slate-900 ' + (isDragging ? 'opacity-35' : '')}>
      <div className="space-y-2.5 px-3.5 pb-3 pt-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[11px]">
            {card.queuePosition !== undefined && <span className="rounded bg-slate-100 px-1.5 py-0.5 font-bold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">#{card.queuePosition}</span>}
            <span className={'rounded-md px-1.5 py-0.5 ' + priority.textClass + (card.project.priority === 'urgent' ? ' bg-red-50 dark:bg-red-950' : card.project.priority === 'high' ? ' bg-amber-50 dark:bg-amber-950' : ' bg-slate-100 dark:bg-slate-800')}>{priority.label}</span>
            {card.status && <span className={card.inProgress ? 'font-bold text-brand-link dark:text-brand-light-blue' : 'text-slate-500'}>{card.status}</span>}
          </div>
          <button ref={setActivatorNodeRef} type="button" {...listeners} {...attributes} tabIndex={-1} aria-label={'Drag ' + card.project.name} title={'Drag ' + card.project.name} className="-mr-1 -mt-1 grid size-7 shrink-0 touch-none place-items-center rounded-md text-slate-500 hover:bg-blue-50 hover:text-brand-link active:cursor-grabbing dark:hover:bg-blue-950 dark:hover:text-brand-light-blue cursor-grab">
            <GripVertical aria-hidden="true" className="size-4" />
          </button>
        </div>
        <div>
          <button type="button" onClick={onOpen} className="group flex items-baseline gap-1 text-left text-sm font-extrabold leading-snug hover:text-brand-link dark:hover:text-brand-light-blue">
            <span className="break-words [overflow-wrap:anywhere]">{card.project.name}</span><ArrowUpRight aria-hidden="true" className="size-3 shrink-0 text-slate-500" />
          </button>
          {card.project.clientName && <p className="mt-0.5 truncate text-xs text-slate-500" title={card.project.clientName}>{card.project.clientName}</p>}
        </div>
        {card.owner && <div className="flex items-center gap-1.5 text-xs"><UsersRound aria-hidden="true" className="size-3.5 shrink-0 text-slate-500" /><span className="truncate" title={card.owner}>{card.owner}</span></div>}
        <div className="rounded-lg bg-slate-50 px-2.5 py-2 text-xs dark:bg-slate-950">
          <div className={'flex items-center gap-1.5 font-bold ' + (card.overdue ? 'text-red-600 dark:text-red-400' : 'text-slate-700 dark:text-slate-200')}>
            <CalendarClock aria-hidden="true" className="size-3.5 shrink-0" />
            {card.deadline ? (card.overdue ? 'Overdue · ' : 'Due ') + formatShortDate(card.deadline) : 'No deadline'}
          </div>
          {(card.start || card.end || card.workload) && (
            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] text-slate-500 tabular-nums">
              {card.end && <span>{card.start ? formatShortDate(card.start) + ' – ' : 'Forecast '}{formatShortDate(card.end)}</span>}
              {card.workload && <span>{card.workload}</span>}
            </div>
          )}
        </div>
      </div>
      <div className={'flex items-center justify-between gap-1 border-t px-3 py-1.5 ' + stage.surface + ' ' + stage.border}>
        <span className={'text-[11px] font-bold ' + stage.text}>{stage.shortLabel}</span>
        <select aria-label={'Move ' + card.project.name} className={field + ' min-h-7 w-24 px-1.5 text-[11px]'} value="" disabled={destinations.every(({ id }) => id === card.origin)} onChange={(event) => onMove(card.id, event.target.value)}>
          <option value="" disabled>Move to…</option>
          {destinations.filter(({ id }) => id !== card.origin).map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
        </select>
      </div>
    </article>
  );
}

function PlannerColumn({ id, label, count, hint, dot, employee, children }: BoardLane & {
  count: number;
  hint?: string;
  dot: string;
  employee?: Employee;
  children: React.ReactNode;
}) {
  const { active } = useDndContext();
  const origin = active?.data.current?.origin;
  const validTarget = Boolean(active && origin !== id && (origin?.startsWith('stage_col:') ? id.startsWith('stage_col:') : id.startsWith('q_')));
  const { isOver, setNodeRef } = useDroppable({ id, disabled: Boolean(active && !validTarget) });
  return (
    <section ref={setNodeRef} id={'planner-' + id} aria-label={label} className={'flex w-[min(82vw,18.5rem)] shrink-0 snap-start flex-col rounded-2xl border bg-slate-100/75 transition-colors dark:bg-slate-950/80 ' + (isOver ? 'border-brand-dark-blue bg-blue-50 ring-2 ring-brand-blue/40 ring-inset dark:bg-blue-950' : validTarget ? 'border-dashed border-brand-dark-blue/60' : 'border-slate-200 dark:border-slate-800')}>
      <div className="flex items-center gap-2.5 rounded-t-2xl border-b border-slate-200 bg-white px-3.5 py-3 dark:border-slate-800 dark:bg-slate-900">
        {employee ? <StaffAvatar employee={employee} /> : <span aria-hidden="true" className={'size-2.5 shrink-0 rounded-full ' + dot} />}
        <div className="min-w-0 flex-1">
          <h3 title={label} className="truncate text-sm font-extrabold">{label}</h3>
          {hint && <p title={hint} className="mt-0.5 truncate text-[11px] text-slate-500">{hint}</p>}
        </div>
        <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-extrabold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">{count}</span>
      </div>
      <div className="min-h-40 flex-1 space-y-2.5 p-2.5">
        {children}
        {(count === 0 || validTarget) && (
          <div className={'flex min-h-20 items-center justify-center gap-2 rounded-xl border border-dashed px-2 text-center text-xs font-semibold ' + (validTarget ? 'border-brand-dark-blue/60 bg-blue-50 text-brand-link dark:bg-blue-950 dark:text-brand-light-blue' : 'border-slate-300 text-slate-500 dark:border-slate-700')}>
            <ArrowDownToLine aria-hidden="true" className="size-4" />{validTarget ? 'Drop project here' : 'No projects'}
          </div>
        )}
      </div>
    </section>
  );
}


export default function DragDropPlannerView() {
  const {
    state,
    schedule,
    todayIso,
    openProjectDrawer,
    openAssignModal,
    openMaintenanceModal,
    transitionProjectStage,
    assignEmployee,
    moveAssignmentBetweenEmployees,
    waitForSave,
    saving,
  } = useOperations();

  const [boardTab, setBoardTab] = useState<'stages' | 'queues'>('stages');
  const [queueCategory, setQueueCategory] =
    useState<EmployeeCategory>('developers');
  const [activeCard, setActiveCard] = useState<BoardCardData | null>(null);

  const [pendingStageConfirm, setPendingStageConfirm] = useState<{
    projectId: string;
    projectName: string;
    targetStage: LifecycleStage;
  } | null>(null);

  const [pendingQueueConfirm, setPendingQueueConfirm] = useState<{
    kind: 'assign_unassigned' | 'move_assignment' | 'unassign';
    projectId: string;
    projectName: string;
    assignmentId?: string;
    sourceEmployeeName?: string;
    targetEmployeeId?: string;
    targetEmployeeName?: string;
    durationHours: number;
    currentBusyUntil?: string;
    revisedBusyUntil?: string;
    expectedCompletion?: string;
    queuePosition?: number;
  } | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const stageOpForCategory: OperationalStage =
    queueCategory === 'designers'
      ? 'designing'
      : queueCategory === 'developers'
      ? 'development'
      : 'qa';

  const nonArchivedProjects = useMemo(
    () => state.projects.filter((p) => p.overallStatus !== 'archived').sort((a, b) =>
      compareQueueDeadlines(
        getStageDeadline(a, schedule.projectForecasts[a.id]?.activeMaintenance?.endDate),
        getStageDeadline(b, schedule.projectForecasts[b.id]?.activeMaintenance?.endDate)
      )
    ),
    [state.projects, schedule.projectForecasts]
  );

  const categoryEmployees = useMemo(
    () =>
      state.employees.filter((e) => canAssign(e, queueCategory)),
    [state.employees, queueCategory]
  );

  const unassignedForQueueBoard = useMemo(
    () =>
      nonArchivedProjects.filter(
        (p) =>
          p.currentStage === stageOpForCategory &&
          schedule.projectForecasts[p.id]?.isUnassigned
      ),
    [nonArchivedProjects, stageOpForCategory, schedule]
  );

  const moveCard = async (activeStr: string, overStr: string) => {
    if (saving) return;
    // Tab 1: Project Stage Board
    if (activeStr.startsWith('stage_proj:') && overStr.startsWith('stage_col:')) {
      const projectId = activeStr.replace('stage_proj:', '');
      const targetStage = overStr.replace('stage_col:', '') as LifecycleStage;
      const project = state.projects.find((p) => p.id === projectId);
      if (!project || project.currentStage === targetStage) return;

      if (targetStage === 'maintenance') {
        openMaintenanceModal(projectId);
        return;
      }
      if (
        targetStage === 'designing' ||
        targetStage === 'development' ||
        targetStage === 'qa'
      ) {
        transitionProjectStage(projectId, targetStage);
        if (await waitForSave()) openAssignModal({ projectId, stage: targetStage });
        return;
      }
      setPendingStageConfirm({
        projectId,
        projectName: project.name,
        targetStage,
      });
      return;
    }

    // Tab 2: Resource Queue Board
    if (activeStr.startsWith('q_unassigned:') && overStr.startsWith('q_emp:')) {
      const projectId = activeStr.replace('q_unassigned:', '');
      const targetEmployeeId = overStr.replace('q_emp:', '');
      const project = state.projects.find((p) => p.id === projectId);
      const emp = state.employees.find((e) => e.id === targetEmployeeId);
      if (!project || !emp) return;

      const hrs =
        stageOpForCategory === 'designing'
          ? project.designEstimateHours || 24
          : stageOpForCategory === 'development'
          ? project.devEstimateHours || 40
          : project.qaEstimateHours || 16;

      const preview = previewNewAssignment(
        state,
        schedule,
        { employeeId: targetEmployeeId, durationHours: hrs, projectId, stage: stageOpForCategory },
        todayIso
      );

      setPendingQueueConfirm({
        kind: 'assign_unassigned',
        projectId,
        projectName: project.name,
        targetEmployeeId,
        targetEmployeeName: emp.name,
        durationHours: hrs,
        currentBusyUntil: preview?.currentBusyUntilDate,
        revisedBusyUntil: preview?.revisedBusyUntilDate,
        expectedCompletion: preview?.expectedCompletionDate,
        queuePosition: preview?.queuePosition,
      });
      return;
    }

    if (activeStr.startsWith('q_asg:')) {
      const assignmentId = activeStr.replace('q_asg:', '');
      const asg = state.assignments.find((a) => a.id === assignmentId);
      if (!asg) return;
      const project = state.projects.find((p) => p.id === asg.projectId);
      const sourceEmp = state.employees.find((e) => e.id === asg.employeeId);
      if (!project) return;

      if (overStr === 'q_unassigned') {
        setPendingQueueConfirm({
          kind: 'unassign',
          projectId: project.id,
          projectName: project.name,
          assignmentId,
          sourceEmployeeName: sourceEmp?.name,
          durationHours: asg.remainingHours,
        });
        return;
      }

      if (overStr.startsWith('q_emp:')) {
        const targetEmployeeId = overStr.replace('q_emp:', '');
        if (targetEmployeeId === asg.employeeId) return;
        const targetEmp = state.employees.find((e) => e.id === targetEmployeeId);
        if (!targetEmp) return;

        const preview = previewNewAssignment(
          state,
          schedule,
          { employeeId: targetEmployeeId, durationHours: asg.remainingHours, assignmentId },
          todayIso
        );

        setPendingQueueConfirm({
          kind: 'move_assignment',
          projectId: project.id,
          projectName: project.name,
          assignmentId,
          sourceEmployeeName: sourceEmp?.name,
          targetEmployeeId,
          targetEmployeeName: targetEmp.name,
          durationHours: asg.remainingHours,
          currentBusyUntil: preview?.currentBusyUntilDate,
          revisedBusyUntil: preview?.revisedBusyUntilDate,
          expectedCompletion: preview?.expectedCompletionDate,
          queuePosition: preview?.queuePosition,
        });
      }
    }
  };

  const stageLanes = STAGE_ORDER.map((stage) => ({
    id: 'stage_col:' + stage,
    label: stage === 'locked' ? 'Locked / Unassigned' : STAGE_META[stage].label,
    stage,
    projects: nonArchivedProjects.filter((project) => project.currentStage === stage),
  }));
  const queueLanes: BoardLane[] = [
    { id: 'q_unassigned', label: 'Unassigned projects' },
    ...categoryEmployees.map((employee) => ({ id: 'q_emp:' + employee.id, label: employee.name })),
  ];

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <PlanningBanner icon={Columns3} title="Plan project handoffs" description="Move projects between stages or rebalance team queues." />
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-950" aria-label="Planning board">
            {([{ id: 'stages', label: 'Project Stage Board', icon: Layers3 }, { id: 'queues', label: 'Resource Queue Board', icon: UsersRound }] as const).map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" aria-pressed={boardTab === id} onClick={() => setBoardTab(id)} className={'flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold ' + (boardTab === id ? 'action-primary' : 'text-slate-600 dark:text-slate-300')}>
                <Icon aria-hidden="true" className="size-4" />{label}
              </button>
            ))}
          </div>
          {boardTab === 'queues' && (
            <select aria-label="Queue department" className={field} value={queueCategory} onChange={(event) => setQueueCategory(event.target.value as EmployeeCategory)}>
              {departments.map((category) => <option key={category} value={category}>{CATEGORY_META[category].label}</option>)}
            </select>
          )}
        </div>
        <p className="mt-3 text-xs text-slate-500">{boardTab === 'stages'
          ? 'Projects are ordered by deadline. Maintenance uses the coverage end date.'
          : 'Work in progress stays first. Waiting work is ordered by deadline, with undated projects last.'}</p>
        {boardTab === 'stages' ? (
          <nav aria-label="Jump to stage" className="mt-3 flex flex-wrap gap-1.5">
            {stageLanes.map(({ id, stage, label, projects }) => (
              <button key={id} type="button" onClick={() => document.getElementById('planner-' + id)?.scrollIntoView({ block: 'nearest', inline: 'start' })} className={'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold hover:brightness-95 dark:hover:brightness-125 ' + STAGE_META[stage].surface + ' ' + STAGE_META[stage].border + ' ' + STAGE_META[stage].text}>
                {label}<span className="tabular-nums">{projects.length}</span>
              </button>
            ))}
          </nav>
        ) : (
          <nav aria-label="Jump to employee queue" className="mt-3 flex flex-wrap gap-1.5">
            {queueLanes.map(({ id, label }) => (
              <button key={id} type="button" onClick={() => document.getElementById('planner-' + id)?.scrollIntoView({ block: 'nearest', inline: 'start' })} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold hover:border-brand-dark-blue dark:border-slate-700 dark:bg-slate-950 dark:hover:border-brand-dark-blue">{label}</button>
            ))}
          </nav>
        )}
      </div>
      <DndContext
        sensors={sensors}
        onDragStart={({ active }) => setActiveCard(active.data.current?.card ?? null)}
        onDragEnd={({ active, over }) => {
          setActiveCard(null);
          if (over) void moveCard(String(active.id), String(over.id));
        }}
        onDragCancel={() => setActiveCard(null)}
      >
        <div key={boardTab === 'stages' ? boardTab : queueCategory} tabIndex={0} role="region" aria-label="Scrollable planning board" className="flex snap-x snap-proximity gap-3 overflow-x-auto p-1 pb-3">
          {boardTab === 'stages' ? stageLanes.map(({ id, label, stage, projects }) => (
            <PlannerColumn key={id} id={id} label={label} count={projects.length} dot={STAGE_META[stage].dot}>
              {projects.map((project) => {
                const forecast = schedule.projectForecasts[project.id];
                const deadline = getStageDeadline(project, forecast?.activeMaintenance?.endDate);
                return <PlannerCard key={project.id} destinations={stageLanes} onMove={moveCard} onOpen={() => openProjectDrawer(project.id)} card={{
                  id: 'stage_proj:' + project.id,
                  origin: id,
                  project,
                  owner: forecast?.assignedEmployees.map((employee) => employee.name).join(', ') || (stage === 'completed' ? undefined : 'Unassigned'),
                  status: project.overallStatus === 'paused' ? 'Paused' : undefined,
                  deadline,
                  end: forecast?.currentStageEndDate,
                  workload: forecast?.currentStageRemainingHours ? formatHoursAsDuration(forecast.currentStageRemainingHours, state.settings.defaultDailyWorkingHours) : undefined,
                  overdue: Boolean(deadline && deadline < todayIso && stage !== 'completed'),
                }} />;
              })}
            </PlannerColumn>
          )) : (
            <>
              <PlannerColumn {...queueLanes[0]} hint={STAGE_META[stageOpForCategory].label} count={unassignedForQueueBoard.length} dot="bg-brand-orange">
                {unassignedForQueueBoard.map((project) => <PlannerCard key={project.id} destinations={queueLanes} onMove={moveCard} onOpen={() => openProjectDrawer(project.id)} card={{
                  id: 'q_unassigned:' + project.id,
                  origin: queueLanes[0].id,
                  project,
                  deadline: project.targetDeliveryDate,
                  overdue: Boolean(project.targetDeliveryDate && project.targetDeliveryDate < todayIso),
                  workload: 'Est. ' + (stageOpForCategory === 'designing' ? project.designEstimateHours : stageOpForCategory === 'development' ? project.devEstimateHours : project.qaEstimateHours) + 'h',
                }} />)}
              </PlannerColumn>
              {categoryEmployees.map((employee) => {
                const summary = schedule.employeeSummaries[employee.id];
                const assignments = summary?.allAssignments ?? [];
                const status = staffStatus(employee, summary, todayIso);
                const id = 'q_emp:' + employee.id;
                return (
                  <PlannerColumn key={id} id={id} label={employee.name} employee={employee} count={assignments.length} dot="">
                    <div className={'rounded-lg px-2.5 py-1.5 text-xs font-bold ' + staffTones[status.status]}>
                      {status.label}{summary?.busyUntilDate ? ' · until ' + formatShortDate(summary.busyUntilDate) : ''}
                    </div>
                    {assignments.map((assignment) => <PlannerCard key={assignment.id} destinations={queueLanes} onMove={moveCard} onOpen={() => openProjectDrawer(assignment.projectId)} card={{
                      id: 'q_asg:' + assignment.id,
                      origin: id,
                      project: assignment.project,
                      queuePosition: assignment.queuePosition,
                      status: ASSIGNMENT_STATUS_LABEL[assignment.status],
                      inProgress: assignment.status === 'in_progress',
                      deadline: assignment.project.targetDeliveryDate,
                      overdue: Boolean(assignment.project.targetDeliveryDate && assignment.project.targetDeliveryDate < todayIso),
                      start: assignment.computedStartDate,
                      end: assignment.computedEndDate,
                      workload: assignment.remainingHours + 'h',
                    }} />)}
                  </PlannerColumn>
                );
              })}
            </>
          )}
        </div>
        <DragOverlay dropAnimation={null}>
          {activeCard && (
            <div className="flex max-w-64 items-center gap-2 rounded-xl border border-brand-blue bg-brand-ink px-4 py-3 text-sm font-bold text-white shadow-xl">
              <GripVertical aria-hidden="true" className="size-4 shrink-0 text-brand-light-blue" /><span className="truncate">{activeCard.project.name}</span>
            </div>
          )}
        </DragOverlay>
      </DndContext>


      {/* Stage Drop Confirmation */}
      {pendingStageConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl w-full max-w-md p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                Confirm Stage Transition
              </div>
              <button
                onClick={() => setPendingStageConfirm(null)}
                className="text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-slate-600 dark:text-slate-300">
              Move <strong>{pendingStageConfirm.projectName}</strong> to{' '}
              <strong>
                {STAGE_META[pendingStageConfirm.targetStage].label}
              </strong>
              ?
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setPendingStageConfirm(null)}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                disabled={saving}
                onClick={async () => {
                  transitionProjectStage(
                    pendingStageConfirm.projectId,
                    pendingStageConfirm.targetStage
                  );
                  if (await waitForSave()) setPendingStageConfirm(null);
                }}
                className="h-8 px-3.5 rounded-lg action-primary font-medium"
              >
                Confirm Move
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Queue Move / Assignment Before-and-After Confirmation */}
      {pendingQueueConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl w-full max-w-md p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                <span>Confirm Schedule Change</span>
              </div>
              <button
                onClick={() => setPendingQueueConfirm(null)}
                className="text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-slate-600 dark:text-slate-300">
              {pendingQueueConfirm.kind === 'unassign' ? (
                <p>
                  Remove <strong>{pendingQueueConfirm.projectName}</strong> from{' '}
                  <strong>{pendingQueueConfirm.sourceEmployeeName}</strong> and return it to Unassigned?
                </p>
              ) : (
                <>
                  <p>
                    {pendingQueueConfirm.kind === 'assign_unassigned'
                      ? 'Assign'
                      : 'Move'}{' '}
                    <strong>{pendingQueueConfirm.projectName}</strong> (
                    {pendingQueueConfirm.durationHours}h) to{' '}
                    <strong>{pendingQueueConfirm.targetEmployeeName}</strong>&apos;s queue?
                  </p>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-2 font-mono tabular-nums">
                    <div>
                      <span className="text-[10px] font-sans text-slate-400 block">
                        Current Busy Until
                      </span>
                      <span>
                        {pendingQueueConfirm.currentBusyUntil
                          ? formatShortDate(pendingQueueConfirm.currentBusyUntil)
                          : 'Free now'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-sans text-slate-400 block">
                        Revised Busy Until
                      </span>
                      <span className="font-semibold text-blue-600 dark:text-blue-400 inline-flex items-center gap-1">
                        <ArrowRight className="w-3 h-3" />
                        {pendingQueueConfirm.revisedBusyUntil
                          ? formatShortDate(pendingQueueConfirm.revisedBusyUntil)
                          : 'Free now'}
                      </span>
                    </div>
                    {pendingQueueConfirm.queuePosition !== undefined && (
                      <div className="col-span-2">
                        Queue #{pendingQueueConfirm.queuePosition} · Expected completion {formatShortDate(pendingQueueConfirm.expectedCompletion)}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                onClick={() => setPendingQueueConfirm(null)}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                disabled={saving}
                onClick={async () => {
                  if (
                    pendingQueueConfirm.kind === 'assign_unassigned' &&
                    pendingQueueConfirm.targetEmployeeId
                  ) {
                    assignEmployee({
                      projectId: pendingQueueConfirm.projectId,
                      employeeId: pendingQueueConfirm.targetEmployeeId,
                      stage: stageOpForCategory,
                      estimatedHours: pendingQueueConfirm.durationHours,
                    });
                  } else if (
                    pendingQueueConfirm.kind === 'move_assignment' &&
                    pendingQueueConfirm.assignmentId &&
                    pendingQueueConfirm.targetEmployeeId
                  ) {
                    moveAssignmentBetweenEmployees(
                      pendingQueueConfirm.assignmentId,
                      pendingQueueConfirm.targetEmployeeId
                    );
                  } else if (
                    pendingQueueConfirm.kind === 'unassign' &&
                    pendingQueueConfirm.assignmentId
                  ) {
                    moveAssignmentBetweenEmployees(
                      pendingQueueConfirm.assignmentId,
                      null
                    );
                  }
                  if (await waitForSave()) setPendingQueueConfirm(null);
                }}
                className="h-8 px-3.5 rounded-lg action-primary font-medium flex items-center gap-1"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Apply Change</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
