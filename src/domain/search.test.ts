import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readPayrollSnapshot } from '../data.ts';
import { parseHash } from '../hooks/useHashRoute.ts';
import { getPersonPeriodCase } from './payroll.ts';
import { searchPayroll } from './search.ts';

test('person, role and site searches include exact recent person-period links', () => {
  const snapshot = readPayrollSnapshot();
  const original = structuredClone(snapshot);
  const results = searchPayroll(snapshot, '  DEV Patel  ');
  assert.equal(results.people.length, 1);
  const result = results.people[0];
  assert.ok(result);
  assert.equal(result.person.name, 'Dev Patel');
  assert.equal(result.person.role, 'Registered Nurse');
  assert.equal(result.person.site, 'Emergency Department');
  const period = result.recentPeriods.find(({ period }) =>
    period.workFrom === '2027-02-22' && period.workThrough === '2027-02-28',
  );
  assert.ok(period);
  assert.equal(result.preferredPeriod?.id, period.period.id);
  assert.deepEqual(parseHash(result.href), {
    name: 'personPeriod', personId: result.person.id, periodId: period.period.id,
  });
  assert.equal(parseHash(period.href).name, 'personPeriod');
  assert.ok(searchPayroll(snapshot, 'registered nurse').people.some(({ person }) => person.id === result.person.id));
  assert.ok(searchPayroll(snapshot, 'emergency department').people.some(({ person }) => person.id === result.person.id));
  assert.deepEqual(snapshot, original);
});

test('work dates include containing periods and shift dates prioritize the unresolved overnight shift', () => {
  const snapshot = readPayrollSnapshot();
  const results = searchPayroll(snapshot, 'Feb 25');
  assert.equal(results.people[0]?.person.name, 'Dev Patel');
  const dev = results.people[0];
  assert.ok(dev);
  const overnight = dev.matchingShifts.find(({ timesheet }) =>
    timesheet.planned.start === '2027-02-25T22:00' && timesheet.planned.end === '2027-02-26T06:00',
  );
  assert.ok(overnight);
  assert.equal(overnight.timesheet.approval, null);
  assert.equal(dev.href, overnight.href);
  assert.deepEqual(parseHash(overnight.href), {
    name: 'personPeriod', personId: dev.person.id, periodId: overnight.period.id,
    target: { kind: 'timesheet', id: overnight.timesheet.id },
  });
  for (const query of ['25 February', '2027-02-25', 'Dev Patel Feb 25', 'Feb 26']) {
    const match = searchPayroll(snapshot, query).people.find(({ person }) => person.id === dev.person.id);
    assert.ok(match?.matchingShifts.some(({ timesheet }) => timesheet.id === overnight.timesheet.id), query);
  }
  assert.equal(searchPayroll(snapshot, 'Feb 24').people
    .some((person) => person.matchingShifts.some(({ timesheet }) => timesheet.id === overnight.timesheet.id)), false);
  assert.ok(results.periods.some(({ summary }) =>
    summary.period.workFrom === '2027-02-22' && summary.period.workThrough === '2027-02-28',
  ));
  assert.deepEqual(searchPayroll(snapshot, 'Feb 25 2026'), { people: [], periods: [], payments: [] });
});

test('shift and work dates accept common typed forms and list only people who worked that day', () => {
  const snapshot = readPayrollSnapshot();
  const reference = searchPayroll(snapshot, 'Feb 25');
  for (const query of ['2/25', '02/25/2027', 'Feb 25th', '25th Feb', '2027-02-25']) {
    const results = searchPayroll(snapshot, query);
    assert.deepEqual(
      results.people.map(({ person, href }) => [person.id, href]),
      reference.people.map(({ person, href }) => [person.id, href]),
      query,
    );
    assert.deepEqual(results.periods.map(({ summary }) => summary.period.id), reference.periods.map(({ summary }) => summary.period.id), query);
  }
  assert.ok(reference.people.every((person) => person.matchingShifts.length > 0));
  for (const query of ['Feb 22 to 28', 'Feb 22–28', 'Feb 22-28']) {
    assert.ok(searchPayroll(snapshot, query).periods.some(({ summary }) => summary.period.workFrom === '2027-02-22' && summary.period.workThrough === '2027-02-28'), query);
  }
});

test('calendar and work-period searches show the supplied gross and payment state', () => {
  const snapshot = readPayrollSnapshot();
  const results = searchPayroll(snapshot, 'Semimonthly');
  assert.equal(results.periods.length, 4);
  const overdue = results.periods.find(({ summary }) => summary.period.workFrom === '2027-02-16');
  assert.ok(overdue);
  assert.equal(overdue.calendarName, 'Semimonthly');
  assert.equal(overdue.summary.grossCents, 1439138);
  assert.equal(overdue.paymentLabel, 'Unpaid');
  assert.deepEqual(parseHash(overdue.href), { name: 'period', periodId: overdue.summary.period.id });
  assert.ok(searchPayroll(snapshot, 'Feb 16–28').periods.some(({ summary }) => summary.period.id === overdue.summary.period.id));
});

test('payment ID search returns the exact payment record, person, period, amount and date', () => {
  const snapshot = readPayrollSnapshot();
  const results = searchPayroll(snapshot, 'PAY018');
  assert.deepEqual(results.people, []);
  assert.deepEqual(results.periods, []);
  assert.equal(results.payments.length, 1);
  const result = results.payments[0];
  assert.ok(result);
  assert.equal(result.payment.id, 'pay018');
  assert.equal(result.person.name, 'Ben Carter');
  assert.equal(result.payment.amountCents, 197400);
  assert.equal(result.payment.paidOn, '2027-02-19');
  assert.equal(result.period.workFrom, '2027-02-01');
  assert.equal(result.period.workThrough, '2027-02-15');
  assert.deepEqual(parseHash(result.href), {
    name: 'personPeriod', personId: result.person.id, periodId: result.period.id,
    target: { kind: 'payment', id: result.payment.id },
  });
  assert.ok(getPersonPeriodCase(snapshot, result.person.id, result.period.id)?.payments
    .some((payment) => payment.id === result.payment.id));
  assert.deepEqual(searchPayroll(snapshot, 'unknown payroll record'), { people: [], periods: [], payments: [] });
  assert.deepEqual(searchPayroll(snapshot, ''), { people: [], periods: [], payments: [] });
});
