import type { GrossPay, PayPeriod, Payment, Timesheet } from '../types.ts';
import { datePart } from './dates.ts';
import { groupBy } from './indexes.ts';
import { summarizePayments } from './payments.ts';

export type PeriodLifecycle = 'past' | 'open' | 'upcoming';

export type PeriodPayState =
  | 'upcoming'
  | 'in-progress'
  | 'ended'
  | 'calculated'
  | 'needs-attention'
  | 'overdue'
  | 'paid';

export type PeriodLifecycleState = Exclude<PeriodPayState, 'needs-attention' | 'overdue'>;

export type PeriodSummary = {
  period: PayPeriod;
  lifecycle: PeriodLifecycle;
  payState: PeriodPayState;
  timesheetCount: number;
  pendingReview: number;
  rejected: number;
  missingClock: number;
  needsAttention: boolean;
  calculatedCount: number;
  paidCount: number;
  mismatchCount: number;
  unpaidCount: number;
  grossCents: number;
  paidCents: number;
};

export function periodLifecycle(period: PayPeriod, now: string): PeriodLifecycle {
  const today = datePart(now);
  if (period.workFrom > today) return 'upcoming';
  if (period.workThrough >= today) return 'open';
  return 'past';
}

/** The work and payment lifecycle, independent of any attention flag. */
export function getPeriodLifecycleState(
  summary: Pick<PeriodSummary, 'lifecycle' | 'calculatedCount' | 'paidCount'>,
): PeriodLifecycleState {
  if (summary.lifecycle === 'upcoming') return 'upcoming';
  if (summary.lifecycle === 'open') return 'in-progress';
  if (summary.calculatedCount === 0) return 'ended';
  return summary.paidCount === summary.calculatedCount ? 'paid' : 'calculated';
}

export function isEndedUnresolvedShift(timesheet: Timesheet, now: string): boolean {
  return timesheet.approval?.status !== 'rejected' &&
    (timesheet.clock.out ?? timesheet.planned.end) <= now &&
    (timesheet.approval === null || !timesheet.clock.in || !timesheet.clock.out ||
      timesheet.needsRecalculation === true);
}

export function summarizePeriod(
  period: PayPeriod,
  now: string,
  timesheets: Timesheet[],
  grossPay: GrossPay[],
  payments: Payment[],
): PeriodSummary {
  const lifecycle = periodLifecycle(period, now);
  const pendingReview = timesheets.filter((item) => item.approval === null).length;
  const rejected = timesheets.filter((item) => item.approval?.status === 'rejected').length;
  const missingClock = timesheets.filter(
    (item) => item.approval?.status !== 'rejected' && (!item.clock.in || !item.clock.out),
  ).length;
  const grossCents = grossPay.reduce((sum, gross) => sum + gross.grossCents, 0);
  const paidCents = payments.reduce((sum, payment) => sum + payment.amountCents, 0);
  const paymentsByPerson = groupBy(payments, (payment) => payment.personId);

  let mismatchCount = 0;
  let unpaidCount = 0;
  let paidCount = 0;
  for (const gross of grossPay) {
    const { status } = summarizePayments(gross, paymentsByPerson.get(gross.personId) ?? []);
    if (status === 'unpaid') unpaidCount++;
    else if (status === 'paid') paidCount++;
    else mismatchCount++;
  }

  const unresolved = timesheets.some((item) => isEndedUnresolvedShift(item, now));
  const overdue = unpaidCount > 0 && period.payDate < datePart(now);
  const needsAttention = unresolved || overdue || mismatchCount > 0;
  let payState: PeriodPayState = 'ended';
  if (lifecycle === 'upcoming') payState = 'upcoming';
  else if (lifecycle === 'open') payState = 'in-progress';
  else if (overdue) payState = 'overdue';
  else if (needsAttention) payState = 'needs-attention';
  else if (grossPay.length > 0) payState = unpaidCount > 0 ? 'calculated' : 'paid';

  return {
    period,
    lifecycle,
    payState,
    timesheetCount: timesheets.length,
    pendingReview,
    rejected,
    missingClock,
    needsAttention,
    calculatedCount: grossPay.length,
    paidCount,
    mismatchCount,
    unpaidCount,
    grossCents,
    paidCents,
  };
}

export function payStateLabel(state: PeriodPayState): string {
  switch (state) {
    case 'upcoming': return 'Upcoming';
    case 'in-progress': return 'In progress';
    case 'ended': return 'Ended';
    case 'calculated': return 'Calculated';
    case 'needs-attention': return 'Needs attention';
    case 'overdue': return 'Overdue';
    case 'paid': return 'Paid';
  }
}
