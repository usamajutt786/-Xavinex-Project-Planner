import type { OperationsState } from './types';
import { removeDemoOperations } from './demo-cleanup';
import { parseStoredOperations } from './workspace-storage';

export function parseImportedState(rawJson: string): OperationsState | null {
  const parsed = parseStoredOperations(rawJson);
  return parsed ? removeDemoOperations(parsed) : null;
}
