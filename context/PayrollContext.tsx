'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { emptyPayroll, projectCompletionDate, type PayrollData } from '../lib/payroll';
import { removeDemoPayroll } from '../lib/demo-cleanup';
import { useOperations } from './OperationsContext';

const storageKey = 'xavinex_payroll_demo_v1';

function readPayroll() {
  const raw = localStorage.getItem(storageKey);
  return raw ? JSON.parse(raw) as PayrollData : null;
}

type AssignmentLink = { projectId: string; employeeId: string };
type Mutation = (data: PayrollData) => PayrollData;

const PayrollContext = createContext<{
  payroll: PayrollData;
  ready: boolean;
  storageError: string;
  change: (action: string, subject: string, mutation: Mutation) => Promise<boolean>;
  assignmentLink: AssignmentLink | null;
  openAgreement: (link: AssignmentLink) => void;
  clearAssignmentLink: () => void;
} | null>(null);

export function PayrollProvider({ children }: { children: ReactNode }) {
  const { state, isHydrated, legacyDemoRefs, pushToast, navigateWithFilter } = useOperations();
  const [payroll, setPayroll] = useState(emptyPayroll);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState('');
  const [assignmentLink, setAssignmentLink] = useState<AssignmentLink | null>(null);

  useEffect(() => {
    if (!isHydrated || ready) return;
    let cancelled = false;
    function initialize() {
      if (cancelled) return;
      try {
        const existing = readPayroll();
        const data = existing ? removeDemoPayroll(existing, legacyDemoRefs) : emptyPayroll();
        if (data !== existing) localStorage.setItem(storageKey, JSON.stringify(data));
        setPayroll(data);
        setReady(true);
      } catch {
        setStorageError('Payroll storage is unavailable. Check browser storage permissions and reload.');
      }
    }
    if (navigator.locks) void navigator.locks.request(storageKey, initialize);
    else queueMicrotask(initialize);
    return () => { cancelled = true; };
  }, [isHydrated, legacyDemoRefs, ready]);

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key !== storageKey && event.key !== null) return;
      try {
        const existing = readPayroll();
        setPayroll(existing ? removeDemoPayroll(existing, legacyDemoRefs) : emptyPayroll());
      } catch {
        setStorageError('Payroll storage could not be read.');
      }
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [legacyDemoRefs]);

  const change = useCallback(async (action: string, subject: string, mutation: Mutation) => {
    if (!ready) {
      pushToast({ type: 'error', title: 'Payroll storage is unavailable' });
      return false;
    }
    function commit() {
      const existing = readPayroll();
      const current = existing ? removeDemoPayroll(existing, legacyDemoRefs) : emptyPayroll();
      const updated = mutation(current);
      if (updated === current) return;
      const next = { ...updated, audit: [
        ...updated.audit, { date: new Date().toISOString(), action, subject },
      ] };
      localStorage.setItem(storageKey, JSON.stringify(next));
      setPayroll(next);
    }
    try {
      if (navigator.locks) await navigator.locks.request(storageKey, commit);
      else commit();
      return true;
    } catch (error) {
      pushToast({ type: 'error', title: error instanceof Error ? error.message : 'Payroll could not be saved.' });
      return false;
    }
  }, [ready, legacyDemoRefs, pushToast]);

  useEffect(() => {
    if (!ready || !payroll.agreements.some((agreement) => projectCompletionDate(state, agreement.projectId)
      && agreement.installments.some((item) => item.trigger === 'completion' && !item.reachedDate))) return;
    void change('Recorded project completion for outsourced payments', 'Project agreements', (data) => {
      let changed = false;
      const agreements = data.agreements.map((agreement) => {
        const reachedDate = projectCompletionDate(state, agreement.projectId);
        if (!reachedDate) return agreement;
        return { ...agreement, installments: agreement.installments.map((item) => {
          if (item.trigger !== 'completion' || item.reachedDate) return item;
          changed = true;
          return { ...item, reachedDate };
        }) };
      });
      return changed ? { ...data, agreements } : data;
    });
  }, [change, ready, payroll.agreements, state]);

  return <PayrollContext.Provider value={{
    payroll, ready, storageError, change, assignmentLink,
    openAgreement: (link) => { setAssignmentLink(link); navigateWithFilter('payroll'); },
    clearAssignmentLink: () => setAssignmentLink(null),
  }}>{children}</PayrollContext.Provider>;
}

export function usePayroll() {
  const context = useContext(PayrollContext);
  if (!context) throw new Error('Payroll provider is missing.');
  return context;
}
