'use client';

import React, { useRef, useState } from 'react';
import {
  Download,
  Upload,
  Plus,
  X,
} from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { readLegacyWorkspace } from '../../lib/workspace-storage';

const WEEKDAYS = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat (Working Day)' },
  { day: 0, label: 'Sun' },
];

export default function SettingsView() {
  const {
    state,
    updateSettings,
    importJsonState,
    payroll,
    saving,
    submitWorkspace,
    pushToast,
  } = useOperations();

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [companyName, setCompanyName] = useState(state.settings.companyName);
  const [dailyHours, setDailyHours] = useState(
    String(state.settings.defaultDailyWorkingHours)
  );
  const [timezone, setTimezone] = useState(state.settings.timezone);
  const [defaultMaintMonths, setDefaultMaintMonths] = useState(
    String(state.settings.defaultMaintenanceDurationMonths)
  );
  const [warningDays, setWarningDays] = useState(
    String(state.settings.maintenanceWarningDays)
  );
  const [urgentDays, setUrgentDays] = useState(
    String(state.settings.maintenanceUrgentDays)
  );

  const [holidayDate, setHolidayDate] = useState('');
  const [holidayLabel, setHolidayLabel] = useState('');
  const toggleWorkingDay = (day: number) => {
    const exists = state.settings.workingDays.includes(day);
    const next = exists
      ? state.settings.workingDays.filter((d) => d !== day)
      : [...state.settings.workingDays, day].sort();
    if (next.length === 0) return;
    updateSettings({ workingDays: next });
  };

  const handleSaveCore = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      companyName: companyName.trim() || 'Xavinex',
      defaultDailyWorkingHours: Math.max(1, parseFloat(dailyHours) || 8),
      timezone: timezone || 'Asia/Karachi',
      defaultMaintenanceDurationMonths: Math.max(
        1,
        parseInt(defaultMaintMonths, 10) || 1
      ),
      maintenanceWarningDays: Math.max(1, parseInt(warningDays, 10) || 7),
      maintenanceUrgentDays: Math.max(1, parseInt(urgentDays, 10) || 3),
    });
  };

  const handleAddHoliday = () => {
    if (!holidayDate) return;
    const next = [
      ...state.settings.holidays.filter((h) => h.date !== holidayDate),
      { date: holidayDate, label: holidayLabel.trim() || 'Company Holiday' },
    ].sort((a, b) => a.date.localeCompare(b.date));
    updateSettings({ holidays: next });
    setHolidayDate('');
    setHolidayLabel('');
  };

  const handleExport = () => {
    const json = JSON.stringify({ operations: state, payroll }, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `xavinex-planner-backup.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ type: 'success', title: 'Planner data exported' });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    if (file.size > 8 * 1024 * 1024) {
      pushToast({ type: 'error', title: 'Choose a backup under 8 MB.' });
      e.target.value = '';
      return;
    }
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void importJsonState(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  async function migrateBrowser(retired = false) {
    try {
      const { operations, payroll } = readLegacyWorkspace(window.localStorage, retired);
      if (!operations && !payroll) {
        pushToast({ type: 'info', title: 'No browser backup was found.' });
        return;
      }
      const saved = await submitWorkspace({ kind: 'import', operations, payroll });
      if (saved) pushToast({ type: 'success', title: 'Browser backup imported' });
    } catch {
      pushToast({ type: 'error', title: 'The browser backup could not be read.' });
    }
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto text-xs">
      {/* General & Working Schedule */}
      <form
        onSubmit={handleSaveCore}
        className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
      >
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
          Company & Scheduling Defaults
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
              Company Name
            </label>
            <input
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
              Default Daily Working Hours
            </label>
            <input
              type="number"
              min="1"
              max="16"
              step="0.5"
              value={dailyHours}
              onChange={(e) => setDailyHours(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
              Company Timezone
            </label>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="Asia/Karachi">Asia/Karachi (PKT)</option>
              <option value="Asia/Dubai">Asia/Dubai (GST)</option>
              <option value="Europe/London">Europe/London (GMT/BST)</option>
              <option value="America/New_York">America/New_York (EST/EDT)</option>
              <option value="UTC">UTC</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
            Company Working Days (Toggle Saturday if applicable)
          </label>
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((w) => {
              const active = state.settings.workingDays.includes(w.day);
              return (
                <button
                  type="button"
                  key={w.day}
                  onClick={() => toggleWorkingDay(w.day)}
                  className={`px-3 py-1.5 rounded-lg border font-medium ${
                    active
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

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
              Default Maintenance (Months)
            </label>
            <input
              type="number"
              min="1"
              max="24"
              value={defaultMaintMonths}
              onChange={(e) => setDefaultMaintMonths(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
              Expiry Warning (Days)
            </label>
            <input
              type="number"
              min="1"
              max="30"
              value={warningDays}
              onChange={(e) => setWarningDays(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
              Urgent Reminder (Days)
            </label>
            <input
              type="number"
              min="1"
              max="14"
              value={urgentDays}
              onChange={(e) => setUrgentDays(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
              Theme Preference
            </label>
            <select
              value={state.settings.theme}
              onChange={(e) =>
                updateSettings({
                  theme: e.target.value as 'light' | 'dark' | 'system',
                })
              }
              className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
              <option value="system">System</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="h-9 px-4 rounded-lg action-primary font-medium"
          >
            Save Settings
          </button>
        </div>
      </form>

      {/* Company Holidays */}
      <section className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
          Company Holidays
        </h2>
        <div className="flex flex-wrap gap-2">
          <input
            type="date"
            value={holidayDate}
            onChange={(e) => setHolidayDate(e.target.value)}
            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
          />
          <input
            type="text"
            value={holidayLabel}
            onChange={(e) => setHolidayLabel(e.target.value)}
            placeholder="Holiday name (e.g., Eid Holiday)"
            className="flex-1 min-w-[180px] h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <button
            type="button"
            onClick={handleAddHoliday}
            className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Holiday</span>
          </button>
        </div>

        {state.settings.holidays.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {state.settings.holidays.map((h) => (
              <div
                key={h.date}
                className="px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center gap-2"
              >
                <span className="font-mono text-slate-700 dark:text-slate-300">
                  {h.date}
                </span>
                <span className="text-slate-500">{h.label}</span>
                <button
                  onClick={() =>
                    updateSettings({
                      holidays: state.settings.holidays.filter(
                        (x) => x.date !== h.date
                      ),
                    })
                  }
                  className="text-slate-400 hover:text-red-600"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Data Export and Import */}
      <section className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
            Data Backup
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Export projects, team records, settings, and payroll as JSON. Imports keep existing records with matching IDs. Import payroll into an empty payroll workspace.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            onClick={handleExport}
            className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>

          <button
            disabled={saving}
            onClick={() => fileInputRef.current?.click()}
            className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import JSON</span>
          </button>
          <button type="button" disabled={saving} onClick={() => void migrateBrowser()}
            className="h-9 rounded-lg border border-slate-200 px-3.5 font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800">
            Import browser backup
          </button>
          <button type="button" disabled={saving} onClick={() => void migrateBrowser(true)}
            className="h-9 rounded-lg border border-slate-200 px-3.5 font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800">
            Import from retired workspace
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleFileChange}
            className="hidden"
          />

        </div>
      </section>
    </div>
  );
}
