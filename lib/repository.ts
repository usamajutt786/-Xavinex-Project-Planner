import type { OperationsState } from './types';
import { createEmptyState } from './operations-state';
import { demoReferences, removeDemoOperations } from './demo-cleanup';

const STORAGE_KEY = 'xavinex_planner_state_v1';

function parseState(rawJson: string): OperationsState | null {
  try {
    const parsed = JSON.parse(rawJson) as OperationsState;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray(parsed.projects) ||
      !Array.isArray(parsed.employees) ||
      !Array.isArray(parsed.assignments) ||
      !Array.isArray(parsed.maintenanceRecords) ||
      !parsed.settings
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function loadPersistedState() {
  let saved: OperationsState | null = null;
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) saved = parseState(raw);
    } catch {
      // An unavailable browser store starts an empty in-memory workspace.
    }
  }
  const refs = demoReferences(saved ?? undefined);
  return { state: saved ? removeDemoOperations(saved, refs) : createEmptyState(), demoRefs: refs };
}

export function savePersistedState(state: OperationsState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues safely.
  }
}

export function exportStateAsJson(state: OperationsState): string {
  return JSON.stringify(state, null, 2);
}

export function parseImportedState(rawJson: string): OperationsState | null {
  const parsed = parseState(rawJson);
  return parsed ? removeDemoOperations(parsed) : null;
}
