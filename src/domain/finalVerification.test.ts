import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSnapshotClient } from '../api/snapshotClient.ts';
import { readPayrollSnapshot } from '../data.ts';
import type { PayrollSnapshot } from '../types.ts';
import { getAttentionItems, getPaymentSummary, getPeriodSummaries } from './payroll.ts';
import { summarizePayments } from './payments.ts';
import { searchPayroll } from './search.ts';

const actor = 'Maya Lin';

function personId(snapshot: PayrollSnapshot, name: string): string {
  const person = snapshot.people.find((item) => item.name === name);
  assert.ok(person, `missing person ${name}`);
  return person.id;
}

function periodId(snapshot: PayrollSnapshot, calendarId: string, workFrom: string): string {
  const period = snapshot.periods.find((item) => item.calendarId === calendarId && item.workFrom === workFrom);
  assert.ok(period, `missing period ${calendarId} ${workFrom}`);
  return period.id;
}

test('snapshot shape: 18 people, three calendars, 13 periods', () => {
  const snapshot = readPayrollSnapshot();
  assert.equal(snapshot.people.length, 18);
  assert.equal(snapshot.calendars.length, 3);
  assert.equal(snapshot.periods.length, 13);
  assert.deepEqual(snapshot.calendars.map((calendar) => calendar.name), [
    'Weekly', 'Biweekly', 'Semimonthly',
  ]);
});

test('Dev Patel: gross is 62400 cents, no payment, and one unapproved shift', () => {
  const snapshot = readPayrollSnapshot();
  const devId = personId(snapshot, 'Dev Patel');
  const devPeriodId = periodId(snapshot, 'weekly', '2027-02-22');
  const summary = getPaymentSummary(snapshot, devId, devPeriodId);

  assert.equal(summary.grossCents, 62400);
  assert.equal(summary.paidCents, 0);
  assert.equal(summary.payments.length, 0);
  assert.equal(summary.status, 'unpaid');

  const shifts = snapshot.timesheets.filter((item) => item.personId === devId && item.periodId === devPeriodId);
  assert.equal(shifts.filter((item) => item.approval === null).length, 1);
});

test('Ben Carter: gross is 203900 cents, payment is 197400 cents, difference is -6500 cents', () => {
  const snapshot = readPayrollSnapshot();
  const benId = personId(snapshot, 'Ben Carter');
  const benPeriodId = periodId(snapshot, 'twice-a-month', '2027-02-01');
  const summary = getPaymentSummary(snapshot, benId, benPeriodId);

  assert.equal(summary.grossCents, 203900);
  assert.equal(summary.paidCents, 197400);
  assert.equal(summary.differenceCents, -6500);
  assert.equal(summary.status, 'partially-paid');
});

test('Feb 16–28 twice-a-month: seven unpaid people and gross of 1439138 cents', () => {
  const snapshot = readPayrollSnapshot();
  const targetPeriodId = periodId(snapshot, 'twice-a-month', '2027-02-16');
  const summary = getPeriodSummaries(snapshot).find((item) => item.period.id === targetPeriodId);
  assert.ok(summary);
  assert.equal(summary.unpaidCount, 7);
  assert.equal(summary.grossCents, 1439138);
});

test('multiple payments are aggregated and classified as unpaid, partial, paid, or overpaid', () => {
  const snapshot = readPayrollSnapshot();
  const devId = personId(snapshot, 'Dev Patel');
  const devPeriodId = periodId(snapshot, 'weekly', '2027-02-22');
  const gross = snapshot.grossPay.find((item) => item.personId === devId && item.periodId === devPeriodId);
  assert.ok(gross);
  const base = { personId: devId, periodId: devPeriodId, paidOn: '2027-03-08' };

  // Zero payment is unpaid.
  assert.equal(summarizePayments(gross, []).status, 'unpaid');
  assert.equal(summarizePayments(gross, [{ ...base, id: 'zero', amountCents: 0 }]).status, 'unpaid');

  // Multiple records aggregate; a lower total is partially paid.
  const first = { ...base, id: 'part-1', amountCents: 30000 };
  const second = { ...base, id: 'part-2', amountCents: 20000 };
  const partial = summarizePayments(gross, [first, second]);
  assert.equal(partial.paidCents, 50000);
  assert.equal(partial.status, 'partially-paid');
  assert.equal(partial.differenceCents, -12400);
  assert.deepEqual(partial.payments.map((payment) => payment.id), ['part-1', 'part-2']);

  // An equal total is paid.
  const equal = summarizePayments(gross, [
    { ...base, id: 'equal-1', amountCents: 60000 },
    { ...base, id: 'equal-2', amountCents: 2400 },
  ]);
  assert.equal(equal.paidCents, 62400);
  assert.equal(equal.status, 'paid');
  assert.equal(equal.differenceCents, 0);

  // A higher total is overpaid.
  const over = summarizePayments(gross, [
    { ...base, id: 'over-1', amountCents: 60000 },
    { ...base, id: 'over-2', amountCents: 5000 },
  ]);
  assert.equal(over.paidCents, 65000);
  assert.equal(over.status, 'overpaid');
  assert.equal(over.differenceCents, 2600);
});

test('Dev ranks before Ben in the attention queue', () => {
  const snapshot = readPayrollSnapshot();
  const devId = personId(snapshot, 'Dev Patel');
  const benId = personId(snapshot, 'Ben Carter');
  const items = getAttentionItems(snapshot);

  const devItems = items.filter((item) => item.personId === devId);
  const benItems = items.filter((item) => item.personId === benId);
  assert.ok(devItems.length > 0);
  assert.ok(benItems.length > 0);
  assert.ok(Math.min(...devItems.map((item) => items.indexOf(item))) <
    Math.min(...benItems.map((item) => items.indexOf(item))));
});

test('search finds "Feb 25" and "pay018" in the supplied snapshot', () => {
  const snapshot = readPayrollSnapshot();

  const byDate = searchPayroll(snapshot, 'Feb 25');
  assert.ok(byDate.people.some(({ person }) => person.name === 'Dev Patel'));
  assert.ok(byDate.people[0]?.matchingShifts.some(({ timesheet }) =>
    timesheet.planned.start === '2027-02-25T22:00'));

  const byPayment = searchPayroll(snapshot, 'pay018');
  assert.equal(byPayment.payments.length, 1);
  assert.equal(byPayment.payments[0]?.payment.id, 'pay018');
  assert.equal(byPayment.payments[0]?.person.name, 'Ben Carter');
});

test('clock corrections require reasons and append history with previous/new values, but leave gross unchanged', async () => {
  const client = createSnapshotClient();
  const before = await client.getSnapshot();
  const original = before.timesheets.find((item) => item.id === 't0246');
  assert.ok(original);
  const previousGross = before.grossPay.find((item) =>
    item.personId === original.personId && item.periodId === original.periodId);
  assert.ok(previousGross);
  const grossCopy = structuredClone(previousGross);

  await assert.rejects(client.correctClock(original.id, {
    by: actor,
    clockIn: original.clock.in,
    clockOut: original.planned.end,
    note: '   ',
    confirmed: true,
  }), { code: 'reason_required' });

  const corrected = await client.correctClock(original.id, {
    by: actor,
    clockIn: original.clock.in,
    clockOut: original.planned.end,
    note: 'Charge nurse confirmed the missing clock-out.',
    confirmed: true,
  });
  const last = corrected.history.at(-1);
  assert.deepEqual(last, {
    at: before.company.now,
    by: actor,
    what: 'Clock corrected',
    reason: 'Charge nurse confirmed the missing clock-out.',
    previous: { clockIn: original.clock.in, clockOut: original.clock.out },
    next: { clockIn: original.clock.in, clockOut: original.planned.end },
  });
  assert.equal(corrected.history.length, original.history.length + 1);
  assert.equal(corrected.approval, null);
  assert.equal(corrected.needsRecalculation, true);

  const after = await client.getSnapshot();
  assert.deepEqual(after.grossPay.find((item) =>
    item.personId === original.personId && item.periodId === original.periodId), grossCopy);
  assert.deepEqual(after.payments, before.payments);
});

test('Maya cannot approve nurse timesheets but can approve manager timesheets; mutations mark recalculation', async () => {
  const client = createSnapshotClient();
  const before = await client.getSnapshot();
  const nurse = before.timesheets.find((item) =>
    item.approval === null &&
    before.people.some((person) => person.id === item.personId && person.role === 'Registered Nurse') &&
    item.clock.in && item.clock.out);
  assert.ok(nurse);

  await assert.rejects(client.approveTimesheet(nurse.id, { by: actor }), {
    code: 'manager_approval_required',
  });

  const manager = before.timesheets.find((item) =>
    before.people.some((person) => person.id === item.personId && person.role === 'Nurse Manager') &&
    item.clock.in && item.clock.out);
  assert.ok(manager);

  const corrected = await client.correctClock(manager.id, {
    by: actor,
    clockIn: manager.planned.start,
    clockOut: manager.planned.end,
    note: 'Manager confirmed the recorded times.',
    confirmed: true,
  });
  assert.equal(corrected.needsRecalculation, true);

  const approved = await client.approveTimesheet(corrected.id, { by: actor });
  assert.equal(approved.approval?.status, 'approved');
  assert.equal(approved.approval?.by, actor);
  assert.equal(approved.needsRecalculation, true);

  const after = await client.getSnapshot();
  // Supplied gross pay and pay lines stay exactly as supplied.
  assert.deepEqual(after.grossPay, before.grossPay);
});
