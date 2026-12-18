import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readPayrollSnapshot } from '../data.ts';
import { buildCalendarColumns, getAttentionGroups } from './attention.ts';
import { filterCalendarLanes, getCalendarLanes } from './calendarBoard.ts';
import { formatFullDate, formatSnapshotAsOf } from './dates.ts';
import type { PayrollSnapshot, PayPeriod, Timesheet } from '../types.ts';
import {
  getAttentionItems,
  getPaymentDifference,
  getPaymentSummary,
  getPeriodSummaries,
  getPersonPeriodCase,
  getPersonPeriods,
  getTimesheetPayLine,
  searchPeopleAndPeriods,
} from './payroll.ts';

function period(id: string, workFrom: string, workThrough: string, payDate: string): PayPeriod {
  return { id, calendarId: 'weekly', workFrom, workThrough, payDate };
}

function sheet(id: string, periodId: string, start: string, end: string, out: string | null): Timesheet {
  return {
    id, periodId, personId: 'person-1', site: 'North Site',
    planned: { start, end }, clock: { in: start, out }, approval: null, history: [],
  };
}

function fixture(): PayrollSnapshot {
  return {
    company: { name: 'Test company', now: '2027-03-08T09:00' },
    calendars: [
      { id: 'weekly', name: 'Weekly', rule: '' },
      { id: 'twice-a-month', name: 'Twice a month', rule: '' },
    ],
    people: [
      {
        id: 'person-1', name: 'Alex Example', role: 'Nurse', site: 'North Site',
        contracts: [
          { from: '2027-01-01', to: '2027-03-07', calendar: 'weekly', pay: { type: 'hourly', rate: 30 } },
          { from: '2027-03-08', to: null, calendar: 'twice-a-month', pay: { type: 'salary', monthly: 5000 } },
        ],
      },
      { id: 'person-2', name: 'Jordan Example', role: 'Manager', site: 'South Site', contracts: [] },
    ],
    periods: [
      period('later-overdue', '2027-02-15', '2027-02-21', '2027-03-05'),
      period('earlier-overdue', '2027-02-01', '2027-02-07', '2027-02-12'),
      period('paid', '2027-02-08', '2027-02-14', '2027-02-19'),
      period('awaiting', '2027-03-01', '2027-03-07', '2027-03-12'),
      period('due-today', '2027-02-22', '2027-02-28', '2027-03-08'),
      { ...period('current', '2027-03-01', '2027-03-15', '2027-03-19'), calendarId: 'twice-a-month' },
      { ...period('future', '2027-03-16', '2027-03-31', '2027-04-05'), calendarId: 'twice-a-month' },
      period('uncalculated', '2027-01-25', '2027-01-31', '2027-02-05'),
      period('unrelated-future', '2027-03-08', '2027-03-14', '2027-03-19'),
    ],
    timesheets: [
      sheet('completed-current', 'current', '2027-03-07T22:00', '2027-03-08T06:00', null),
      sheet('completed-awaiting', 'awaiting', '2027-03-07T14:00', '2027-03-07T22:00', '2027-03-07T22:00'),
      sheet('completed-paid', 'paid', '2027-02-10T06:00', '2027-02-10T14:00', '2027-02-10T14:00'),
      sheet('ongoing', 'current', '2027-03-08T06:00', '2027-03-08T14:00', null),
      sheet('future-shift', 'future', '2027-03-16T07:00', '2027-03-16T15:00', null),
      {
        ...sheet('rejected', 'paid', '2027-02-10T06:00', '2027-02-10T14:00', null),
        approval: { status: 'rejected', by: 'Manager', at: '2027-02-11T09:00', note: 'No show' },
      },
    ],
    grossPay: [
      { personId: 'person-1', periodId: 'later-overdue', grossCents: 9999, lines: [] },
      { personId: 'person-1', periodId: 'earlier-overdue', grossCents: 5000, lines: [] },
      { personId: 'person-2', periodId: 'earlier-overdue', grossCents: 4000, lines: [] },
      { personId: 'person-1', periodId: 'paid', grossCents: 2500, lines: [
        { kind: 'per-shift', timesheetId: 'completed-paid', amountCents: 2500 },
      ] },
      { personId: 'person-1', periodId: 'awaiting', grossCents: 10000, lines: [] },
      { personId: 'person-1', periodId: 'due-today', grossCents: 12345, lines: [] },
    ],
    payments: [
      { id: 'payment-1', personId: 'person-2', periodId: 'earlier-overdue', amountCents: 3900, paidOn: '2027-02-12' },
      { id: 'payment-2', personId: 'person-1', periodId: 'paid', amountCents: 2500, paidOn: '2027-02-19' },
    ],
  };
}

test('period summaries use company.now, supplied amounts and per-person payment matches', () => {
  const snapshot = fixture();
  const summaries = getPeriodSummaries(snapshot);
  const byId = new Map(summaries.map((summary) => [summary.period.id, summary]));
  assert.equal(byId.get('future')?.payState, 'upcoming');
  assert.equal(byId.get('current')?.payState, 'in-progress');
  assert.equal(byId.get('paid')?.payState, 'needs-attention');
  assert.equal(byId.get('paid')?.needsAttention, true);
  assert.equal(byId.get('current')?.pendingReview, 2);
  assert.equal(byId.get('uncalculated')?.payState, 'ended');
  assert.equal(byId.get('awaiting')?.payState, 'needs-attention');
  assert.equal(byId.get('due-today')?.payState, 'calculated');

  const overdue = byId.get('earlier-overdue');
  assert.equal(overdue?.payState, 'overdue');
  assert.equal(overdue?.grossCents, 9000);
  assert.equal(overdue?.paidCents, 3900);
  assert.equal(overdue?.unpaidCount, 1);
  assert.equal(overdue?.mismatchCount, 1);

  snapshot.company.now = '2027-03-09T00:00';
  assert.equal(getPeriodSummaries(snapshot).find((item) => item.period.id === 'due-today')?.payState, 'overdue');
  snapshot.payments.push({ id: 'payment-3', personId: 'person-1', periodId: 'earlier-overdue', amountCents: 5000, paidOn: '2027-03-09' });
  assert.equal(getPeriodSummaries(snapshot).find((item) => item.period.id === 'earlier-overdue')?.payState, 'needs-attention');
  snapshot.timesheets = snapshot.timesheets.filter((item) => item.id !== 'completed-paid');
  assert.equal(getPeriodSummaries(snapshot).find((item) => item.period.id === 'paid')?.payState, 'paid');
});

test('attention ranks five categories, then earliest pay date, excluding future and rejected shifts', () => {
  const snapshot = fixture();
  const items = getAttentionItems(snapshot);
  assert.deepEqual(items.map((item) => [item.rank, item.id]), [
    [1, 'overdue-earlier-overdue'],
    [1, 'overdue-later-overdue'],
    [2, 'sheet-completed-paid'],
    [2, 'sheet-completed-awaiting'],
    [2, 'sheet-completed-current'],
    [3, 'mismatch-person-2-earlier-overdue'],
    [4, 'ready-awaiting'],
    [4, 'ready-current'],
    [5, 'clock-ongoing'],
  ]);
});

test('person periods use historical contract overlap and retain periods with recorded payments', () => {
  const snapshot = fixture();
  assert.deepEqual(getPersonPeriods(snapshot, 'person-1').map((item) => item.id), [
    'future', 'awaiting', 'current', 'due-today', 'later-overdue', 'paid', 'earlier-overdue', 'uncalculated',
  ]);
  snapshot.payments.push({ id: 'payment-3', personId: 'person-1', periodId: 'unrelated-future', amountCents: 0, paidOn: '2027-03-08' });
  assert.equal(getPersonPeriods(snapshot, 'person-1').some((item) => item.id === 'unrelated-future'), true);
  assert.deepEqual(getPersonPeriods(snapshot, 'unknown'), []);
});

test('person-period cases, linked lines and differences come from supplied records', () => {
  const snapshot = readPayrollSnapshot();
  const payment = snapshot.payments.find((item) => snapshot.grossPay.some((gross) =>
    gross.personId === item.personId && gross.periodId === item.periodId && gross.grossCents !== item.amountCents,
  ));
  assert.ok(payment);
  const gross = snapshot.grossPay.find((item) => item.personId === payment.personId && item.periodId === payment.periodId);
  assert.ok(gross);

  const result = getPersonPeriodCase(snapshot, payment.personId, payment.periodId);
  assert.ok(result);
  assert.deepEqual(result.grossPay, gross);
  assert.deepEqual(result.payments, [payment]);
  assert.equal(result.differenceCents, payment.amountCents - gross.grossCents);
  assert.equal(getPaymentDifference(snapshot, payment.personId, payment.periodId), result.differenceCents);
  assert.equal(result.timesheets.every((item) => item.personId === payment.personId && item.periodId === payment.periodId), true);
  assert.deepEqual(result.timesheets.map((item) => item.planned.start), result.timesheets.map((item) => item.planned.start).sort());

  for (const line of snapshot.grossPay.flatMap((item) => item.lines)) {
    if (line.kind !== 'salary') assert.deepEqual(getTimesheetPayLine(snapshot, line.timesheetId), line);
  }
  assert.equal(getTimesheetPayLine(snapshot, 'unknown'), undefined);
  assert.equal(getPersonPeriodCase(snapshot, 'unknown', payment.periodId), undefined);
  assert.equal(getPaymentDifference(snapshot, 'unknown', payment.periodId), null);
  const supplied = fixture();
  assert.equal(getPaymentDifference(supplied, 'person-1', 'paid'), 0);
  assert.equal(getPaymentDifference(supplied, 'person-1', 'awaiting'), null);
  supplied.payments[1]!.amountCents = 3000;
  assert.equal(getPaymentDifference(supplied, 'person-1', 'paid'), 500);
});

test('search matches people and period data case-insensitively and selectors leave the snapshot unchanged', () => {
  const snapshot = fixture();
  const before = structuredClone(snapshot);
  assert.deepEqual(searchPeopleAndPeriods(snapshot, '  NORTH nurse  ').people.map((person) => person.id), ['person-1']);
  assert.deepEqual(searchPeopleAndPeriods(snapshot, 'weekly 2027-03-12').periods.map((item) => item.id), ['awaiting']);
  assert.deepEqual(searchPeopleAndPeriods(snapshot, 'twice a month 19 mar').periods.map((item) => item.id), ['current']);
  assert.deepEqual(searchPeopleAndPeriods(snapshot, 'no-such-record'), { people: [], periods: [] });
  assert.deepEqual(searchPeopleAndPeriods(snapshot, ''), { people: snapshot.people, periods: snapshot.periods });
  getPeriodSummaries(snapshot);
  getAttentionItems(snapshot);
  getPersonPeriods(snapshot, 'person-1');
  getPersonPeriodCase(snapshot, 'person-1', 'paid');
  getTimesheetPayLine(snapshot, 'completed-paid');
  getPaymentDifference(snapshot, 'person-1', 'paid');
  getPaymentSummary(snapshot, 'person-1', 'paid');
  assert.deepEqual(snapshot, before);
});

test('payment summaries aggregate every matching payment and classify zero, partial, equal and excess totals', () => {
  const snapshot = fixture();
  const personId = 'person-1';
  const periodId = 'awaiting';
  const summary = () => getPaymentSummary(snapshot, personId, periodId);
  assert.deepEqual(summary(), {
    payments: [], grossCents: 10000, paidCents: 0, status: 'unpaid', differenceCents: null,
  });

  const first = { id: 'split-1', personId, periodId, amountCents: 0, paidOn: '2027-03-08' };
  snapshot.payments.push(first);
  assert.equal(summary().status, 'unpaid');
  assert.equal(summary().differenceCents, -10000);
  first.amountCents = 4000;
  const second = { ...first, id: 'split-2', amountCents: 2500 };
  snapshot.payments.push(second, { ...first, id: 'unrelated', personId: 'person-2' });
  assert.equal(summary().status, 'partially-paid');
  assert.equal(summary().paidCents, 6500);
  assert.equal(summary().differenceCents, -3500);
  assert.deepEqual(summary().payments, [first, second]);
  const result = getPersonPeriodCase(snapshot, personId, periodId);
  assert.deepEqual(result?.paymentSummary, summary());
  assert.deepEqual(result?.payments, [first, second]);
  assert.equal(result?.differenceCents, -3500);
  assert.equal(getAttentionItems(snapshot).find((item) => item.id === 'mismatch-person-1-awaiting')?.rank, 3);

  second.amountCents = 6000;
  assert.equal(summary().status, 'paid');
  assert.equal(getPaymentDifference(snapshot, personId, periodId), 0);
  const periodSummary = () => getPeriodSummaries(snapshot).find((item) => item.period.id === periodId);
  assert.equal(periodSummary()?.paidCount, 1);
  assert.equal(periodSummary()?.mismatchCount, 0);
  assert.equal(periodSummary()?.unpaidCount, 0);
  assert.equal(getAttentionItems(snapshot).some((item) => item.id === 'mismatch-person-1-awaiting'), false);

  second.amountCents = 7500;
  assert.equal(summary().status, 'overpaid');
  assert.equal(summary().differenceCents, 1500);
  assert.equal(periodSummary()?.mismatchCount, 1);
  assert.equal(periodSummary()?.paidCount, 0);

  first.amountCents = 0;
  second.amountCents = 0;
  assert.equal(periodSummary()?.unpaidCount, 1);
  assert.equal(periodSummary()?.mismatchCount, 0);
  snapshot.company.now = '2027-03-13T00:00';
  assert.equal(periodSummary()?.payState, 'overdue');
  assert.equal(getAttentionItems(snapshot).find((item) => item.id === 'overdue-awaiting')?.personId, personId);
});

test('period boundaries are inclusive and queue ties use the oldest workFrom', () => {
  const snapshot = fixture();
  snapshot.company.now = '2027-03-15T23:59';
  assert.equal(getPeriodSummaries(snapshot).find((item) => item.period.id === 'current')?.payState, 'in-progress');
  snapshot.company.now = '2027-03-16T00:00';
  assert.equal(getPeriodSummaries(snapshot).find((item) => item.period.id === 'current')?.lifecycle, 'past');
  assert.equal(getPeriodSummaries(snapshot).find((item) => item.period.id === 'future')?.payState, 'in-progress');

  const later = snapshot.periods.find((item) => item.id === 'later-overdue')!;
  const earlier = snapshot.periods.find((item) => item.id === 'earlier-overdue')!;
  earlier.payDate = later.payDate;
  earlier.id = 'z-oldest';
  for (const record of [...snapshot.grossPay, ...snapshot.payments]) {
    if (record.periodId === 'earlier-overdue') record.periodId = earlier.id;
  }
  const tied = getAttentionItems(snapshot).filter((item) => item.rank === 1 && item.payDate === later.payDate);
  assert.deepEqual(tied.map((item) => item.periodId), ['z-oldest', 'later-overdue']);
});

test('the supplied snapshot yields Dev, Ben, and the seven unpaid people without recalculation', () => {
  const snapshot = readPayrollSnapshot();
  const before = structuredClone(snapshot);
  const dev = searchPeopleAndPeriods(snapshot, 'Dev Patel').people[0];
  const ben = searchPeopleAndPeriods(snapshot, 'Ben Carter').people[0];
  assert.ok(dev && ben);

  const devPeriod = getPersonPeriods(snapshot, dev.id).find((item) =>
    item.workFrom === '2027-02-22' && item.workThrough === '2027-02-28',
  );
  const benPeriod = getPersonPeriods(snapshot, ben.id).find((item) =>
    item.workFrom === '2027-02-01' && item.workThrough === '2027-02-15',
  );
  assert.ok(devPeriod && benPeriod);
  const devCase = getPersonPeriodCase(snapshot, dev.id, devPeriod.id);
  assert.equal(devCase?.grossPay?.grossCents, 62400);
  assert.deepEqual(devCase?.payments, []);
  assert.equal(devCase?.paymentSummary.status, 'unpaid');
  assert.equal(devCase?.timesheets.filter((item) => item.approval === null).length, 1);
  assert.equal(getPaymentDifference(snapshot, ben.id, benPeriod.id), -6500);

  const periodSummary = getPeriodSummaries(snapshot).find((item) =>
    item.period.workFrom === '2027-02-16' && item.period.workThrough === '2027-02-28',
  );
  assert.ok(periodSummary);
  assert.equal(periodSummary.unpaidCount, 7);
  assert.equal(periodSummary.grossCents, 1439138);
  const attention = getAttentionItems(snapshot);
  assert.equal(attention.find((item) => item.personId === dev.id && item.rank === 1)?.grossCents, 62400);
  assert.equal(attention.find((item) => item.personId === ben.id && item.rank === 3)?.grossCents, 203900);
  assert.equal(attention.find((item) => item.periodId === periodSummary.period.id && item.rank === 1)?.grossCents, 1439138);
  assert.deepEqual(snapshot, before);
});

test('clock closure attention uses company time and only includes started clocks due within 12 hours', () => {
  const snapshot = fixture();
  snapshot.timesheets.push(
    sheet('closure-boundary', 'current', '2027-03-08T08:00', '2027-03-08T21:00', null),
    sheet('later-closure', 'current', '2027-03-08T08:00', '2027-03-08T21:01', null),
    sheet('not-started', 'current', '2027-03-08T10:00', '2027-03-08T18:00', null),
  );
  const clocks = getAttentionItems(snapshot).filter((item) => item.rank === 5);
  assert.deepEqual(clocks.map((item) => item.timesheetId), ['closure-boundary', 'ongoing']);
  snapshot.company.now = '2027-03-08T09:01';
  assert.equal(getAttentionItems(snapshot).some((item) => item.id === 'clock-later-closure'), true);
});

test('Monday overview uses snapshot date and ranked attention groups with payment states and actions', () => {
  const snapshot = readPayrollSnapshot();
  const items = getAttentionItems(snapshot);
  const groups = getAttentionGroups(items);

  assert.equal(formatFullDate(snapshot.company.now), 'Monday, March 8, 2027');
  assert.equal(formatSnapshotAsOf(snapshot.company.now), 'As of March 8, 2027, 9:00 AM.');
  assert.deepEqual(groups.all, items);
  assert.deepEqual(
    Object.fromEntries(Object.entries(groups).map(([filter, rows]) => [filter, rows.length])),
    { all: 9, overdue: 2, mismatch: 1, review: 5, 'upcoming-pay': 1 },
  );
  for (const [filter, rows] of Object.entries(groups)) {
    if (filter !== 'all') assert.deepEqual(rows, items.filter((item) => item.tone === filter));
  }

  const overdue = items[0];
  assert.ok(overdue);
  assert.equal(overdue.title, '7 unpaid people');
  assert.equal(overdue.calendarName, 'Semimonthly');
  assert.equal(overdue.grossCents, 1439138);
  assert.equal(overdue.paymentState, 'unpaid');
  assert.equal(overdue.actionLabel, 'Review period');

  const dev = searchPeopleAndPeriods(snapshot, 'Dev Patel').people[0];
  const ben = searchPeopleAndPeriods(snapshot, 'Ben Carter').people[0];
  assert.ok(dev && ben);
  const devPayment = groups.overdue.find((item) => item.personId === dev.id);
  const devShift = groups.review.find((item) => item.personId === dev.id);
  const benPayment = groups.mismatch.find((item) => item.personId === ben.id);
  assert.ok(devPayment && devShift && benPayment);
  assert.equal(devPayment.paymentState, 'unpaid');
  assert.match(devShift.title, /unapproved overnight shift/);
  assert.match(devShift.why, /Clock-out missing/);
  assert.equal(devShift.paymentState, 'unpaid');
  assert.equal(benPayment.paymentState, 'partially-paid');
  assert.match(benPayment.title, /\$65\.00 short/);
  assert.ok(items.indexOf(devPayment) < items.indexOf(benPayment));
  assert.ok(items.indexOf(devShift) < items.indexOf(benPayment));

  const upcoming = groups['upcoming-pay'][0];
  assert.ok(upcoming);
  assert.equal(upcoming.calendarName, 'Weekly');
  assert.equal(upcoming.period.workFrom, '2027-03-01');
  assert.equal(upcoming.period.workThrough, '2027-03-07');
  assert.equal(upcoming.paymentState, 'unpaid');
  assert.match(upcoming.title, /2 unresolved shifts/);
  assert.ok(items.every((item) => item.actionLabel && item.href.startsWith('#/')));
});

test('calendar lanes render every supplied period with lifecycle, attention and ranked destinations', () => {
  const snapshot = readPayrollSnapshot();
  const summaries = getPeriodSummaries(snapshot);
  const queue = getAttentionItems(snapshot);
  const lanes = getCalendarLanes(buildCalendarColumns(snapshot, summaries), queue);
  assert.deepEqual(lanes.map((lane) => lane.calendar.name), ['Weekly', 'Biweekly', 'Semimonthly']);
  assert.deepEqual(lanes.map((lane) => lane.periods.length), [6, 3, 4]);
  const all = lanes.flatMap((lane) => lane.periods);
  assert.equal(all.length, snapshot.periods.length);
  assert.deepEqual(new Set(all.map((item) => item.summary.period.id)), new Set(snapshot.periods.map((item) => item.id)));
  for (const lane of lanes) {
    const dates = lane.periods.map((item) => item.summary.period.workFrom);
    assert.deepEqual(dates, [...dates].sort());
    for (const item of lane.periods) {
      const periodId = item.summary.period.id;
      const first = queue.find((row) => row.periodId === periodId);
      assert.deepEqual(item.preferredAttention, first);
      assert.equal(item.href, first?.href ?? `#/periods/${encodeURIComponent(periodId)}`);
    }
  }

  const overdue = all.find((item) => item.summary.period.workFrom === '2027-02-16');
  assert.ok(overdue);
  assert.equal(overdue.lifecycleState, 'calculated');
  assert.equal(overdue.attentionState, 'overdue');
  assert.equal(overdue.summary.grossCents, 1439138);
  assert.equal(overdue.summary.paidCents, 0);
  assert.equal(overdue.summary.unpaidCount, 7);
  assert.equal(overdue.summary.mismatchCount, 0);
  assert.equal(overdue.summary.pendingReview, 0);
  assert.equal(overdue.href, `#/periods/${encodeURIComponent(overdue.summary.period.id)}`);

  const weekly = lanes.find((lane) => lane.calendar.name === 'Weekly');
  assert.ok(weekly);
  const dev = searchPeopleAndPeriods(snapshot, 'Dev Patel').people[0];
  const devPeriod = weekly.periods.find((item) => item.summary.period.workFrom === '2027-02-22');
  assert.ok(dev && devPeriod);
  assert.equal(devPeriod.preferredAttention?.personId, dev.id);
  assert.equal(devPeriod.preferredAttention?.rank, 1);
  assert.equal(devPeriod.href, `#/people/${dev.id}/periods/${encodeURIComponent(devPeriod.summary.period.id)}`);

  const ben = searchPeopleAndPeriods(snapshot, 'Ben Carter').people[0];
  const benPeriod = lanes.find((lane) => lane.calendar.name === 'Semimonthly')?.periods[0];
  assert.ok(ben && benPeriod);
  assert.equal(benPeriod.lifecycleState, 'calculated');
  assert.equal(benPeriod.attentionState, 'needs-attention');
  assert.equal(benPeriod.summary.mismatchCount, 1);
  assert.equal(benPeriod.preferredAttention?.personId, ben.id);

  const active = weekly.periods.find((item) => item.summary.period.workFrom === '2027-03-08');
  assert.equal(active?.lifecycleState, 'in-progress');
  assert.equal(active?.attentionState, 'needs-attention');
  assert.equal(active?.preferredAttention?.rank, 5);
  const filtered = filterCalendarLanes(lanes, true);
  assert.equal(filtered.length, 3);
  assert.deepEqual(filtered.map((lane) => lane.periods.length), [3, 0, 3]);
  assert.ok(filtered.every((lane) => lane.periods.every((item) => item.attentionState !== null)));
  assert.deepEqual(filterCalendarLanes(lanes, false), lanes);
});

test('calendar lanes support ten calendar identifiers and periods without records', () => {
  const snapshot = fixture();
  for (let index = 0; index < 8; index++) {
    const id = `calendar-${index}`;
    snapshot.calendars.push({ id, name: `Calendar ${index + 3}`, rule: '' });
    snapshot.periods.push({ ...period(`period-${index}`, '2027-02-01', '2027-02-07', '2027-02-19'), calendarId: id });
  }
  const lanes = getCalendarLanes(buildCalendarColumns(snapshot, getPeriodSummaries(snapshot)), getAttentionItems(snapshot));
  assert.equal(lanes.length, 10);
  const tenth = lanes.at(-1);
  assert.equal(tenth?.calendar.name, 'Calendar 10');
  assert.equal(tenth?.periods[0]?.lifecycleState, 'ended');
  assert.equal(tenth?.periods[0]?.attentionState, null);
  assert.equal(tenth?.periods[0]?.href, '#/periods/period-7');
  assert.equal(filterCalendarLanes(lanes, true).length, 10);
  assert.equal(filterCalendarLanes(lanes, true).at(-1)?.periods.length, 0);
});
