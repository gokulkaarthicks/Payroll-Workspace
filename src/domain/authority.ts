import type { Person } from '../types.ts';

/**
 * Timesheet approval authority comes from the person's role, never from a named approver.
 *
 * - Managers (nurse managers and the float pool coordinator) approve their staffs' employee timesheets.
 * - Payroll (Maya) may correct missing clock information, request manager approval for an
 *   employee timesheet, and approve manager timesheets directly.
 * - Maya cannot approve an ordinary nurse's timesheet; it needs manager approval.
 *
 * The supplied snapshot follows the same split: every Nurse Manager and Float Pool Coordinator
 * timesheet was approved by payroll, while Registered Nurse and Float Nurse timesheets were
 * approved by their managers.
 */
export const MANAGER_ROLES: ReadonlySet<string> = new Set([
  'Nurse Manager',
  'Float Pool Coordinator',
]);

export function isManagerRole(role: string): boolean {
  return MANAGER_ROLES.has(role);
}

export function isManager(person: Pick<Person, 'role'> | undefined): boolean {
  return person !== undefined && isManagerRole(person.role);
}

export type TimesheetAuthority = {
  role: string;
  /** True when managers approve this person's timesheets and payroll cannot approve them directly. */
  managerApprovalRequired: boolean;
  /** Maya may approve this timesheet directly (manager timesheets only). */
  payrollMayApprove: boolean;
  /** Maya may ask a manager for review (employee timesheets only). */
  payrollMayRequestManagerReview: boolean;
};

export function timesheetAuthority(person: Pick<Person, 'role'> | undefined): TimesheetAuthority {
  const manager = isManager(person);
  return {
    role: person?.role ?? 'Unknown role',
    managerApprovalRequired: !manager,
    payrollMayApprove: manager,
    payrollMayRequestManagerReview: !manager,
  };
}

/** A short explanation shown beside a pending timesheet. */
export function authorityNote(authority: TimesheetAuthority): string {
  if (authority.payrollMayApprove) {
    return 'Payroll approves these timesheets.';
  }
  return 'Manager approval required.';
}
