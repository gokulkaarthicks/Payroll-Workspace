import type { PayrollClient } from './client.ts';
import { createSnapshotClient } from './snapshotClient.ts';

/**
 * The app uses a single client instance for the local payroll session.
 */
export function createPayrollClient(): PayrollClient {
  return createSnapshotClient();
}
