'use client';

import React, { useMemo, useState } from 'react';
import {
  UserPlus,
  UsersRound,
  Edit3,
  Trash2,
  ListOrdered,
  Check,
  X,
  Building2,
  Globe,
} from 'lucide-react';
import { usePayroll } from '../../context/PayrollContext';
import { employeeRole, employeeRoles, operationalRoles } from '../../lib/employee-roles';
import { decimal, defaultCompensation, payrollId } from '../../lib/payroll';
import { useOperations } from '../../context/OperationsContext';
import {
  CATEGORY_META,
  formatShortDate,
} from '../../lib/theme-helpers';
import type { Employee, EmployeeAvailabilityStatus, EmployeeCategory, EmploymentType, ScheduledAssignment } from '../../lib/types';
import { departments, departmentStyle, field, nextOpenDate, panel, PlanningBanner, secondaryButton, StaffAvatar, staffStatus, StaffStatus } from './PlanningUI';

const statusOrder: EmployeeAvailabilityStatus[] = ['available', 'busy', 'overloaded', 'on_leave', 'inactive'];
const rosterColumns = 'xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_repeat(2,minmax(0,1.15fr))_minmax(0,.65fr)_minmax(0,.9fr)_5.25rem]';
const employmentTypes = {
  in_house: {
    label: 'In-House',
    option: 'In-House — Xavinex Employee',
    icon: Building2,
    tone: 'bg-blue-50 text-brand-link dark:bg-blue-950 dark:text-brand-light-blue',
  },
  outsourced: {
    label: 'Outsourced',
    option: 'Outsourced — External Resource',
    icon: Globe,
    tone: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  },
} satisfies Record<EmploymentType, { label: string; option: string; icon: typeof Building2; tone: string }>;

const WEEKDAYS = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 0, label: 'Sun' },
];

function EmploymentLabel({ type }: { type: Employee['employmentType'] }) {
  const employment = type ? employmentTypes[type] : undefined;
  if (!employment) return <span className="w-fit rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-500 dark:bg-slate-800">Type unspecified</span>;
  const { icon: Icon, label, option, tone } = employment;
  return (
    <span title={option} className={'inline-flex w-fit items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold ' + tone}>
      <Icon aria-hidden="true" className="size-3 shrink-0" /> {label}
    </span>
  );
}

function AssignmentCell({ label, assignments, color, empty, onProject, onQueue }: {
  label: string;
  assignments: ScheduledAssignment[];
  color: string;
  empty: string;
  onProject: (id: string) => void;
  onQueue: () => void;
}) {
  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold">
        <span aria-hidden="true" className={'size-1.5 shrink-0 rounded-full ' + color} />
        <span className="xl:sr-only">{label}</span>
        <span className="tabular-nums text-slate-500">{assignments.length} {assignments.length === 1 ? 'project' : 'projects'}</span>
      </div>
      {assignments.length === 0 ? <p className="text-xs text-slate-500">{empty}</p> : (
        <ul className="space-y-0.5">
          {assignments.slice(0, 2).map((assignment) => (
            <li key={assignment.id}>
              <button type="button" title={assignment.project.name} onClick={() => onProject(assignment.projectId)} className="block max-w-full truncate text-left text-xs font-semibold text-brand-link hover:underline dark:text-brand-light-blue">{assignment.project.name}</button>
            </li>
          ))}
        </ul>
      )}
      {assignments.length > 2 && <button type="button" onClick={onQueue} className="mt-1 text-xs font-bold text-slate-600 hover:underline dark:text-slate-300">+{assignments.length - 2} more<span className="sr-only"> {label.toLowerCase()}</span></button>}
    </div>
  );
}

export default function TeamResourcesView() {
  const {
    state,
    schedule,
    globalSearch,
    todayIso,
    openProjectDrawer,
    addEmployee,
    updateEmployee,
    removeEmployee,
    openEmployeeDrawer,
  } = useOperations();

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [initials, setInitials] = useState('');
  const { payroll, ready, storageError, change } = usePayroll();
  const [role, setRole] = useState('');
  const [extraRoles, setExtraRoles] = useState<EmployeeCategory[]>([]);
  const [basicSalary, setBasicSalary] = useState('');
  const [saving, setSaving] = useState(false);
  const editingEmployee = state.employees.find((employee) => employee.id === editingId);
  const originalRole = editingEmployee ? employeeRole(editingEmployee) : '';
  const roles = Array.from(new Set([...employeeRoles, ...state.employees.map(employeeRole)]));
  const [employmentType, setEmploymentType] = useState<EmploymentType>('in_house');
  const [workingHours, setWorkingHours] = useState(
    String(state.settings.defaultDailyWorkingHours || 8)
  );
  const [workingDays, setWorkingDays] = useState<number[]>(
    state.settings.workingDays
  );
  const [availabilityDate, setAvailabilityDate] = useState('');
  const [active, setActive] = useState(true);
  const [notes, setNotes] = useState('');
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const [department, setDepartment] = useState('all');
  const [sortMode, setSortMode] = useState('availability');
  const [statusFilter, setStatusFilter] = useState<EmployeeAvailabilityStatus | 'all'>('all');

  const query = globalSearch.trim().toLowerCase();

  const openAddForm = (defaultCat?: EmployeeCategory) => {
    setEditingId(null);
    setName('');
    setInitials('');
    setRole(defaultCat ? operationalRoles[defaultCat] : '');
    setExtraRoles([]);
    setBasicSalary('');
    setEmploymentType('in_house');
    setWorkingHours(String(state.settings.defaultDailyWorkingHours || 8));
    setWorkingDays(state.settings.workingDays);
    setAvailabilityDate('');
    setActive(true);
    setNotes('');
    setShowForm(true);
  };

  const openEditForm = (emp: Employee) => {
    if (!ready) return;
    setEditingId(emp.id);
    setName(emp.name);
    setInitials(emp.initials);
    setRole(employeeRole(emp));
    setExtraRoles(emp.additionalRoles ?? []);
    const salary = payroll.compensation[emp.id]?.monthlySalary ?? 0;
    setBasicSalary(salary || emp.employmentType !== 'outsourced' ? String(salary / 100) : '');
    setEmploymentType(emp.employmentType ?? 'in_house');
    setWorkingHours(String(emp.workingHoursPerDay));
    setWorkingDays(emp.workingDays?.length ? emp.workingDays : state.settings.workingDays);
    setAvailabilityDate(emp.availabilityDate || '');
    setActive(emp.active);
    setNotes(emp.notes || '');
    setShowForm(true);
  };

  const toggleDay = (d: number) => {
    setWorkingDays((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !role || saving || !ready) return;
    const employee = {
      name: name.trim(),
      initials: initials.trim() || undefined,
      category: departments.find((option) => operationalRoles[option] === role) ?? extraRoles[0] ?? 'developers' as EmployeeCategory,
      role,
      additionalRoles: extraRoles.filter((option) => operationalRoles[option] !== role),
      employmentType,
      workingHoursPerDay: Math.max(1, parseFloat(workingHours) || 8),
      workingDays: workingDays.length > 0 ? workingDays : [1, 2, 3, 4, 5],
      availabilityDate: availabilityDate || undefined,
      active,
      notes: notes.trim() || undefined,
    };
    setSaving(true);
    const id = editingId ?? payrollId();
    const saved = await change('Updated basic salary', employee.name, (data) => {
      const previous = data.compensation[id] ?? defaultCompensation();
      const config = { ...previous, mode: employmentType === 'in_house' ? 'monthly' as const : 'project' as const,
        monthlySalary: decimal(basicSalary || 0) };
      return JSON.stringify(data.compensation[id]) === JSON.stringify(config) ? data
        : { ...data, compensation: { ...data.compensation, [id]: config } };
    });
    if (saved) {
      if (editingId) updateEmployee(id, employee);
      else addEmployee({ ...employee, id });
      setShowForm(false);
    }
    setSaving(false);
  };

  const filteredEmployees = useMemo(() => state.employees
    .filter((employee) => (!query || employee.name.toLowerCase().includes(query))
      && (department === 'all' || employeeRole(employee) === department)
      && (statusFilter === 'all' || staffStatus(employee, schedule.employeeSummaries[employee.id], todayIso).status === statusFilter
        || (statusFilter === 'busy' && staffStatus(employee, schedule.employeeSummaries[employee.id], todayIso).status === 'overloaded')))
    .sort((a, b) => {
      const aSummary = schedule.employeeSummaries[a.id];
      const bSummary = schedule.employeeSummaries[b.id];
      if (sortMode === 'workload') return (bSummary?.totalRemainingHours ?? 0) - (aSummary?.totalRemainingHours ?? 0) || a.name.localeCompare(b.name);
      if (sortMode === 'availability') {
        const aStatus = staffStatus(a, aSummary, todayIso).status;
        const bStatus = staffStatus(b, bSummary, todayIso).status;
        return statusOrder.indexOf(aStatus) - statusOrder.indexOf(bStatus)
          || (aSummary?.busyUntilDate ?? '').localeCompare(bSummary?.busyUntilDate ?? '')
          || a.name.localeCompare(b.name);
      }
      return a.name.localeCompare(b.name);
    }), [department, query, schedule.employeeSummaries, sortMode, state.employees, statusFilter, todayIso]);

  const statuses = state.employees.map((employee) => staffStatus(employee, schedule.employeeSummaries[employee.id], todayIso).status);
  const filters = [
    { id: 'all', label: 'All members', count: statuses.length, tone: 'text-slate-900 dark:text-white' },
    { id: 'available', label: 'Available', count: statuses.filter((status) => status === 'available').length, tone: 'text-emerald-700 dark:text-emerald-400' },
    { id: 'busy', label: 'Busy', count: statuses.filter((status) => status === 'busy' || status === 'overloaded').length, tone: 'text-brand-link dark:text-brand-light-blue' },
    { id: 'on_leave', label: 'On leave', count: statuses.filter((status) => status === 'on_leave').length, tone: 'text-amber-700 dark:text-amber-400' },
  ] as const;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <PlanningBanner icon={UsersRound} title="Team availability" description="See who can take work and what each department has in the queue.">
        <button type="button" onClick={() => openAddForm()} className="action-primary inline-flex min-h-10 items-center gap-2 rounded-lg px-4 text-sm font-bold">
          <UserPlus aria-hidden="true" className="size-4" /> Add team member
        </button>
      </PlanningBanner>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3" aria-label="Filter by availability">
        {filters.map(({ id, label, count, tone }) => (
          <button type="button" key={id} aria-pressed={statusFilter === id} onClick={() => setStatusFilter(id)} className={panel + ' px-4 py-3 text-left transition hover:border-brand-blue ' + (statusFilter === id ? 'ring-2 ring-brand-blue ring-inset' : '')}>
            <span className={'block font-display text-2xl font-extrabold tabular-nums ' + tone}>{count}</span>
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300">{label}</span>
          </button>
        ))}
      </div>


      {showForm && (
        <form
          onSubmit={handleSave}
          className={panel + " p-5 space-y-4 text-xs"}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
              {editingId ? 'Edit Team Member' : 'Add Team Member'}
            </h2>
            <button
              type="button"
              aria-label="Close member form"
              onClick={() => setShowForm(false)}
              className="text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="block space-y-1 font-medium">Employee Name
              <input className={field + ' w-full'} required autoFocus value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <label className="block space-y-1 font-medium">Basic Salary (PKR)
              <input className={field + ' w-full'} type="number" min="0" max="9999999999.99" step=".01"
                required={employmentType === 'in_house'} value={basicSalary} onChange={(event) => setBasicSalary(event.target.value)} />
            </label>
            <label className="block space-y-1 font-medium">Role
              <select className={field + ' w-full'} value={role} onChange={(event) => setRole(event.target.value)} required>
                <option value="" disabled>Select a role</option>
                {employeeRoles.map((option) => <option key={option}>{option}</option>)}
                {originalRole && !employeeRoles.includes(originalRole) && <option>{originalRole}</option>}
              </select>
            </label>
            <label className="block space-y-1 font-medium">Employment Type
              <select className={field + ' w-full'} value={employmentType} onChange={(event) => setEmploymentType(event.target.value as EmploymentType)}>
                <option value="in_house">Xavinex Employee (In-House)</option>
                <option value="outsourced">Outsourced Resource</option>
              </select>
            </label>
          </div>
          {!ready && <p role={storageError ? 'alert' : 'status'} className="text-sm text-slate-600">{storageError || 'Loading payroll records...'}</p>}
          {editingId && <>
            <details key={editingId ?? 'new'} className="space-y-4 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <summary className="cursor-pointer font-semibold">Scheduling and assignment options</summary>
              <div>
                <label htmlFor="team-member-initials" className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Initials (Optional)
                </label>
                <input
                  id="team-member-initials"
                  type="text"
                  maxLength={3}
                  value={initials}
                  onChange={(e) => setInitials(e.target.value.toUpperCase())}
                  placeholder="Auto"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>

            <fieldset className="flex flex-wrap gap-4">
              <legend className="mb-2 font-semibold">Additional assignment roles</legend>
              {departments.filter((option) => operationalRoles[option] !== role).map((option) =>
                <label key={option} className="flex items-center gap-2"><input type="checkbox" checked={extraRoles.includes(option)}
                  onChange={(event) => setExtraRoles((items) => event.target.checked ? [...items, option] : items.filter((item) => item !== option))} />
                  {operationalRoles[option]}</label>)}
            </fieldset>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="team-member-hours" className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Daily Working Hours
                </label>
                <input
                  id="team-member-hours"
                  type="number"
                  min="1"
                  max="16"
                  step="0.5"
                  value={workingHours}
                  onChange={(e) => setWorkingHours(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="team-member-start" className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Joining / Availability Date (Optional)
                </label>
                <input
                  id="team-member-start"
                  type="date"
                  value={availabilityDate}
                  onChange={(e) => setAvailabilityDate(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>

              <div className="flex items-end">
                <label className="flex items-center gap-2 h-9 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    Active Employee
                  </span>
                </label>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Working Days
              </label>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((w) => {
                  const on = workingDays.includes(w.day);
                  return (
                    <button
                      type="button"
                      key={w.day}
                      aria-pressed={on}
                      onClick={() => toggleDay(w.day)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${
                        on
                          ? 'action-primary'
                          : 'bg-white dark:bg-slate-950 text-slate-500 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {w.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="team-member-notes" className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Notes (Optional)
              </label>
              <input
                id="team-member-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional schedule or contact notes..."
                className="w-full h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            </details>
          </>}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="h-8 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !role || !ready}
              className="h-8 px-4 rounded-lg action-primary disabled:opacity-50 font-medium flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{editingId ? 'Save Changes' : 'Add Member'}</span>
            </button>
          </div>
        </form>
      )}

      <section className={panel} aria-label="Team directory">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 sm:p-5 dark:border-slate-800">
          <div>
            <h2 className="font-extrabold tracking-tight">Team directory</h2>
            <p className="mt-0.5 text-xs text-slate-500">{filteredEmployees.length} of {state.employees.length} members shown</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select aria-label="Department" className={field} value={department} onChange={(e) => setDepartment(e.target.value)}>
              <option value="all">All roles</option>
              {roles.map((option) => <option key={option}>{option}</option>)}
            </select>
            <select aria-label="Sort members" className={field} value={sortMode} onChange={(e) => setSortMode(e.target.value)}>
              <option value="availability">Availability first</option>
              <option value="workload">Highest workload</option>
              <option value="name">Name</option>
            </select>
          </div>
        </div>

        {filteredEmployees.length === 0 && <p className="p-8 text-center text-sm text-slate-500">No team members match these filters.</p>}
        {roles.filter((option) => (department === 'all' || option === department) && filteredEmployees.some((employee) => employeeRole(employee) === option)).map((option) => {
          const list = filteredEmployees.filter((employee) => employeeRole(employee) === option);
          const cat = departments.find((item) => operationalRoles[item] === option);
          const { icon: Icon, tone } = cat ? departmentStyle[cat] : { icon: UsersRound, tone: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' };
          return (
            <section key={option} aria-label={option} className="border-b border-slate-200 last:border-0 dark:border-slate-800">
              <div className={'flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5 ' + tone}>
                <div className="flex items-center gap-2.5">
                  <span className="grid size-8 place-items-center rounded-lg bg-white/75 dark:bg-slate-900/75"><Icon aria-hidden="true" className="size-4" /></span>
                  <h3 className="text-sm font-extrabold">{option}</h3>
                  <span className="rounded-full bg-white/75 px-2 py-0.5 text-[11px] font-bold tabular-nums dark:bg-slate-900/75">{list.length}</span>
                </div>
                {cat && <button type="button" onClick={() => openAddForm(cat)} className={secondaryButton}>
                  <UserPlus aria-hidden="true" className="size-3.5" /> Add {CATEGORY_META[cat].singularLabel}
                </button>}
              </div>
              {list.length === 0 ? <p className="px-4 py-4 text-xs text-slate-500 sm:px-5">No matching members in this department.</p> : (
                <>
                  <div aria-hidden="true" className={'hidden gap-4 border-y border-slate-100 bg-slate-50/75 px-5 py-2 text-[11px] font-bold text-slate-600 xl:grid dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300 ' + rosterColumns}>
                    <span>Team member</span>
                    <span>Availability</span>
                    <span>In progress</span>
                    <span>In queue</span>
                    <span>Workload</span>
                    <span>Busy until</span>
                    <span>Actions</span>
                  </div>
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {list.map((emp) => {
                      const summary = schedule.employeeSummaries[emp.id];
                      const status = staffStatus(emp, summary, todayIso);
                      const nextOpen = nextOpenDate(emp, summary?.busyUntilDate, todayIso, state.settings.holidays, state.settings.workingDays);
                      const activeWork = summary?.activeAssignments ?? [];
                      const queue = summary?.queuedAssignments ?? [];
                      const remainingHours = summary?.totalRemainingHours ?? 0;
                      const openProfile = () => openEmployeeDrawer(emp.id);
                      return (
                        <li key={emp.id} className={'grid grid-cols-2 items-start gap-x-3 gap-y-3 px-4 py-3.5 transition-colors hover:bg-blue-50/45 sm:px-5 md:grid-cols-3 xl:gap-x-4 dark:hover:bg-blue-950/25 ' + rosterColumns}>
                          <div className="col-span-2 flex min-w-0 items-start gap-2 xl:col-span-1">
                            <StaffAvatar employee={emp} />
                            <div className="min-w-0">
                              <button type="button" onClick={openProfile} className="block text-left text-sm font-extrabold leading-snug [overflow-wrap:anywhere] hover:text-brand-link dark:hover:text-brand-light-blue">{emp.name}</button>
                              <div className="mt-1"><EmploymentLabel type={emp.employmentType} /></div>
                              <div className="mt-1 text-[11px] text-slate-500">{emp.workingHoursPerDay}h/day · {emp.workingDays?.length || state.settings.workingDays.length} days/week</div>
                            </div>
                          </div>
                          <div className="col-span-2 flex flex-wrap items-center gap-2 md:col-span-1">
                            <span className="text-[11px] font-bold text-slate-500 xl:sr-only">Availability</span>
                            <StaffStatus {...status} />
                          </div>
                          <AssignmentCell label="In progress" assignments={activeWork} color="bg-brand-blue" empty="No active projects" onProject={openProjectDrawer} onQueue={openProfile} />
                          <AssignmentCell label="In queue" assignments={queue} color="bg-brand-orange" empty="Queue is clear" onProject={openProjectDrawer} onQueue={openProfile} />
                          <div>
                            <div className="mb-1 text-[11px] font-bold text-slate-500 xl:sr-only">Workload</div>
                            <div className="font-display text-sm font-extrabold tabular-nums">{Math.round(remainingHours * 10) / 10}h</div>
                            <div className="mt-0.5 text-[11px] text-slate-500">remaining</div>
                          </div>
                          <div>
                            <div className="mb-1 text-[11px] font-bold text-slate-500 xl:sr-only">Busy until</div>
                            <div className="text-sm font-extrabold tabular-nums">{summary?.busyUntilDate ? formatShortDate(summary.busyUntilDate) : '—'}</div>
                            {nextOpen && <div className="mt-0.5 text-[11px] font-medium text-brand-link dark:text-brand-light-blue">Next open {nextOpen === todayIso ? 'today' : formatShortDate(nextOpen)}</div>}
                          </div>
                          <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 md:col-span-1 xl:flex-col xl:items-start xl:gap-1 xl:border-0 xl:pt-0 dark:border-slate-800">
                            <button type="button" onClick={openProfile} className="inline-flex min-h-7 items-center gap-1 text-left text-[11px] font-bold text-brand-link hover:underline dark:text-brand-light-blue">
                              <ListOrdered aria-hidden="true" className="size-3.5 shrink-0" />
                              <span>Queue &amp; leave{emp.leaveDates.length > 0 ? ' · ' + emp.leaveDates.length : ''}</span>
                            </button>
                            <div className="flex flex-wrap items-center gap-1">
                              {confirmRemoveId === emp.id ? (
                                <>
                                  <button type="button" onClick={() => { removeEmployee(emp.id); setConfirmRemoveId(null); }} className="rounded-md bg-red-600 px-2 py-1.5 text-[11px] font-bold text-white">Confirm removal</button>
                                  <button type="button" onClick={() => setConfirmRemoveId(null)} className="px-2 py-1 text-xs">Cancel</button>
                                </>
                              ) : (
                                <>
                                  <button type="button" aria-label={'Edit ' + emp.name} title="Edit member" disabled={!ready} onClick={() => openEditForm(emp)} className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-blue-50 hover:text-brand-link dark:hover:bg-blue-950 dark:hover:text-brand-light-blue"><Edit3 aria-hidden="true" className="size-3.5" /></button>
                                  <button type="button" aria-label={'Remove ' + emp.name} title="Remove member" onClick={() => setConfirmRemoveId(emp.id)} className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950 dark:hover:text-red-400"><Trash2 aria-hidden="true" className="size-3.5" /></button>
                                </>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </section>
          );
        })}
      </section>
    </div>
  );
}
