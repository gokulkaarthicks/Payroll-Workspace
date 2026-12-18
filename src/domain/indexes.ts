import type { GrossPay, Payment, PayrollSnapshot, PayPeriod, Person, Timesheet } from '../types.ts';

export type PayrollIndex = {
  peopleById: Map<string, Person>;
  periodsById: Map<string, PayPeriod>;
  timesheetsById: Map<string, Timesheet>;
  timesheetsByPeriod: Map<string, Timesheet[]>;
  timesheetsByPersonPeriod: Map<string, Timesheet[]>;
  grossByKey: Map<string, GrossPay>;
  paymentsByKey: Map<string, Payment[]>;
  grossByPeriod: Map<string, GrossPay[]>;
  paymentsByPeriod: Map<string, Payment[]>;
};

export function personPeriodKey(personId: string, periodId: string): string {
  return `${personId}::${periodId}`;
}

/** Bucket items by a derived key, preserving input order within each bucket. */
export function groupBy<T>(items: Iterable<T>, keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const list = groups.get(key);
    if (list) list.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

export function indexBoard(board: PayrollSnapshot): PayrollIndex {
  const grossByKey = new Map<string, GrossPay>();
  for (const gross of board.grossPay) {
    grossByKey.set(personPeriodKey(gross.personId, gross.periodId), gross);
  }

  return {
    peopleById: new Map(board.people.map((person) => [person.id, person])),
    periodsById: new Map(board.periods.map((period) => [period.id, period])),
    timesheetsById: new Map(board.timesheets.map((timesheet) => [timesheet.id, timesheet])),
    timesheetsByPeriod: groupBy(board.timesheets, (timesheet) => timesheet.periodId),
    timesheetsByPersonPeriod: groupBy(board.timesheets, (timesheet) =>
      personPeriodKey(timesheet.personId, timesheet.periodId)),
    grossByKey,
    paymentsByKey: groupBy(board.payments, (payment) =>
      personPeriodKey(payment.personId, payment.periodId)),
    grossByPeriod: groupBy(board.grossPay, (gross) => gross.periodId),
    paymentsByPeriod: groupBy(board.payments, (payment) => payment.periodId),
  };
}
