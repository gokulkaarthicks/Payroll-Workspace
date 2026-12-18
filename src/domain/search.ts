import type { PayPeriod, Payment, PayrollSnapshot, Person, Timesheet } from '../types.ts';
import { buildAttentionQueue, buildPeriodSummaries } from './attention.ts';
import { datePart, formatDay, formatDayRange, formatMonthDay } from './dates.ts';
import { indexBoard } from './indexes.ts';
import { personPeriodHref } from './caseLink.ts';
import { getPersonPeriods } from './payroll.ts';
import type { PeriodSummary } from './periodStatus.ts';

export type SearchPeriodLink = {
  period: PayPeriod;
  calendarName: string;
  href: string;
};

export type SearchShift = SearchPeriodLink & {
  timesheet: Timesheet;
};

export type PersonSearchResult = {
  person: Person;
  recentPeriods: SearchPeriodLink[];
  matchingShifts: SearchShift[];
  preferredPeriod: PayPeriod | undefined;
  href: string;
};

export type PeriodSearchResult = {
  summary: PeriodSummary;
  calendarName: string;
  paymentLabel: string;
  href: string;
};

export type PaymentSearchResult = SearchPeriodLink & {
  payment: Payment;
  person: Person;
};

export type GlobalPayrollSearchResults = {
  people: PersonSearchResult[];
  periods: PeriodSearchResult[];
  payments: PaymentSearchResult[];
};

type SearchDate = { month: number; day: number; throughDay: number; year?: number };

const MONTHS: Record<string, number> = {
  january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4,
  may: 5, june: 6, jun: 6, july: 7, jul: 7, august: 8, aug: 8,
  september: 9, sept: 9, sep: 9, october: 10, oct: 10, november: 11, nov: 11,
  december: 12, dec: 12,
};
const MONTH_PATTERN = Object.keys(MONTHS).join('|');

function normalize(value: string): string {
  return value.toLowerCase().replace(/[\u2013\u2014]/g, '-').replace(/,/g, ' ').trim();
}

function fullYear(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const year = Number(value);
  return year < 100 ? 2000 + year : year;
}

function parseQuery(query: string): { terms: string[]; date: SearchDate | undefined } {
  let text = normalize(query);
  let date: SearchDate | undefined;
  const iso = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  const monthFirst = text.match(new RegExp(
    `\\b(${MONTH_PATTERN})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*(?:-|to)\\s*(\\d{1,2})(?:st|nd|rd|th)?)?(?:\\s+(\\d{4}))?\\b`,
  ));
  const dayFirst = text.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_PATTERN})(?:\\s+(\\d{4}))?\\b`));
  const slash = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);

  if (iso) {
    date = { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]), throughDay: Number(iso[3]) };
    text = text.replace(iso[0], ' ');
  } else if (monthFirst) {
    date = {
      month: MONTHS[monthFirst[1]!]!,
      day: Number(monthFirst[2]),
      throughDay: Number(monthFirst[3] ?? monthFirst[2]),
      year: monthFirst[4] ? Number(monthFirst[4]) : undefined,
    };
    text = text.replace(monthFirst[0], ' ');
  } else if (dayFirst) {
    date = {
      month: MONTHS[dayFirst[2]!]!,
      day: Number(dayFirst[1]),
      throughDay: Number(dayFirst[1]),
      year: dayFirst[3] ? Number(dayFirst[3]) : undefined,
    };
    text = text.replace(dayFirst[0], ' ');
  } else if (slash) {
    date = {
      month: Number(slash[1]),
      day: Number(slash[2]),
      throughDay: Number(slash[2]),
      year: fullYear(slash[3]),
    };
    text = text.replace(slash[0], ' ');
  }

  return { terms: text.split(/\s+/).filter(Boolean), date };
}

function matchesDate(date: SearchDate | undefined, from: string, through: string): boolean {
  if (!date) return true;
  const start = datePart(from);
  const end = datePart(through);
  const firstYear = date.year ?? Number(start.slice(0, 4));
  const lastYear = date.year ?? Number(end.slice(0, 4));
  const month = String(date.month).padStart(2, '0');
  const day = String(date.day).padStart(2, '0');
  const throughDay = String(date.throughDay).padStart(2, '0');
  if (date.month < 1 || date.month > 12 || date.day < 1 || date.throughDay < date.day || date.throughDay > 31) return false;

  for (let year = firstYear; year <= lastYear; year++) {
    if (date.throughDay > new Date(Date.UTC(year, date.month, 0)).getUTCDate()) continue;
    const queryFrom = `${year}-${month}-${day}`;
    const queryThrough = `${year}-${month}-${throughDay}`;
    if (start <= queryThrough && end >= queryFrom) return true;
  }
  return false;
}

function matchesTerms(terms: string[], fields: string[]): boolean {
  const haystack = normalize(fields.join(' '));
  return terms.every((term) => haystack.includes(term));
}

function personFields(person: Person): string[] {
  return [person.name, person.role, person.site];
}

function periodFields(period: PayPeriod, calendarName: string): string[] {
  return [
    calendarName, period.calendarId, period.id, period.workFrom, period.workThrough, period.payDate,
    formatDayRange(period.workFrom, period.workThrough),
    formatDay(period.workFrom), formatDay(period.workThrough), formatDay(period.payDate),
    formatMonthDay(period.workFrom), formatMonthDay(period.workThrough), formatMonthDay(period.payDate),
  ];
}

function shiftMatchesDate(shift: Timesheet, date: SearchDate): boolean {
  return matchesDate(date, shift.planned.start, shift.planned.end) ||
    (shift.clock.in !== null && matchesDate(date, shift.clock.in, shift.clock.out ?? shift.clock.in)) ||
    (shift.clock.out !== null && matchesDate(date, shift.clock.out, shift.clock.out)) ||
    (shift.approval?.status === 'approved' && matchesDate(date, shift.approval.start, shift.approval.end));
}

function periodPaymentLabel(summary: PeriodSummary): string {
  if (summary.calculatedCount === 0) return 'Calculation pending';
  if (summary.unpaidCount === summary.calculatedCount) return 'Unpaid';
  if (summary.paidCount === summary.calculatedCount) return 'Paid';
  if (summary.mismatchCount > 0) return 'Payment differences';
  return 'Mixed payments';
}

export function searchPayroll(snapshot: PayrollSnapshot, query: string): GlobalPayrollSearchResults {
  if (!query.trim()) return { people: [], periods: [], payments: [] };

  const { terms, date } = parseQuery(query);
  const index = indexBoard(snapshot);
  const summaries = buildPeriodSummaries(snapshot, index);
  const calendarNames = new Map(snapshot.calendars.map((calendar) => [calendar.id, calendar.name]));
  const calendarName = (period: PayPeriod) => calendarNames.get(period.calendarId) ?? period.calendarId;
  const attention = buildAttentionQueue(snapshot, index, summaries);
  const shiftPriority = new Map(attention.flatMap((item, position) =>
    item.timesheetId ? [[item.timesheetId, position] as const] : [],
  ));
  const shiftsByPerson = new Map<string, SearchShift[]>();

  if (date) {
    for (const timesheet of snapshot.timesheets) {
      const person = index.peopleById.get(timesheet.personId);
      const period = index.periodsById.get(timesheet.periodId);
      if (!person || !period || !shiftMatchesDate(timesheet, date)) continue;
      const name = calendarName(period);
      if (!matchesTerms(terms, [...personFields(person), ...periodFields(period, name), timesheet.site])) continue;
      const shifts = shiftsByPerson.get(person.id) ?? [];
      shifts.push({
        timesheet, period, calendarName: name,
        href: personPeriodHref(person.id, period.id, { kind: 'timesheet', id: timesheet.id }),
      });
      shiftsByPerson.set(person.id, shifts);
    }
  }

  const people: PersonSearchResult[] = [];
  for (const person of snapshot.people) {
    const directMatch = terms.length > 0 && matchesTerms(terms, personFields(person));
    const matchingShifts = shiftsByPerson.get(person.id) ?? [];
    const periods = getPersonPeriods(snapshot, person.id);
    const matchingPeriods = date
      ? periods.filter((period) => matchesDate(date, period.workFrom, period.workThrough))
      : [];

    // A date search lists people who worked a shift on that date. A person named by role/site
    // (or name) also stays when their pay period covers the date, even without a shift.
    if (!directMatch && matchingShifts.length === 0) continue;
    if (date && directMatch && matchingShifts.length === 0 && matchingPeriods.length === 0) continue;

    matchingShifts.sort((a, b) =>
      (shiftPriority.get(a.timesheet.id) ?? Number.MAX_SAFE_INTEGER) -
      (shiftPriority.get(b.timesheet.id) ?? Number.MAX_SAFE_INTEGER) ||
      b.timesheet.planned.start.localeCompare(a.timesheet.planned.start) ||
      a.timesheet.id.localeCompare(b.timesheet.id),
    );

    const started = periods.filter((period) => period.workFrom <= datePart(snapshot.company.now));
    const recent = (started.length ? started : [...periods].reverse()).slice(0, 4);
    const preferredAttention = attention.find((item) =>
      item.personId === person.id && (!date || matchingPeriods.some((period) => period.id === item.periodId)),
    );
    const matchingShift = matchingShifts[0];
    const preferredPeriod = matchingShift?.period ?? preferredAttention?.period ?? matchingPeriods[0] ?? recent[0];
    const href = matchingShift?.href ?? (preferredPeriod
      ? personPeriodHref(person.id, preferredPeriod.id)
      : `#/people/${encodeURIComponent(person.id)}`);
    if (preferredPeriod && !recent.some((period) => period.id === preferredPeriod.id)) {
      recent.unshift(preferredPeriod);
    }
    people.push({
      person, preferredPeriod, href, matchingShifts,
      recentPeriods: recent.map((period) => ({
        period, calendarName: calendarName(period), href: personPeriodHref(person.id, period.id),
      })),
    });
  }
  people.sort((a, b) => {
    const aPriority = shiftPriority.get(a.matchingShifts[0]?.timesheet.id ?? '') ?? Number.MAX_SAFE_INTEGER;
    const bPriority = shiftPriority.get(b.matchingShifts[0]?.timesheet.id ?? '') ?? Number.MAX_SAFE_INTEGER;
    return aPriority - bPriority || a.person.name.localeCompare(b.person.name);
  });

  const periods = summaries
    .filter(({ period }) => matchesTerms(terms, periodFields(period, calendarName(period))) &&
      (matchesDate(date, period.workFrom, period.workThrough) || matchesDate(date, period.payDate, period.payDate)))
    .sort((a, b) => b.period.workFrom.localeCompare(a.period.workFrom))
    .map((summary) => ({
      summary, calendarName: calendarName(summary.period), paymentLabel: periodPaymentLabel(summary),
      href: `#/periods/${encodeURIComponent(summary.period.id)}`,
    }));

  const payments: PaymentSearchResult[] = [];
  for (const payment of snapshot.payments) {
    const person = index.peopleById.get(payment.personId);
    const period = index.periodsById.get(payment.periodId);
    if (!person || !period) continue;
    const name = calendarName(period);
    if (!matchesTerms(terms, [payment.id, ...personFields(person), ...periodFields(period, name)])) continue;
    if (!matchesDate(date, period.workFrom, period.workThrough) && !matchesDate(date, payment.paidOn, payment.paidOn)) continue;
    payments.push({
      payment, person, period, calendarName: name,
      href: personPeriodHref(person.id, period.id, { kind: 'payment', id: payment.id }),
    });
  }
  payments.sort((a, b) => b.payment.paidOn.localeCompare(a.payment.paidOn) || a.payment.id.localeCompare(b.payment.id));

  return { people, periods, payments };
}
