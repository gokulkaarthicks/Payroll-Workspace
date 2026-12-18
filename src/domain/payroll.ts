import type {
  GrossPay,
  PayCalendar,
  PayLine,
  Payment,
  PayrollSnapshot,
  PayPeriod,
  Person,
  Timesheet,
} from '../types.ts';
import {
  buildAttentionQueue,
  buildPeriodSummaries,
  type AttentionItem,
} from './attention.ts';
import { formatDay, formatDayRange } from './dates.ts';
import { indexBoard, personPeriodKey } from './indexes.ts';
import type { PeriodSummary } from './periodStatus.ts';
import { summarizePayments, type PaymentSummary } from './payments.ts';

export type { PaymentState, PaymentSummary } from './payments.ts';

export type PersonPeriodCase = {
  person: Person;
  period: PayPeriod;
  calendar: PayCalendar | undefined;
  timesheets: Timesheet[];
  grossPay: GrossPay | undefined;
  payments: Payment[];
  paymentSummary: PaymentSummary;
  differenceCents: number | null;
};

export type PayrollSearchResults = {
  people: Person[];
  periods: PayPeriod[];
};

export function getPeriodSummaries(snapshot: PayrollSnapshot): PeriodSummary[] {
  return buildPeriodSummaries(snapshot, indexBoard(snapshot));
}

export function getAttentionItems(snapshot: PayrollSnapshot): AttentionItem[] {
  const index = indexBoard(snapshot);
  const summaries = buildPeriodSummaries(snapshot, index);
  return buildAttentionQueue(snapshot, index, summaries);
}

/** Include recorded work and periods covered by the person's historical contracts. */
export function getPersonPeriods(snapshot: PayrollSnapshot, personId: string): PayPeriod[] {
  const person = snapshot.people.find((item) => item.id === personId);
  if (!person) return [];

  const recordedPeriodIds = new Set(
    [...snapshot.timesheets, ...snapshot.grossPay, ...snapshot.payments]
      .filter((record) => record.personId === personId)
      .map((record) => record.periodId),
  );

  return snapshot.periods.filter((period) =>
    recordedPeriodIds.has(period.id) || person.contracts.some((contract) =>
      contract.calendar === period.calendarId &&
      contract.from <= period.workThrough &&
      (contract.to === null || contract.to >= period.workFrom),
    ),
  ).sort((a, b) => b.workFrom.localeCompare(a.workFrom));
}

export function getPaymentSummary(
  snapshot: PayrollSnapshot,
  personId: string,
  periodId: string,
): PaymentSummary {
  const matches = (record: { personId: string; periodId: string }) =>
    record.personId === personId && record.periodId === periodId;
  return summarizePayments(snapshot.grossPay.find(matches), snapshot.payments.filter(matches));
}

export function getPersonPeriodCase(
  snapshot: PayrollSnapshot,
  personId: string,
  periodId: string,
): PersonPeriodCase | undefined {
  const index = indexBoard(snapshot);
  const person = index.peopleById.get(personId);
  const period = index.periodsById.get(periodId);
  if (!person || !period) return undefined;

  const key = personPeriodKey(personId, periodId);
  const grossPay = index.grossByKey.get(key);
  const paymentSummary = summarizePayments(grossPay, index.paymentsByKey.get(key) ?? []);
  const timesheets = [...(index.timesheetsByPersonPeriod.get(key) ?? [])]
    .sort((a, b) => a.planned.start.localeCompare(b.planned.start));

  return {
    person,
    period,
    calendar: snapshot.calendars.find((calendar) => calendar.id === period.calendarId),
    timesheets,
    grossPay,
    payments: paymentSummary.payments,
    paymentSummary,
    differenceCents: paymentSummary.differenceCents,
  };
}

/** Return the stored calculation line linked to a shift, when one exists. */
export function getTimesheetPayLine(
  snapshot: PayrollSnapshot,
  timesheetId: string,
): Exclude<PayLine, { kind: 'salary' }> | undefined {
  for (const grossPay of snapshot.grossPay) {
    for (const line of grossPay.lines) {
      if (line.kind !== 'salary' && line.timesheetId === timesheetId) return line;
    }
  }
  return undefined;
}

/** Negative cents indicate a shortfall; null indicates an unavailable comparison. */
export function getPaymentDifference(
  snapshot: PayrollSnapshot,
  personId: string,
  periodId: string,
): number | null {
  return getPaymentSummary(snapshot, personId, periodId).differenceCents;
}

export function searchPeopleAndPeriods(snapshot: PayrollSnapshot, query: string): PayrollSearchResults {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (fields: string[]) => {
    const text = fields.join(' ').toLowerCase();
    return terms.every((term) => text.includes(term));
  };
  const calendarNames = new Map(snapshot.calendars.map((calendar) => [calendar.id, calendar.name]));

  return {
    people: snapshot.people.filter((person) => matches([person.id, person.name, person.role, person.site])),
    periods: snapshot.periods.filter((period) => matches([
      period.id,
      period.calendarId,
      calendarNames.get(period.calendarId) ?? '',
      period.workFrom,
      period.workThrough,
      period.payDate,
      formatDayRange(period.workFrom, period.workThrough),
      formatDay(period.workFrom),
      formatDay(period.workThrough),
      formatDay(period.payDate),
    ])),
  };
}
