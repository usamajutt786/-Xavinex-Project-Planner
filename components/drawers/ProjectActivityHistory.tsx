'use client';

import { useState } from 'react';
import { STAGE_META } from '../../lib/theme-helpers';
import type { LifecycleStage } from '../../lib/types';
import type { ProjectActivity } from '../../lib/workspace';

function description(event: ProjectActivity) {
  const { details } = event;
  if (details?.from && details.to) {
    const label = (stage: string) => STAGE_META[stage as LifecycleStage]?.label ?? stage;
    return `${label(details.from)} → ${label(details.to)}`;
  }
  if (details?.endDate) return `Maintenance end date changed from ${details.previousEndDate} to ${details.endDate}`;
  return event.entity === 'projects' ? 'Project created' : 'Maintenance period created';
}

export default function ProjectActivityHistory({ projectId }: { projectId: string }) {
  const [events, setEvents] = useState<ProjectActivity[]>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  async function load() {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`/api/workspace/history?projectId=${encodeURIComponent(projectId)}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('The activity history is unavailable.');
      setEvents(await response.json());
    } catch {
      setError('The activity history is unavailable. Try reopening this section.');
    } finally {
      setLoading(false);
    }
  }
  return <details className="rounded-xl border border-slate-200 px-4 py-3 text-xs dark:border-slate-800"
    onToggle={(event) => { if (event.currentTarget.open) void load(); }}>
    <summary className="cursor-pointer font-semibold">Project and maintenance activity</summary>
    {loading && <p role="status" className="pt-2 text-slate-500">Loading activity…</p>}
    {error && <p role="alert" className="pt-2 text-red-700 dark:text-red-300">{error}</p>}
    {events && !loading && !error && (events.length ? <ol className="mt-2 grid gap-2">
      {events.map((event) => <li key={event.id} className="flex flex-wrap items-baseline gap-x-2">
        <time dateTime={event.createdAt} className="text-slate-500">{new Date(event.createdAt).toLocaleDateString()}</time>
        <span>{description(event)}</span>
      </li>)}
    </ol> : <p className="pt-2 text-slate-500">No activity recorded for this project.</p>)}
  </details>;
}

