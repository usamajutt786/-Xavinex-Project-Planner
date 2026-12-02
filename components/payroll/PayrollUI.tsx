'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';
import { decimal } from '../../lib/payroll';
import { field, panel, secondaryButton } from '../views/PlanningUI';

export const primary = 'action-primary inline-flex min-h-9 items-center justify-center gap-2 rounded-lg px-3 text-xs font-bold';
export const control = field + ' w-full';
export const table = 'w-full border-collapse text-left text-xs [&_th]:whitespace-nowrap [&_th]:bg-slate-50 [&_th]:text-slate-600 [&_th]:dark:bg-slate-950 [&_th]:dark:text-slate-300 [&_td]:border-t [&_td]:border-slate-200 [&_td]:dark:border-slate-800 [&_td]:px-3 [&_td]:py-2.5 [&_th]:px-3 [&_th]:py-2.5';
export const money = new Intl.NumberFormat('en-PK', { style: 'currency', currency: 'PKR', currencyDisplay: 'code', maximumFractionDigits: 2, minimumFractionDigits: 0 });
export const pkr = (amount: number) => money.format(amount / 100);
export const monthLabel = (month: string) => new Intl.DateTimeFormat('en-PK', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(month + '-01T12:00:00Z'));

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block min-w-0 space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300"><span className="block">{label}</span>{children}</label>;
}

export function InlineNumber({ value, label, onCommit, moneyValue = false, max = 1000000000, min = 0 }: {
  value: number; label: string; onCommit: (value: number) => Promise<boolean>; moneyValue?: boolean; max?: number; min?: number;
}) {
  const [draft, setDraft] = useState<string>();
  const [saving, setSaving] = useState(false);
  const { pushToast } = useOperations();
  return <input className={field + ' w-24 px-2 text-right tabular-nums'} aria-label={label} value={draft ?? (moneyValue ? value / 100 : value)}
    type="number" step="0.01" min={min} max={max} disabled={saving}
    onChange={(event) => setDraft(event.target.value)}
    onKeyDown={(event) => {
      if (event.key === 'Enter') event.currentTarget.blur();
      if (event.key === 'Escape') setDraft(undefined);
    }}
    onBlur={async () => {
      if (draft === undefined) return;
      setSaving(true);
      try {
        const parsed = decimal(draft || 0);
        if (parsed / 100 < min || parsed / 100 > max) throw new Error(`${label} must be between ${min} and ${max}.`);
        const next = moneyValue ? parsed : parsed / 100;
        if (next !== value) await onCommit(next);
      } catch (error) {
        pushToast({ type: 'error', title: (error as Error).message });
      } finally {
        setDraft(undefined);
        setSaving(false);
      }
    }} />;
}

export function Badge({ status }: { status: string }) {
  const color = ['Paid', 'Finalized', 'Repaid'].includes(status) ? 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950 dark:text-emerald-300'
    : ['Partially Paid', 'Due', 'On Hold', 'Pending', 'Pending Adjustment', 'Unpaid'].includes(status) ? 'text-amber-800 bg-amber-50 dark:bg-amber-950 dark:text-amber-300'
    : 'text-brand-link bg-blue-50 dark:bg-blue-950 dark:text-brand-light-blue';
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold ${color}`}>{status}</span>;
}

export function PayrollDialog({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const { toasts, saving } = useOperations();
  const [existingToasts] = useState(() => new Set(toasts.map(({ id }) => id)));
  const error = toasts.findLast((toast) => toast.type === 'error' && !existingToasts.has(toast.id));
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return <dialog ref={dialog} aria-labelledby={titleId}
    onCancel={(event) => { event.preventDefault(); close(); }}
    className={panel + ' fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_1.5rem)] max-w-2xl overflow-auto text-slate-900 backdrop:bg-slate-950/60 dark:text-slate-100'}>
    <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-5 py-3 dark:border-slate-800 dark:bg-slate-900">
      <h2 id={titleId} className="font-display text-lg font-extrabold">{title}</h2>
      <button type="button" className={secondaryButton} aria-label="Close dialog" onClick={close}><X size={16} /></button>
    </header>
    <div className="p-5">
      {saving && <p role="status" className="mb-3 rounded-lg bg-blue-50 px-3 py-2 text-xs text-slate-700 dark:bg-blue-950 dark:text-blue-100">Saving changes…</p>}
      {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{error.title}</p>}
      {children}
    </div>
  </dialog>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="p-8 text-center text-sm text-slate-500">{children}</p>;
}
