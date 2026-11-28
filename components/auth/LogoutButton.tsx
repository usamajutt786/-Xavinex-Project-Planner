'use client';

import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { useOperations } from '../../context/OperationsContext';

export default function LogoutButton({ name }: { name: string }) {
  const [pending, setPending] = useState(false);
  const { saving, pushToast } = useOperations();

  async function signOut() {
    setPending(true);
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) throw new Error('Could not sign out. Try again.');
      window.location.replace('/login');
    } catch (error) {
      pushToast({ type: 'error', title: error instanceof Error ? error.message : 'Could not sign out.' });
      setPending(false);
    }
  }

  return <button type="button" onClick={signOut} disabled={pending || saving}
    aria-label="Sign out" title={`Sign out of ${name}’s workspace`}
    className="grid size-8 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800">
    <LogOut size={16} aria-hidden="true" />
  </button>;
}
