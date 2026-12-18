import type { PayCalendar, PayrollSnapshot, PayPeriod } from '../types.ts';
import { datePart, formatDay, isOvernight, timePart } from './dates.ts';
import { personPeriodKey, type PayrollIndex } from './indexes.ts';
import { formatMoney } from './money.ts';
import { summarizePayments, type PaymentState } from './payments.ts';
import { isEndedUnresolvedShift, summarizePeriod, type PeriodSummary } from './periodStatus.ts';

export type AttentionItem = {
  id: string;
  rank: 1 | 2 | 3 | 4 | 5;
  periodId: string;
  payDate: string;
  period: PayPeriod;
  calendarName: string;
  grossCents: number | null;
  paymentState: PaymentState | 'mixed' | null;
  personId?: string;
  timesheetId?: string;
  tone: 'overdue' | 'mismatch' | 'review' | 'upcoming-pay';
  title: string;
  why: string;
  href: string;
  actionLabel: string;
};

export type AttentionFilter = 'all' | AttentionItem['tone'];

/** Filter the already-ranked queue without reordering its items. */
export function getAttentionGroups(items: AttentionItem[]): Record<AttentionFilter, AttentionItem[]> {
  const groups: Record<AttentionFilter, AttentionItem[]> = {
    all: items,
    overdue: [],
    mismatch: [],
    review: [],
    'upcoming-pay': [],
  };
  for (const item of items) groups[item.tone].push(item);
  return groups;
}

export type CalendarColumn = {
  calendar: PayCalendar;
  periods: PeriodSummary[];
};

export function buildPeriodSummaries(board: PayrollSnapshot, index: PayrollIndex): PeriodSummary[] {
  return board.periods.map((period) =>
    summarizePeriod(
      period,
      board.company.now,
      index.timesheetsByPeriod.get(period.id) ?? [],
      index.grossByPeriod.get(period.id) ?? [],
      index.paymentsByPeriod.get(period.id) ?? [],
    ),
  );
}

export function buildCalendarColumns(
  board: PayrollSnapshot,
  summaries: PeriodSummary[],
): CalendarColumn[] {
  return board.calendars.map((calendar) => ({
    calendar,
    periods: summaries
      .filter((summary) => summary.period.calendarId === calendar.id)
      .sort((a, b) => a.period.workFrom.localeCompare(b.period.workFrom)),
  }));
}

// Surface open clocks during the final 12 hours of their scheduled shift.
const CLOCK_CLOSURE_WINDOW_MS = 12 * 60 * 60 * 1000;

export function buildAttentionQueue(
  board: PayrollSnapshot,
  index: PayrollIndex,
  summaries: PeriodSummary[],
): AttentionItem[] {
  const items: AttentionItem[] = [];
  const now = board.company.now;
  const today = datePart(now);
  const calendarName = new Map(board.calendars.map((calendar) => [calendar.id, calendar.name]));

  for (const summary of summaries) {
    const { id: periodId, payDate } = summary.period;
    const context = {
      periodId,
      payDate,
      period: summary.period,
      calendarName: calendarName.get(summary.period.calendarId) ?? summary.period.calendarId,
    };
    const grossRecords = index.grossByPeriod.get(periodId) ?? [];
    const paySummaries = grossRecords.map((gross) => ({
      gross,
      payment: summarizePayments(gross, index.paymentsByKey.get(personPeriodKey(gross.personId, periodId)) ?? []),
    }));

    if (summary.payState === 'overdue') {
      const unpaid = paySummaries.filter(({ payment }) => payment.status === 'unpaid');
      const soleUnpaid = unpaid.length === 1 ? unpaid[0]?.gross : undefined;
      const unpaidPerson = soleUnpaid && index.peopleById.get(soleUnpaid.personId);
      items.push({
        ...context,
        id: `overdue-${periodId}`,
        rank: 1,
        personId: soleUnpaid?.personId,
        grossCents: unpaid.reduce((sum, { gross }) => sum + gross.grossCents, 0),
        paymentState: 'unpaid',
        tone: 'overdue',
        title: unpaidPerson ? `${unpaidPerson.name}: missing payment` : `${unpaid.length} unpaid people`,
        actionLabel: soleUnpaid ? 'Review pay' : 'Review period',
        why: soleUnpaid
          ? `Pay date passed. ${formatMoney(soleUnpaid.grossCents)} calculated, $0.00 paid.`
          : `Pay date passed. ${unpaid.length} people with calculated pay and $0.00 sent.`,
        href: soleUnpaid
          ? `#/people/${encodeURIComponent(soleUnpaid.personId)}/periods/${encodeURIComponent(periodId)}`
          : `#/periods/${encodeURIComponent(periodId)}`,
      });
    }

    for (const { gross, payment } of paySummaries) {
      if (payment.status !== 'partially-paid' && payment.status !== 'overpaid') continue;
      const person = index.peopleById.get(gross.personId);
      const delta = payment.differenceCents;
      if (delta === null) continue;
      items.push({
        ...context,
        id: `mismatch-${gross.personId}-${periodId}`,
        rank: 3,
        personId: gross.personId,
        grossCents: gross.grossCents,
        paymentState: payment.status,
        tone: 'mismatch',
        actionLabel: 'Compare payment',
        title: `${person?.name ?? gross.personId}: ${formatMoney(Math.abs(delta))} ${delta < 0 ? 'short' : 'overpaid'}`,
        why: `Calculated ${formatMoney(gross.grossCents)}; ${payment.payments.length} payment ${payment.payments.length === 1 ? 'record totals ' : 'records total '}${formatMoney(payment.paidCents)}.`,
        href: `#/people/${encodeURIComponent(gross.personId)}/periods/${encodeURIComponent(periodId)}`,
      });
    }

    const unresolved = (index.timesheetsByPeriod.get(periodId) ?? [])
      .filter((timesheet) => isEndedUnresolvedShift(timesheet, now));
    if (payDate >= today && summary.lifecycle !== 'upcoming' && unresolved.length > 0) {
      const paymentStates = new Set(paySummaries.map(({ payment }) => payment.status));
      const paymentState = paymentStates.size > 1 ? 'mixed' : paySummaries[0]?.payment.status ?? null;
      items.push({
        ...context,
        id: `ready-${periodId}`,
        rank: 4,
        grossCents: summary.calculatedCount > 0 ? summary.grossCents : null,
        paymentState,
        tone: 'upcoming-pay',
        actionLabel: 'Open period',
        title: `${unresolved.length} unresolved ${unresolved.length === 1 ? 'shift' : 'shifts'} before payday`,
        why: `Pay date ${formatDay(payDate)}. ${unresolved.length} ${unresolved.length === 1 ? 'shift needs' : 'shifts need'} action before payment.`,
        href: `#/periods/${encodeURIComponent(periodId)}`,
      });
    }
  }

  for (const timesheet of board.timesheets) {
    const person = index.peopleById.get(timesheet.personId);
    const period = index.periodsById.get(timesheet.periodId);
    if (!person || !period) continue;
    const key = personPeriodKey(person.id, period.id);
    const gross = index.grossByKey.get(key);
    const payment = summarizePayments(gross, index.paymentsByKey.get(key) ?? []);
    const context = {
      periodId: period.id,
      payDate: period.payDate,
      period,
      calendarName: calendarName.get(period.calendarId) ?? period.calendarId,
      grossCents: gross?.grossCents ?? null,
      paymentState: payment.status,
      personId: person.id,
      timesheetId: timesheet.id,
      href: `#/people/${encodeURIComponent(person.id)}/periods/${encodeURIComponent(period.id)}`,
    };

    if (isEndedUnresolvedShift(timesheet, now)) {
      const incomplete = !timesheet.clock.in || !timesheet.clock.out;
      const overnight = isOvernight(timesheet.planned.start, timesheet.planned.end);
      const shift = overnight ? 'overnight shift' : 'shift';
      let problem = 'Recalculation needed';
      let reason = 'Shift updated; calculation is stale.';
      if (timesheet.approval === null) {
        problem = `Unapproved ${shift}`;
        reason = 'Shift ended unapproved.';
      }
      if (incomplete) {
        const missing = !timesheet.clock.in && !timesheet.clock.out
          ? 'Clock-in and clock-out'
          : !timesheet.clock.in ? 'Clock-in' : 'Clock-out';
        reason = `${missing} missing; timesheet incomplete.`;
        if (timesheet.approval !== null) problem = 'Incomplete clock';
      }
      items.push({
        ...context,
        id: `sheet-${timesheet.id}`,
        rank: 2,
        tone: 'review',
        title: `${person.name}: ${problem.toLowerCase()}`,
        actionLabel: 'Open shift',
        why: `${formatDay(timesheet.planned.start)} ${timePart(timesheet.planned.start)}-${timePart(timesheet.planned.end)} at ${timesheet.site}. ${reason}`,
      });
    } else if (
      timesheet.approval === null &&
      timesheet.clock.in !== null && timesheet.clock.in <= now &&
      timesheet.clock.out === null && timesheet.planned.end > now &&
      // Compare the local wall-clock values without depending on the host time zone.
      Date.parse(`${timesheet.planned.end}Z`) - Date.parse(`${now}Z`) <= CLOCK_CLOSURE_WINDOW_MS
    ) {
      items.push({
        ...context,
        id: `clock-${timesheet.id}`,
        rank: 5,
        tone: 'review',
        title: `${person.name}: clock in progress`,
        actionLabel: 'Open shift',
        why: `Scheduled end ${formatDay(timesheet.planned.end)} ${timePart(timesheet.planned.end)}; clock-out pending.`,
      });
    }
  }

  return items.sort((a, b) =>
    a.rank - b.rank ||
    a.payDate.localeCompare(b.payDate) ||
    a.period.workFrom.localeCompare(b.period.workFrom) ||
    a.id.localeCompare(b.id),
  );
}
