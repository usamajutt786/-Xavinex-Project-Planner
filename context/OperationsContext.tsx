'use client';

import { canAssign, stageDepartment } from '../lib/employee-roles';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { addDays, format, parseISO } from 'date-fns';
import {
  applyAutomaticMaintenanceExpirations,
  calculateMaintenanceEndDate,
  computeFullSchedule,
  type ComputedScheduleData,
} from '../lib/scheduling-engine';
import { parseImportedState } from '../lib/repository';
import { emptyPayroll, type Compensation, type PayrollData } from '../lib/payroll';
import type { WorkspaceInput } from '../lib/workspace-client';
import { useWorkspace } from './useWorkspace';
import { getInitials, PRIORITY_META, STAGE_META } from '../lib/theme-helpers';
import { canReorderQueueItems, isQueuedWorkVisible, moveAssignmentToEmployee } from '../lib/queue-order';
import type {
  Assignment,
  AssignmentStatus,
  CompanySettings,
  Employee,
  EmployeeCategory,
  EmploymentType,
  LifecycleStage,
  MaintenanceDurationType,
  MaintenanceRecord,
  NavSection,
  OperationalStage,
  OperationsState,
  OverallQueueFilterPreset,
  PriorityLevel,
  Project,
  ToastMessage,
} from '../lib/types';

export interface AssignModalContext {
  projectId: string;
  stage: OperationalStage;
  existingAssignmentId?: string;
}

interface OperationsContextValue {
  state: OperationsState;
  schedule: ComputedScheduleData;
  todayIso: string;
  isHydrated: boolean;
  saving: boolean;
  loadError: string;
  reload: () => Promise<void>;
  payroll: PayrollData;
  submitWorkspace: (input: WorkspaceInput) => Promise<boolean>;
  waitForSave: () => Promise<boolean>;
  activeNav: NavSection;
  setActiveNav: (nav: NavSection) => void;
  globalSearch: string;
  setGlobalSearch: (q: string) => void;
  overallFilterPreset: OverallQueueFilterPreset | null;
  setOverallFilterPreset: (preset: OverallQueueFilterPreset | null) => void;
  navigateWithFilter: (nav: NavSection, preset?: OverallQueueFilterPreset) => void;

  // Modals & Drawers
  isCreateModalOpen: boolean;
  createModalInitialStage: LifecycleStage;
  openCreateModal: (initialStage?: LifecycleStage) => void;
  closeCreateModal: () => void;
  selectedProjectId: string | null;
  openProjectDrawer: (projectId: string) => void;
  closeProjectDrawer: () => void;
  selectedEmployeeId: string | null;
  openEmployeeDrawer: (employeeId: string) => void;
  closeEmployeeDrawer: () => void;
  assignModal: AssignModalContext | null;
  openAssignModal: (ctx: AssignModalContext) => void;
  closeAssignModal: () => void;
  maintenanceModalProjectId: string | null;
  openMaintenanceModal: (projectId: string) => void;
  closeMaintenanceModal: () => void;

  // Toasts
  toasts: ToastMessage[];
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;

  // Project mutations
  createProject: (input: {
    name: string;
    clientName: string;
    description?: string;
    lockedDate: string;
    expectedStartDate?: string;
    targetDeliveryDate?: string;
    priority: PriorityLevel;
    currentStage: LifecycleStage;
    designEstimateHours: number;
    devEstimateHours: number;
    qaEstimateHours: number;
    defaultMaintenanceMonths: number;
    assignedDesignerId?: string;
    assignedDeveloperIds?: string[];
    assignedQaId?: string;
    projectManagerName?: string;
    externalLink?: string;
    notes?: string;
  }) => string;
  updateProject: (projectId: string, patch: Partial<Project>) => void;
  changeProjectPriority: (projectId: string, priority: PriorityLevel) => void;
  pauseProject: (projectId: string) => void;
  resumeProject: (projectId: string) => void;
  archiveProject: (projectId: string) => void;
  reopenProject: (projectId: string, targetStage: LifecycleStage) => void;
  transitionProjectStage: (
    projectId: string,
    targetStage: LifecycleStage,
    options?: { skipCurrent?: boolean; notes?: string }
  ) => void;

  // Assignment & Queue mutations
  assignEmployee: (input: {
    projectId: string;
    employeeId: string;
    stage: OperationalStage;
    estimatedHours: number;
    executionMode?: 'sequential' | 'parallel';
    dailyAllocatedHours?: number;
  }) => void;
  assignMultipleDevelopers: (input: {
    projectId: string;
    allocations: { employeeId: string; estimatedHours: number }[];
  }) => void;
  reassignAssignment: (assignmentId: string, newEmployeeId: string) => void;
  removeAssignment: (assignmentId: string) => void;
  moveQueueItem: (
    employeeId: string,
    assignmentId: string,
    target: 'up' | 'down' | number
  ) => void;
  sortEmployeeQueueByPriority: (employeeId: string) => void;
  updateAssignment: (
    assignmentId: string,
    patch: Partial<
      Pick<
        Assignment,
        | 'estimatedHours'
        | 'remainingHours'
        | 'executionMode'
        | 'dailyAllocatedHours'
        | 'status'
        | 'expectedCompletionDate'
        | 'actualStartDate'
        | 'notes'
      >
    >
  ) => void;
  markAssignmentCompleted: (
    assignmentId: string,
    nextStage?: LifecycleStage
  ) => void;
  moveAssignmentBetweenEmployees: (
    assignmentId: string,
    targetEmployeeId: string | null
  ) => void;

  // Employee mutations
  addEmployee: (input: {
    name: string;
    id?: string;
    initials?: string;
    category: EmployeeCategory;
    role?: string;
    additionalRoles?: EmployeeCategory[];
    employmentType: EmploymentType;
    workingHoursPerDay: number;
    workingDays: number[];
    availabilityDate?: string;
    active: boolean;
    notes?: string;
  }, compensation?: Compensation) => string;
  updateEmployee: (employeeId: string, patch: Partial<Employee>, compensation?: Compensation) => void;
  removeEmployee: (employeeId: string) => void;
  toggleLeaveDate: (employeeId: string, dateIso: string) => void;

  // Maintenance mutations
  startMaintenance: (input: {
    projectId: string;
    developerIds: string[];
    startDate: string;
    durationType: MaintenanceDurationType;
    durationValue: number;
    customEndDate?: string;
    weeklyReservedHours?: number;
    totalEstimatedHours?: number;
    specificWorkHours?: number;
    notes?: string;
  }) => void;
  updateMaintenance: (
    recordId: string,
    patch: Partial<MaintenanceRecord>
  ) => void;
  extendMaintenance: (
    recordId: string,
    durationType: MaintenanceDurationType,
    durationValue: number,
    customEndDate?: string
  ) => void;
  completeMaintenanceEarly: (recordId: string) => void;
  dismissNotification: (notificationId: string) => void;

  // Settings & Data
  updateSettings: (patch: Partial<CompanySettings>) => void;
  toggleTheme: () => void;
  importJsonState: (rawJson: string) => Promise<boolean>;
  deleteProject: (projectId: string) => Promise<boolean>;
}

const initialPayroll = emptyPayroll();
const OperationsContext = createContext<OperationsContextValue | null>(null);

export function OperationsProvider({ children }: { children: React.ReactNode }) {
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [globalSearch, setGlobalSearch] = useState('');
  const [overallFilterPreset, setOverallFilterPreset] =
    useState<OverallQueueFilterPreset | null>(null);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createModalInitialStage, setCreateModalInitialStage] =
    useState<LifecycleStage>('locked');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    null
  );
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(
    null
  );
  const [assignModal, setAssignModal] = useState<AssignModalContext | null>(
    null
  );
  const [maintenanceModalProjectId, setMaintenanceModalProjectId] = useState<
    string | null
  >(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, toast.handoffProjectId ? 10000 : 4200);
  }, []);

  const reportError = useCallback((title: string) => showToast({ type: 'error', title }), [showToast]);
  const { workspace, state, saving, loadError, reload, submit, setOperations } = useWorkspace(reportError);
  const isHydrated = Boolean(workspace);
  const todayIso = workspace?.today ?? '2000-01-01';
  const latestSave = useRef<Promise<boolean>>(Promise.resolve(false));
  const toastSave = useRef<Promise<boolean> | null>(null);

  const setState = useCallback((update: React.SetStateAction<OperationsState>, compensation?: { employeeId: string; value: Compensation }) => {
    const saving = setOperations(update, compensation);
    latestSave.current = saving;
    toastSave.current = saving;
    queueMicrotask(() => { if (toastSave.current === saving) toastSave.current = null; });
    return saving;
  }, [setOperations]);
  const waitForSave = useCallback(() => latestSave.current, []);
  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const pending = toastSave.current;
    if (pending && toast.type !== 'error') void pending.then((saved) => { if (saved) showToast(toast); });
    else showToast(toast);
  }, [showToast]);

  useEffect(() => {
    if (!isHydrated) return;
    const root = document.documentElement;
    const theme = state.settings.theme;
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    root.classList.toggle('dark', theme === 'dark' || (theme === 'system' && prefersDark));
  }, [state.settings.theme, isHydrated]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const schedule = useMemo(
    () => computeFullSchedule(state, todayIso),
    [state, todayIso]
  );

  const navigateWithFilter = useCallback(
    (nav: NavSection, preset?: OverallQueueFilterPreset) => {
      setOverallFilterPreset(preset || null);
      setActiveNav(nav);
    },
    []
  );

  const openCreateModal = useCallback((initialStage: LifecycleStage = 'locked') => {
    setCreateModalInitialStage(initialStage);
    setIsCreateModalOpen(true);
  }, []);

  const closeCreateModal = useCallback(() => setIsCreateModalOpen(false), []);
  const openProjectDrawer = useCallback(
    (projectId: string) => setSelectedProjectId(projectId),
    []
  );
  const closeProjectDrawer = useCallback(() => setSelectedProjectId(null), []);
  const openEmployeeDrawer = useCallback(
    (employeeId: string) => setSelectedEmployeeId(employeeId),
    []
  );
  const closeEmployeeDrawer = useCallback(
    () => setSelectedEmployeeId(null),
    []
  );
  const openAssignModal = useCallback(
    (ctx: AssignModalContext) => setAssignModal(ctx),
    []
  );
  const closeAssignModal = useCallback(() => setAssignModal(null), []);
  const openMaintenanceModal = useCallback(
    (projectId: string) => setMaintenanceModalProjectId(projectId),
    []
  );
  const closeMaintenanceModal = useCallback(
    () => setMaintenanceModalProjectId(null),
    []
  );

  const createProject = useCallback(
    (input: {
      name: string;
      clientName: string;
      description?: string;
      lockedDate: string;
      expectedStartDate?: string;
      targetDeliveryDate?: string;
      priority: PriorityLevel;
      currentStage: LifecycleStage;
      designEstimateHours: number;
      devEstimateHours: number;
      qaEstimateHours: number;
      defaultMaintenanceMonths: number;
      assignedDesignerId?: string;
      assignedDeveloperIds?: string[];
      assignedQaId?: string;
      projectManagerName?: string;
      externalLink?: string;
      notes?: string;
    }) => {
      const id = crypto.randomUUID();
      const stages: LifecycleStage[] = [
        'locked',
        'designing',
        'development',
        'qa',
        'maintenance',
        'completed',
      ];
      const currIdx = stages.indexOf(input.currentStage);
      const history = {} as Project['history'];
      for (let i = 0; i < stages.length; i++) {
        const st = stages[i];
        history[st] = {
          stage: st,
          status:
            i < currIdx
              ? 'completed'
              : i === currIdx
              ? input.currentStage === 'completed'
                ? 'completed'
                : 'in_progress'
              : 'pending',
          assignedEmployeeIds: [],
          estimatedHours:
            st === 'designing'
              ? input.designEstimateHours
              : st === 'development'
              ? input.devEstimateHours
              : st === 'qa'
              ? input.qaEstimateHours
              : 0,
        };
      }
      history.locked.actualStartDate = input.lockedDate;
      if (currIdx > 0) history.locked.actualCompletionDate = input.lockedDate;

      if (input.assignedDesignerId) {
        history.designing.assignedEmployeeIds = [input.assignedDesignerId];
      }
      if (input.assignedDeveloperIds && input.assignedDeveloperIds.length > 0) {
        history.development.assignedEmployeeIds = [...input.assignedDeveloperIds];
      }
      if (input.assignedQaId) {
        history.qa.assignedEmployeeIds = [input.assignedQaId];
      }

      const newProject: Project = {
        id,
        name: input.name.trim(),
        clientName: input.clientName.trim(),
        description: input.description?.trim(),
        lockedDate: input.lockedDate,
        expectedStartDate: input.expectedStartDate || undefined,
        targetDeliveryDate: input.targetDeliveryDate || undefined,
        priority: input.priority,
        currentStage: input.currentStage,
        overallStatus:
          input.currentStage === 'completed' ? 'completed' : 'active',
        designEstimateHours: input.designEstimateHours,
        devEstimateHours: input.devEstimateHours,
        qaEstimateHours: input.qaEstimateHours,
        defaultMaintenanceMonths: input.defaultMaintenanceMonths,
        projectManagerName: input.projectManagerName?.trim(),
        externalLink: input.externalLink?.trim(),
        notes: input.notes?.trim(),
        history,
        createdAt: todayIso,
        updatedAt: todayIso,
      };

      setState((prev) => {
        const nextAssignments = [...prev.assignments];

        const addStageAssignment = (
          employeeId: string,
          stage: OperationalStage,
          hours: number
        ) => {
          nextAssignments.push({
            id: crypto.randomUUID(),
            projectId: id,
            employeeId,
            stage,
            status: 'queued',
            queuePosition: Number.MAX_SAFE_INTEGER,
            estimatedHours: Math.max(1, hours),
            remainingHours: Math.max(1, hours),
            executionMode: 'sequential',
            assignedDate: todayIso,
          });
        };

        if (
          input.currentStage === 'designing' &&
          input.assignedDesignerId
        ) {
          addStageAssignment(
            input.assignedDesignerId,
            'designing',
            input.designEstimateHours || 24
          );
        }
        if (
          input.currentStage === 'development' &&
          input.assignedDeveloperIds &&
          input.assignedDeveloperIds.length > 0
        ) {
          const splitHours = Math.max(
            4,
            Math.round(
              (input.devEstimateHours || 40) / input.assignedDeveloperIds.length
            )
          );
          input.assignedDeveloperIds.forEach((devId) =>
            addStageAssignment(devId, 'development', splitHours)
          );
        }
        if (input.currentStage === 'qa' && input.assignedQaId) {
          addStageAssignment(
            input.assignedQaId,
            'qa',
            input.qaEstimateHours || 16
          );
        }

        return {
          ...prev,
          projects: [newProject, ...prev.projects],
          assignments: nextAssignments,
        };
      });

      pushToast({
        type: 'success',
        title: `${newProject.name} added`,
        description: `Created in ${newProject.currentStage.replace('_', ' ')} stage.`,
      });
      return id;
    },
    [todayIso, pushToast, setState]
  );

  const updateProject = useCallback(
    (projectId: string, patch: Partial<Project>) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId ? { ...p, ...patch, updatedAt: todayIso } : p
        ),
      }));
    },
    [todayIso, setState]
  );

  const changeProjectPriority = useCallback(
    (projectId: string, priority: PriorityLevel) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId ? { ...p, priority, updatedAt: todayIso } : p
        ),
      }));
      pushToast({
        type: 'info',
        title: 'Priority updated',
        description: `Priority set to ${PRIORITY_META[priority].label}. Queue positions unchanged.`,
      });
    },
    [todayIso, pushToast, setState]
  );

  const pauseProject = useCallback(
    (projectId: string) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? { ...p, overallStatus: 'paused', updatedAt: todayIso }
            : p
        ),
        assignments: prev.assignments.map((a) =>
          a.projectId === projectId && a.status !== 'completed'
            ? { ...a, status: 'paused' }
            : a
        ),
      }));
      pushToast({ type: 'info', title: 'Project paused' });
    },
    [todayIso, pushToast, setState]
  );

  const resumeProject = useCallback(
    (projectId: string) => {
      setState((prev) => {
        const nextAssignments = prev.assignments.map((a) =>
          a.projectId === projectId && a.status === 'paused'
            ? { ...a, status: 'queued' as AssignmentStatus }
            : a
        );
        return {
          ...prev,
          projects: prev.projects.map((p) =>
            p.id === projectId
              ? {
                  ...p,
                  overallStatus:
                    p.currentStage === 'completed' ? 'completed' : 'active',
                  updatedAt: todayIso,
                }
              : p
          ),
          assignments: nextAssignments,
        };
      });
      pushToast({ type: 'success', title: 'Project resumed' });
    },
    [todayIso, pushToast, setState]
  );

  const archiveProject = useCallback(
    (projectId: string) => {
      setState((prev) => {
        const nextAssignments = prev.assignments.map((a) =>
          a.projectId === projectId && a.status !== 'completed'
            ? { ...a, status: 'completed' as AssignmentStatus, actualCompletionDate: todayIso }
            : a
        );
        return {
          ...prev,
          projects: prev.projects.map((p) =>
            p.id === projectId
              ? { ...p, overallStatus: 'archived', updatedAt: todayIso }
              : p
          ),
          assignments: nextAssignments,
        };
      });
      pushToast({ type: 'info', title: 'Project archived' });
    },
    [todayIso, pushToast, setState]
  );

  const reopenProject = useCallback(
    (projectId: string, targetStage: LifecycleStage) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) => {
          if (p.id !== projectId) return p;
          return {
            ...p,
            currentStage: targetStage,
            overallStatus: 'active',
            finalCompletionDate: undefined,
            updatedAt: todayIso,
            history: {
              ...p.history,
              [targetStage]: {
                ...p.history[targetStage],
                status: 'in_progress',
                actualCompletionDate: undefined,
              },
            },
          };
        }),
        maintenanceRecords: prev.maintenanceRecords.map((m) =>
          m.projectId === projectId && targetStage === 'maintenance'
            ? { ...m, status: 'active', completedAt: undefined }
            : m
        ),
      }));
      pushToast({
        type: 'success',
        title: 'Project reopened',
        description: `Moved back to ${targetStage.toUpperCase()}.`,
      });
    },
    [todayIso, pushToast, setState]
  );

  const transitionProjectStage = useCallback(
    (
      projectId: string,
      targetStage: LifecycleStage,
      options?: { skipCurrent?: boolean; notes?: string }
    ) => {
      const stageOrder: LifecycleStage[] = [
        'locked',
        'designing',
        'development',
        'qa',
        'maintenance',
        'completed',
      ];
      setState((prev) => {
        const project = prev.projects.find((p) => p.id === projectId);
        if (!project) return prev;
        const currIdx = stageOrder.indexOf(project.currentStage);
        const targetIdx = stageOrder.indexOf(targetStage);
        const isBackward = targetIdx < currIdx;

        // Complete or clean up current stage assignments
        const nextAssignments = prev.assignments.map((a) => {
          if (a.projectId === projectId && a.status !== 'completed') {
            return {
              ...a,
              status: 'completed' as AssignmentStatus,
              actualCompletionDate: todayIso,
              remainingHours: 0,
            };
          }
          return a;
        });


        const nextHistory = { ...project.history };
        if (options?.skipCurrent) {
          nextHistory[project.currentStage] = {
            ...nextHistory[project.currentStage],
            status: 'skipped',
          };
        } else if (isBackward) {
          nextHistory[project.currentStage] = {
            ...nextHistory[project.currentStage],
            status: 'returned',
            notes: options?.notes || nextHistory[project.currentStage]?.notes,
          };
        } else {
          nextHistory[project.currentStage] = {
            ...nextHistory[project.currentStage],
            status: 'completed',
            actualCompletionDate: todayIso,
          };
        }

        // Mark any intermediate skipped stages if jumping forward
        if (targetIdx > currIdx + 1) {
          for (let i = currIdx + 1; i < targetIdx; i++) {
            const sk = stageOrder[i];
            if (nextHistory[sk].status === 'pending') {
              nextHistory[sk] = { ...nextHistory[sk], status: 'skipped' };
            }
          }
        }

        nextHistory[targetStage] = {
          ...nextHistory[targetStage],
          status: targetStage === 'completed' ? 'completed' : 'in_progress',
          actualStartDate:
            nextHistory[targetStage]?.actualStartDate || todayIso,
          actualCompletionDate:
            targetStage === 'completed' ? todayIso : undefined,
        };

        return {
          ...prev,
          projects: prev.projects.map((p) =>
            p.id === projectId
              ? {
                  ...p,
                  currentStage: targetStage,
                  overallStatus:
                    targetStage === 'completed' ? 'completed' : 'active',
                  finalCompletionDate:
                    targetStage === 'completed' ? todayIso : undefined,
                  history: nextHistory,
                  updatedAt: todayIso,
                }
              : p
          ),
          assignments: nextAssignments,
        };
      });

      pushToast({
        type: 'success',
        title: `Moved to ${STAGE_META[targetStage].label}`,
        handoffProjectId: projectId,
      });
    },
    [todayIso, pushToast, setState]
  );

  const addAssignment = useCallback((prev: OperationsState, input: Parameters<OperationsContextValue['assignEmployee']>[0]): OperationsState => {
  const emp = prev.employees.find((e) => e.id === input.employeeId);
  if (!emp || !canAssign(emp, stageDepartment[input.stage])
      || !prev.projects.some((project) => project.id === input.projectId)) return prev;

  // Avoid duplicate active assignment of same employee on same project/stage
  const alreadyAssigned = prev.assignments.some(
    (a) =>
      a.projectId === input.projectId &&
      a.employeeId === input.employeeId &&
      a.stage === input.stage &&
      a.status !== 'completed'
  );
  if (alreadyAssigned) return prev;

  const isParallel = input.executionMode === 'parallel';

  const newAssignment: Assignment = {
    id: crypto.randomUUID(),
    projectId: input.projectId,
    employeeId: input.employeeId,
    stage: input.stage,
    status: isParallel ? 'in_progress' : 'queued',
    queuePosition: Number.MAX_SAFE_INTEGER,
    estimatedHours: Math.max(1, input.estimatedHours),
    remainingHours: Math.max(1, input.estimatedHours),
    executionMode: isParallel ? 'parallel' : 'sequential',
    dailyAllocatedHours: isParallel
      ? input.dailyAllocatedHours || emp.workingHoursPerDay
      : undefined,
    assignedDate: todayIso,
    actualStartDate: isParallel ? todayIso : undefined,
  };

  const nextProjects = prev.projects.map((p) => {
    if (p.id !== input.projectId) return p;
    const prevIds = p.history[input.stage]?.assignedEmployeeIds || [];
    const nextIds = Array.from(new Set([...prevIds, input.employeeId]));
    return {
      ...p,
      currentStage: input.stage,
      updatedAt: todayIso,
      history: {
        ...p.history,
        [input.stage]: {
          ...p.history[input.stage],
          status: 'in_progress' as const,
          assignedEmployeeIds: nextIds,
          actualStartDate:
            p.history[input.stage]?.actualStartDate || todayIso,
        },
      },
    };
  });

  return {
    ...prev,
    projects: nextProjects,
    assignments: [...prev.assignments, newAssignment],
  };
  }, [todayIso]);

  const assignEmployee = useCallback((input: Parameters<OperationsContextValue['assignEmployee']>[0]) => {
    const saved = setState((previous) => addAssignment(previous, input));
    const name = state.employees.find((employee) => employee.id === input.employeeId)?.name ?? 'Employee';
    void saved.then((ok) => {
      if (ok) showToast({ type: 'success', title: `Assigned to ${name}`, description: 'Queue and availability dates recalculated.' });
    });
  }, [addAssignment, setState, showToast, state.employees]);

  const assignMultipleDevelopers = useCallback(({ projectId, allocations }: Parameters<OperationsContextValue['assignMultipleDevelopers']>[0]) => {
    const saved = setState((previous) => {
      let next = previous;
      for (const allocation of allocations) {
        const added = addAssignment(next, { projectId, ...allocation, stage: 'development' });
        if (added === next) {
          showToast({ type: 'error', title: 'Check that each developer is available and has no existing assignment for this stage.' });
          return previous;
        }
        next = added;
      }
      return next;
    });
    void saved.then((ok) => {
      if (ok) showToast({ type: 'success', title: 'Development team assigned' });
    });
  }, [addAssignment, setState, showToast]);

  const reassignAssignment = useCallback(
    (assignmentId: string, newEmployeeId: string) => {
      setState((prev) => {
        const target = prev.assignments.find((a) => a.id === assignmentId);
        const employee = prev.employees.find((item) => item.id === newEmployeeId);
        if (!target || !employee || !canAssign(employee, stageDepartment[target.stage]) || target.status === 'completed' || target.employeeId === newEmployeeId) return prev;

        const nextAssignments = prev.assignments.map((a) =>
          a.id === assignmentId
            ? moveAssignmentToEmployee(a, newEmployeeId, todayIso)
            : a
        );

        const nextProjects = prev.projects.map((p) => {
          if (p.id !== target.projectId) return p;
          const activeStageIds = nextAssignments
            .filter(
              (a) =>
                a.projectId === p.id &&
                a.stage === target.stage &&
                a.status !== 'completed'
            )
            .map((a) => a.employeeId);
          return {
            ...p,
            updatedAt: todayIso,
            history: {
              ...p.history,
              [target.stage]: {
                ...p.history[target.stage],
                assignedEmployeeIds: Array.from(new Set(activeStageIds)),
              },
            },
          };
        });

        return {
          ...prev,
          projects: nextProjects,
          assignments: nextAssignments,
        };
      });
      pushToast({ type: 'success', title: 'Project reassigned' });
    },
    [todayIso, pushToast, setState]
  );

  const removeAssignment = useCallback(
    (assignmentId: string) => {
      setState((prev) => {
        const target = prev.assignments.find((a) => a.id === assignmentId);
        if (!target) return prev;
        const nextAssignments = prev.assignments.filter(
          (a) => a.id !== assignmentId
        );
        const nextProjects = prev.projects.map((p) => {
          if (p.id !== target.projectId) return p;
          const remainingIds = nextAssignments
            .filter(
              (a) =>
                a.projectId === p.id &&
                a.stage === target.stage &&
                a.status !== 'completed'
            )
            .map((a) => a.employeeId);
          return {
            ...p,
            updatedAt: todayIso,
            history: {
              ...p.history,
              [target.stage]: {
                ...p.history[target.stage],
                assignedEmployeeIds: remainingIds,
              },
            },
          };
        });
        return {
          ...prev,
          projects: nextProjects,
          assignments: nextAssignments,
        };
      });
      pushToast({
        type: 'info',
        title: 'Assignment removed',
        description: 'Project returned to unassigned stage queue if no other assignees remain.',
      });
    },
    [todayIso, pushToast, setState]
  );

  const moveQueueItem = useCallback(
    (
      employeeId: string,
      assignmentId: string,
      target: 'up' | 'down' | number
    ) => {
      setState((prev) => {
        const projects = new Map(prev.projects.map((project) => [project.id, project]));
        const empItems = prev.assignments
          .filter((a) => a.employeeId === employeeId && isQueuedWorkVisible(a, projects.get(a.projectId)))
          .sort((a, b) => a.queuePosition - b.queuePosition);
        const currentIdx = empItems.findIndex((a) => a.id === assignmentId);
        if (currentIdx === -1) return prev;

        let newIdx = currentIdx;
        if (target === 'up') newIdx = Math.max(0, currentIdx - 1);
        else if (target === 'down')
          newIdx = Math.min(empItems.length - 1, currentIdx + 1);
        else newIdx = Math.max(0, Math.min(empItems.length - 1, target - 1));

        const current = empItems[currentIdx];
        const destination = empItems[newIdx];
        const currentProject = projects.get(current.projectId)!;
        const destinationProject = projects.get(destination.projectId)!;
        if (
          newIdx === currentIdx ||
          !canReorderQueueItems(current, currentProject, destination, destinationProject)
        ) return prev;

        const reordered = [...empItems];
        const [moved] = reordered.splice(currentIdx, 1);
        reordered.splice(newIdx, 0, moved);

        const posMap = new Map<string, number>();
        reordered.forEach((a, i) => posMap.set(a.id, i + 1));

        const nextAssignments = prev.assignments.map((a) => {
          const p = posMap.get(a.id);
          if (p === undefined) return a;
          return { ...a, queuePosition: p };
        });
        return { ...prev, assignments: nextAssignments };
      });
      pushToast({
        type: 'success',
        title: 'Queue order updated',
        description: 'Manual ordering applies to projects with the same deadline.',
      });
    },
    [pushToast, setState]
  );

  const sortEmployeeQueueByPriority = useCallback(
    (employeeId: string) => {
      setState((prev) => {
        const projMap = new Map(prev.projects.map((p) => [p.id, p]));
        const empItems = prev.assignments
          .filter((a) => a.employeeId === employeeId && a.status !== 'completed')
          .sort((a, b) => a.queuePosition - b.queuePosition);

        const activeFirst = empItems.filter((a) => a.status === 'in_progress');
        const queuedRest = empItems
          .filter((a) => a.status !== 'in_progress')
          .sort((a, b) => {
            const pa = projMap.get(a.projectId)?.priority || 'medium';
            const pb = projMap.get(b.projectId)?.priority || 'medium';
            return PRIORITY_META[pb].weight - PRIORITY_META[pa].weight;
          });

        const merged = [...activeFirst, ...queuedRest];
        const posMap = new Map<string, number>();
        merged.forEach((a, i) => posMap.set(a.id, i + 1));

        const nextAssignments = prev.assignments.map((a) => {
          const p = posMap.get(a.id);
          return p !== undefined ? { ...a, queuePosition: p } : a;
        });

        return { ...prev, assignments: nextAssignments };
      });
      pushToast({
        type: 'info',
        title: 'Priority used to break deadline ties',
      });
    },
    [pushToast, setState]
  );

  const updateAssignment = useCallback(
    (
      assignmentId: string,
      patch: Partial<
        Pick<
          Assignment,
          | 'estimatedHours'
          | 'remainingHours'
          | 'executionMode'
          | 'dailyAllocatedHours'
          | 'status'
          | 'expectedCompletionDate'
          | 'actualStartDate'
          | 'notes'
        >
      >
    ) => {
      setState((prev) => {
        const nextAssignments = prev.assignments.map((a) =>
          a.id === assignmentId ? { ...a, ...patch } : a
        );
        return { ...prev, assignments: nextAssignments };
      });
    },
    [setState]
  );

  const markAssignmentCompleted = useCallback(
    (assignmentId: string, nextStage?: LifecycleStage) => {
      setState((prev) => {
        const target = prev.assignments.find((a) => a.id === assignmentId);
        if (!target) return prev;

        const nextAssignments = prev.assignments.map((a) =>
          a.id === assignmentId
            ? {
                ...a,
                status: 'completed' as AssignmentStatus,
                remainingHours: 0,
                actualCompletionDate: todayIso,
              }
            : a
        );

        // Check if any other active assignments remain for this project in this stage
        const remainingForStage = nextAssignments.filter(
          (a) =>
            a.projectId === target.projectId &&
            a.stage === target.stage &&
            a.status !== 'completed'
        );

        const nextProjects = prev.projects.map((p) => {
          if (p.id !== target.projectId) return p;
          if (remainingForStage.length > 0 && !nextStage) {
            return { ...p, updatedAt: todayIso };
          }

          const updatedHistory = {
            ...p.history,
            [target.stage]: {
              ...p.history[target.stage],
              status: 'completed' as const,
              actualCompletionDate: todayIso,
            },
          };

          const resolvedStage = nextStage || p.currentStage;
          if (nextStage) {
            updatedHistory[nextStage] = {
              ...updatedHistory[nextStage],
              status: nextStage === 'completed' ? 'completed' : 'in_progress',
              actualStartDate:
                updatedHistory[nextStage]?.actualStartDate || todayIso,
            };
          }

          return {
            ...p,
            currentStage: resolvedStage,
            overallStatus:
              resolvedStage === 'completed' ? 'completed' : p.overallStatus,
            finalCompletionDate:
              resolvedStage === 'completed' ? todayIso : p.finalCompletionDate,
            history: updatedHistory,
            updatedAt: todayIso,
          };
        });

        return {
          ...prev,
          projects: nextProjects,
          assignments: nextAssignments,
        };
      });

      pushToast({
        type: 'success',
        title: nextStage
          ? `Stage completed & moved to ${nextStage === 'qa' ? 'QA & Testing' : nextStage}`
          : 'Assignment marked completed',
      });
    },
    [todayIso, pushToast, setState]
  );

  const moveAssignmentBetweenEmployees = useCallback(
    (assignmentId: string, targetEmployeeId: string | null) => {
      if (targetEmployeeId) reassignAssignment(assignmentId, targetEmployeeId);
      else removeAssignment(assignmentId);
    },
    [reassignAssignment, removeAssignment]
  );

  const addEmployee = useCallback(
    (input: {
      name: string;
      id?: string;
      initials?: string;
      category: EmployeeCategory;
      role?: string;
      additionalRoles?: EmployeeCategory[];
      employmentType: EmploymentType;
      workingHoursPerDay: number;
      workingDays: number[];
      availabilityDate?: string;
      active: boolean;
      notes?: string;
    }, compensation?: Compensation) => {
      const id = input.id ?? crypto.randomUUID();
      const newEmp: Employee = {
        id,
        name: input.name.trim(),
        initials: input.initials?.trim() || getInitials(input.name),
        category: input.category,
        role: input.role,
        additionalRoles: input.additionalRoles,
        employmentType: input.employmentType,
        workingHoursPerDay: Math.max(1, input.workingHoursPerDay || 8),
        workingDays:
          input.workingDays.length > 0
            ? input.workingDays
            : state.settings.workingDays,
        availabilityDate: input.availabilityDate || undefined,
        active: input.active,
        leaveDates: [],
        notes: input.notes?.trim(),
      };
      setState((prev) => ({
        ...prev,
        employees: [...prev.employees, newEmp],
      }), compensation && { employeeId: id, value: compensation });
      pushToast({
        type: 'success',
        title: `${newEmp.name} added`,
      });
      return id;
    },
    [state.settings.workingDays, pushToast, setState]
  );

  const updateEmployee = useCallback(
    (employeeId: string, patch: Partial<Employee>, compensation?: Compensation) => {
      setState((prev) => ({
        ...prev,
        employees: prev.employees.map((e) =>
          e.id === employeeId
            ? {
                ...e,
                ...patch,
                initials: patch.initials?.trim() || (patch.name ? getInitials(patch.name) : e.initials),
              }
            : e
        ),
      }), compensation && { employeeId, value: compensation });
      pushToast({ type: 'success', title: 'Team member updated' });
    },
    [pushToast, setState]
  );

  const removeEmployee = useCallback(
    (employeeId: string) => {
      setState((prev) => ({
        ...prev,
        employees: prev.employees.filter((e) => e.id !== employeeId),
        assignments: prev.assignments.filter((a) => a.employeeId !== employeeId),
        maintenanceRecords: prev.maintenanceRecords.map((m) => ({
          ...m,
          developerIds: m.developerIds.filter((id) => id !== employeeId),
        })),
      }));
      pushToast({ type: 'info', title: 'Team member removed' });
    },
    [pushToast, setState]
  );

  const toggleLeaveDate = useCallback(
    (employeeId: string, dateIso: string) => {
      setState((prev) => ({
        ...prev,
        employees: prev.employees.map((e) => {
          if (e.id !== employeeId) return e;
          const exists = e.leaveDates.includes(dateIso);
          return {
            ...e,
            leaveDates: exists
              ? e.leaveDates.filter((d) => d !== dateIso)
              : [...e.leaveDates, dateIso].sort(),
          };
        }),
      }));
    },
    [setState]
  );

  const startMaintenance = useCallback(
    (input: {
      projectId: string;
      developerIds: string[];
      startDate: string;
      durationType: MaintenanceDurationType;
      durationValue: number;
      customEndDate?: string;
      weeklyReservedHours?: number;
      totalEstimatedHours?: number;
      specificWorkHours?: number;
      notes?: string;
    }) => {
      const endDate = calculateMaintenanceEndDate(
        input.startDate,
        input.durationType,
        input.durationValue,
        input.customEndDate
      );

      setState((prev) => {
        // Complete any remaining operational assignments on this project
        const nextAssignments = prev.assignments.map((a) =>
          a.projectId === input.projectId && a.status !== 'completed'
            ? {
                ...a,
                status: 'completed' as AssignmentStatus,
                remainingHours: 0,
                actualCompletionDate: todayIso,
              }
            : a
        );

        const newRecord: MaintenanceRecord = {
          id: crypto.randomUUID(),
          projectId: input.projectId,
          developerIds: input.developerIds,
          startDate: input.startDate,
          endDate,
          durationType: input.durationType,
          durationValue: input.durationValue,
          status: 'active',
          weeklyReservedHours: input.weeklyReservedHours || undefined,
          totalEstimatedHours: input.totalEstimatedHours || undefined,
          specificWorkHours: input.specificWorkHours || undefined,
          notes: input.notes?.trim(),
        };

        const nextProjects = prev.projects.map((p) => {
          if (p.id !== input.projectId) return p;
          const nextHistory = { ...p.history };
          if (
            p.currentStage !== 'maintenance' &&
            nextHistory[p.currentStage]?.status !== 'completed'
          ) {
            nextHistory[p.currentStage] = {
              ...nextHistory[p.currentStage],
              status: 'completed',
              actualCompletionDate: todayIso,
            };
          }
          nextHistory.maintenance = {
            stage: 'maintenance',
            status: 'in_progress',
            assignedEmployeeIds: input.developerIds,
            estimatedHours:
              input.totalEstimatedHours ||
              input.specificWorkHours ||
              (input.weeklyReservedHours ? input.weeklyReservedHours * 4 : 0),
            actualStartDate: input.startDate,
            expectedCompletionDate: endDate,
          };
          return {
            ...p,
            currentStage: 'maintenance' as LifecycleStage,
            overallStatus: 'active' as const,
            updatedAt: todayIso,
            history: nextHistory,
          };
        });

        const nextState: OperationsState = {
          ...prev,
          projects: nextProjects,
          assignments: nextAssignments,
          maintenanceRecords: [
            ...prev.maintenanceRecords.filter(
              (r) =>
                !(r.projectId === input.projectId && r.status !== 'completed')
            ),
            newRecord,
          ],
        };
        return applyAutomaticMaintenanceExpirations(nextState, todayIso);
      });

      pushToast({
        type: 'success',
        title: 'Maintenance started',
        description: `Active from ${input.startDate} until ${endDate}.`,
        handoffProjectId: input.projectId,
      });
    },
    [todayIso, pushToast, setState]
  );

  const updateMaintenance = useCallback(
    (recordId: string, patch: Partial<MaintenanceRecord>) => {
      setState((prev) => {
        const nextRecords = prev.maintenanceRecords.map((r) =>
          r.id === recordId ? { ...r, ...patch } : r
        );
        return applyAutomaticMaintenanceExpirations(
          { ...prev, maintenanceRecords: nextRecords },
          todayIso
        );
      });
      pushToast({ type: 'success', title: 'Maintenance updated' });
    },
    [todayIso, pushToast, setState]
  );

  const extendMaintenance = useCallback(
    (
      recordId: string,
      durationType: MaintenanceDurationType,
      durationValue: number,
      customEndDate?: string
    ) => {
      setState((prev) => {
        const rec = prev.maintenanceRecords.find((r) => r.id === recordId);
        if (!rec) return prev;
        const baseStart =
          rec.endDate >= todayIso ? rec.endDate : todayIso;
        const newEndDate = calculateMaintenanceEndDate(
          baseStart,
          durationType,
          durationValue,
          customEndDate
        );

        const nextRecords = prev.maintenanceRecords.map((r) =>
          r.id === recordId
            ? {
                ...r,
                endDate: newEndDate,
                status: 'extended' as const,
                onHold: false,
                extendedCount: (r.extendedCount || 0) + 1,
              }
            : r
        );

        const nextProjects = prev.projects.map((p) =>
          p.id === rec.projectId
            ? {
                ...p,
                updatedAt: todayIso,
                history: {
                  ...p.history,
                  maintenance: {
                    ...p.history.maintenance,
                    expectedCompletionDate: newEndDate,
                  },
                },
              }
            : p
        );

        return {
          ...prev,
          projects: nextProjects,
          maintenanceRecords: nextRecords,
        };
      });
      pushToast({ type: 'success', title: 'Maintenance period extended' });
    },
    [todayIso, pushToast, setState]
  );

  const completeMaintenanceEarly = useCallback(
    (recordId: string) => {
      setState((prev) => {
        const rec = prev.maintenanceRecords.find((r) => r.id === recordId);
        if (!rec) return prev;
        return {
          ...prev,
          maintenanceRecords: prev.maintenanceRecords.map((r) =>
            r.id === recordId
              ? { ...r, status: 'completed', completedAt: todayIso }
              : r
          ),
          projects: prev.projects.map((p) =>
            p.id === rec.projectId
              ? {
                  ...p,
                  currentStage: 'completed',
                  overallStatus: 'completed',
                  finalCompletionDate: todayIso,
                  updatedAt: todayIso,
                  history: {
                    ...p.history,
                    maintenance: {
                      ...p.history.maintenance,
                      status: 'completed',
                      actualCompletionDate: todayIso,
                    },
                    completed: {
                      stage: 'completed',
                      status: 'completed',
                      assignedEmployeeIds: rec.developerIds,
                      estimatedHours: 0,
                      actualStartDate: todayIso,
                      actualCompletionDate: todayIso,
                    },
                  },
                }
              : p
          ),
        };
      });
      pushToast({
        type: 'success',
        title: 'Maintenance completed',
        description: 'Project moved to Completed Projects.',
      });
    },
    [todayIso, pushToast, setState]
  );

  const dismissNotification = useCallback((notificationId: string) => {
    setState((prev) => ({
      ...prev,
      dismissedNotificationIds: Array.from(
        new Set([...prev.dismissedNotificationIds, notificationId])
      ),
    }));
  }, [setState]);

  const updateSettings = useCallback(
    (patch: Partial<CompanySettings>) => {
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
      }));
      pushToast({ type: 'success', title: 'Settings saved' });
    },
    [pushToast, setState]
  );

  const toggleTheme = useCallback(() => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        theme: prev.settings.theme === 'dark' ? 'light' : 'dark',
      },
    }));
  }, [setState]);

  const importJsonState = useCallback(async (rawJson: string) => {
    try {
      const data = JSON.parse(rawJson);
      const operations = parseImportedState(JSON.stringify(data?.operations ?? data));
      if (!operations) throw new Error('Could not recognize Xavinex planner data format.');
      const saved = await submit({ kind: 'import', operations, payroll: data?.operations ? data.payroll : undefined });
      if (saved) showToast({ type: 'success', title: 'Data imported' });
      return saved;
    } catch {
      showToast({ type: 'error', title: 'Invalid Xavinex JSON backup' });
      return false;
    }
  }, [showToast, submit]);

  const deleteProject = useCallback(async (projectId: string) => {
    const saved = await setState((previous) => ({
      ...previous,
      projects: previous.projects.filter((project) => project.id !== projectId),
      assignments: previous.assignments.filter((assignment) => assignment.projectId !== projectId),
      maintenanceRecords: previous.maintenanceRecords.filter((record) => record.projectId !== projectId),
    }));
    if (saved) showToast({ type: 'success', title: 'Project deleted' });
    return saved;
  }, [setState, showToast]);

  // Keep reference helper unused-clean
  void addDays;
  void format;
  void parseISO;

  return (
    <OperationsContext.Provider
      value={{
        state,
        schedule,
        todayIso,
        isHydrated,
        activeNav,
        setActiveNav,
        globalSearch,
        setGlobalSearch,
        overallFilterPreset,
        setOverallFilterPreset,
        navigateWithFilter,
        isCreateModalOpen,
        createModalInitialStage,
        openCreateModal,
        closeCreateModal,
        selectedProjectId,
        openProjectDrawer,
        closeProjectDrawer,
        selectedEmployeeId,
        openEmployeeDrawer,
        closeEmployeeDrawer,
        assignModal,
        openAssignModal,
        closeAssignModal,
        maintenanceModalProjectId,
        openMaintenanceModal,
        closeMaintenanceModal,
        toasts,
        pushToast,
        dismissToast,
        createProject,
        updateProject,
        changeProjectPriority,
        pauseProject,
        resumeProject,
        archiveProject,
        reopenProject,
        transitionProjectStage,
        assignEmployee,
        assignMultipleDevelopers,
        reassignAssignment,
        removeAssignment,
        moveQueueItem,
        sortEmployeeQueueByPriority,
        updateAssignment,
        markAssignmentCompleted,
        moveAssignmentBetweenEmployees,
        addEmployee,
        updateEmployee,
        removeEmployee,
        toggleLeaveDate,
        startMaintenance,
        updateMaintenance,
        extendMaintenance,
        completeMaintenanceEarly,
        dismissNotification,
        updateSettings,
        toggleTheme,
        importJsonState,
        deleteProject,
        payroll: workspace?.payroll ?? initialPayroll,
        submitWorkspace: submit,
        saving,
        loadError,
        reload,
        waitForSave,
      }}
    >
      {children}
    </OperationsContext.Provider>
  );
}

export function useOperations(): OperationsContextValue {
  const ctx = useContext(OperationsContext);
  if (!ctx) {
    throw new Error('useOperations must be used inside OperationsProvider');
  }
  return ctx;
}
