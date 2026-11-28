'use client';

import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import type { PayrollData } from '../lib/payroll';
import type { PayrollCommand } from '../lib/payroll-command';
import { useOperations } from './OperationsContext';

type AssignmentLink = { projectId: string; employeeId: string };
const PayrollContext = createContext<{
  payroll: PayrollData;
  ready: boolean;
  storageError: string;
  change: (action: string, subject: string, command: PayrollCommand) => Promise<boolean>;
  assignmentLink: AssignmentLink | null;
  openAgreement: (link: AssignmentLink) => void;
  clearAssignmentLink: () => void;
} | null>(null);

export function PayrollProvider({ children }: { children: ReactNode }) {
  const { payroll, isHydrated, loadError, submitWorkspace, navigateWithFilter } = useOperations();
  const [assignmentLink, setAssignmentLink] = useState<AssignmentLink | null>(null);
  const change = useCallback((action: string, subject: string, command: PayrollCommand) =>
    submitWorkspace({ kind: 'payroll', command, audit: { action, subject } }), [submitWorkspace]);

  return <PayrollContext.Provider value={{
    payroll, ready: isHydrated, storageError: loadError, change, assignmentLink,
    openAgreement: (link) => { setAssignmentLink(link); navigateWithFilter('payroll'); },
    clearAssignmentLink: () => setAssignmentLink(null),
  }}>{children}</PayrollContext.Provider>;
}

export function usePayroll() {
  const context = useContext(PayrollContext);
  if (!context) throw new Error('Payroll provider is missing.');
  return context;
}
