import snapshot from '../data/payroll.json' with { type: 'json' };
import type { PayrollSnapshot } from './types.ts';

/** Give each client its own copy of the supplied payroll records. */
export function readPayrollSnapshot(): PayrollSnapshot {
  return structuredClone(snapshot) as PayrollSnapshot;
}
