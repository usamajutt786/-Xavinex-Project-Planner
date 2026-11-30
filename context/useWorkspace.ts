'use client';

import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';
import { createEmptyState } from '../lib/operations-state';
import { applyProjectScheduleTransitions, synchronizeEmployeeSchedules } from '../lib/scheduling-engine';
import type { OperationsState } from '../lib/types';
import { operationsPatch, type Workspace } from '../lib/workspace';
import { requestWorkspace, WorkspaceRequestError, type WorkspaceInput } from '../lib/workspace-client';

export function useWorkspace(reportError: (message: string) => void) {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [state, setState] = useState(createEmptyState);
  const [loadError, setLoadError] = useState('');
  const [pending, setPending] = useState(0);
  const committed = useRef<Workspace | null>(null);
  const visible = useRef(state);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const active = useRef(0);
  const operationsPending = useRef(0);
  const generation = useRef(0);
  const reading = useRef(false);

  const show = useCallback((next: OperationsState) => {
    visible.current = next;
    setState(next);
  }, []);

  const accept = useCallback((next: Workspace) => {
    committed.current = next;
    setWorkspace(next);
    if (!operationsPending.current) show(next.operations);
  }, [show]);

  const reload = useCallback(async () => {
    if (active.current || reading.current) return;
    reading.current = true;
    try {
      const latest = await requestWorkspace();
      if (!active.current && latest.revision >= (committed.current?.revision ?? 0)) accept(latest);
      setLoadError('');
    } catch (error) {
      if (!committed.current) setLoadError(error instanceof Error ? error.message : 'The workspace is unavailable.');
    } finally {
      reading.current = false;
    }
  }, [accept]);

  useEffect(() => {
    queueMicrotask(() => void reload());
    function refresh() { if (document.visibilityState === 'visible') void reload(); }
    const interval = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
    };
  }, [reload]);

  const submit = useCallback((input: WorkspaceInput, preview?: OperationsState) => {
    if (!committed.current) {
      reportError('Wait for your workspace to load before saving.');
      return Promise.resolve(false);
    }
    const epoch = generation.current;
    const mutationId = crypto.randomUUID();
    active.current++;
    if (preview) {
      operationsPending.current++;
      show(preview);
    }
    setPending(active.current);
    const task = queue.current.then(async () => {
      if (epoch !== generation.current) return false;
      try {
        const payload = { input, revision: committed.current!.revision, mutationId };
        const next = await requestWorkspace(payload).catch((error: unknown) => {
          if (error instanceof TypeError || (error instanceof WorkspaceRequestError && error.status >= 500)) {
            return requestWorkspace(payload);
          }
          throw error;
        });
        if (preview) operationsPending.current--;
        accept(next);
        return true;
      } catch (error) {
        if (preview || operationsPending.current) {
          generation.current++;
          operationsPending.current = 0;
          if (committed.current) show(committed.current.operations);
        }
        reportError(error instanceof Error ? error.message : 'The workspace could not be saved.');
        try {
          accept(await requestWorkspace());
        } catch {
          // Keep the last confirmed workspace available for retry.
        }
        return false;
      }
    }).finally(() => {
      active.current--;
      setPending(active.current);
    });
    queue.current = task;
    return task;
  }, [accept, reportError, show]);

  const setOperations = useCallback((update: SetStateAction<OperationsState>, compensation?: Extract<WorkspaceInput, { kind: 'operations' }>['compensation']) => {
    const previous = visible.current;
    const next = typeof update === 'function' ? update(previous) : update;
    const patch = operationsPatch(previous, next);
    if (!compensation && Object.values(patch).every((change) => change === undefined)) return Promise.resolve(false);
    const today = committed.current?.today;
    const preview = today ? synchronizeEmployeeSchedules(applyProjectScheduleTransitions(previous, next, today), today) : next;
    return submit({ kind: 'operations', patch, compensation }, preview);
  }, [submit]);

  return { workspace, state, loadError, saving: pending > 0, reload, submit, setOperations };
}

