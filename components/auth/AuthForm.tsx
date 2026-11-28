'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowRight, Layers3 } from 'lucide-react';

const fieldClass = 'mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-brand-link focus:ring-2 focus:ring-blue-200';

export default function AuthForm({ mode, registered = false }: { mode: 'login' | 'signup'; registered?: boolean }) {
  const signup = mode === 'signup';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const username = String(form.get('username'));
    const password = String(form.get('password'));
    const confirmPassword = String(form.get('confirmPassword') ?? '');
    if (signup && password !== confirmPassword) {
      setError('The passwords must match.');
      return;
    }
    const data = signup ? { name: String(form.get('name')), username, password, confirmPassword }
      : { username, password, remember: form.has('remember') };
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error ?? 'The request could not be completed.');
      }
      window.location.replace(signup ? '/login?registered=1' : '/');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The request could not be completed.');
      setBusy(false);
    }
  }

  return <main className="grid min-h-dvh place-items-center bg-slate-100 px-4 py-10 text-slate-900">
    <div className="grid w-full max-w-4xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10 md:grid-cols-[0.95fr_1fr]">
      <div className="flex flex-col justify-between gap-9 bg-brand-ink p-7 text-white md:p-10">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-lg bg-white/10"><Layers3 size={22} aria-hidden="true" /></span>
          <span className="font-display text-xl font-bold">Xavinex</span>
        </div>
        <div>
          <p className="font-display text-2xl font-bold leading-tight md:text-4xl">Project Planner</p>
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-blue-100">Manage projects, team schedules, and payroll from your workspace.</p>
        </div>
      </div>
      <div className="p-7 md:p-10">
        <h1 className="mb-6 font-display text-2xl font-bold">{signup ? 'Create an account' : 'Sign in'}</h1>
        {registered && !error && <p role="status" className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">Account created. Sign in to open your workspace.</p>}
        <form onSubmit={submit} className="space-y-4">
          {signup && <label className="block text-sm font-medium">Full name
            <input name="name" autoComplete="name" className={fieldClass} required maxLength={100} />
          </label>}
          <label className="block text-sm font-medium">Username
            <input name="username" autoComplete="username" className={fieldClass} required minLength={3} maxLength={32}
              pattern="[a-zA-Z0-9][a-zA-Z0-9_.\-]{2,31}" autoCapitalize="none" spellCheck={false} />
          </label>
          <label className="block text-sm font-medium">Password
            <input name="password" type="password" autoComplete={signup ? 'new-password' : 'current-password'}
              className={fieldClass} required minLength={signup ? 8 : undefined} maxLength={128} />
          </label>
          {signup ? <label className="block text-sm font-medium">Confirm password
            <input name="confirmPassword" type="password" autoComplete="new-password" className={fieldClass} required maxLength={128} />
          </label> : <label className="flex items-center gap-2 text-sm">
            <input name="remember" type="checkbox" className="size-4 accent-blue-700" /> Remember me
          </label>}
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          <button disabled={busy} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand-ink px-4 text-sm font-bold text-white hover:bg-brand-link disabled:opacity-60">
            {busy ? 'Please wait…' : signup ? 'Sign up' : 'Sign in'} <ArrowRight size={16} aria-hidden="true" />
          </button>
        </form>
        <p className="mt-6 text-sm text-slate-600">
          {signup ? 'Already have an account?' : 'New to Xavinex?'}{' '}
          <Link className="font-bold text-brand-link hover:underline" href={signup ? '/login' : '/signup'}>{signup ? 'Sign in' : 'Sign up'}</Link>
        </p>
      </div>
    </div>
  </main>;
}
