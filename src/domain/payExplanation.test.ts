import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readPayrollSnapshot } from '../data.ts';
import type { GrossPay, PayLine, Payment, PayrollSnapshot, PayPeriod, Person, Timesheet } from '../types.ts';
import { getPersonPeriods, searchPeopleAndPeriods } from './payroll.ts';
import { summarizePayments } from './payments.ts';
import {
  buildPayCase,
  explainHourlyLine,
  formatHours,
  type PayCase,
} from './payExplanation.ts';
import { formatMoney } from './money.ts';

function caseFor(snapshot: PayrollSnapshot, personName: string, workFrom: string, workThrough: string): PayCase {
  const person = searchPeopleAndPeriods(snapshot, personName).people[0];
  assert.ok(person, `missing person ${personName}`);
  const period = getPersonPeriods(snapshot, person.id).find(
    (item) => item.workFrom === workFrom && item.workThrough === workThrough,
  );
  assert.ok(period, `missing period ${workFrom}..${workThrough}`);
  const calendarName = snapshot.calendars.find((calendar) => calendar.id === period.calendarId)?.name ?? period.calendarId;
  const key = (record: { personId: string; periodId: string }) =>
    record.personId === person.id && record.periodId === period.id;
  const gross = snapshot.grossPay.find(key);
  const payments = snapshot.payments.filter(key);
  const timesheets = snapshot.timesheets.filter(key);
  const payment = summarizePayments(gross, payments);
  return buildPayCase({
    person,
    calendarName,
    payDate: period.payDate,
    workFrom: period.workFrom,
    workThrough: period.workThrough,
    timesheets,
    gross,
    payment,
  });
}

test('Dev Patel Feb 22–28 shows $624.00 gross, three included overnight shifts, and one excluded Feb 25 shift', () => {
  const snapshot = readPayrollSnapshot();
  const dev = caseFor(snapshot, 'Dev Patel', '2027-02-22', '2027-02-28');

  assert.equal(dev.headline, 'Dev Patel · Weekly Feb 22-28');
  assert.equal(dev.calendarName, 'Weekly');
  assert.equal(dev.payDateLabel, 'Fri 5 Mar');

  assert.equal(dev.summary.grossCents, 62400);
  assert.equal(dev.summary.grossLabel, '$624.00');
  assert.equal(dev.summary.paidCents, 0);
  assert.equal(dev.summary.paidLabel, '$0.00');
  assert.equal(dev.summary.differenceKind, 'no-payment');
  assert.equal(dev.summary.differenceLabel, 'No payment yet');
  assert.equal(dev.summary.differenceCents, null);
  assert.equal(dev.summary.approvedHours, 24);
  assert.equal(dev.summary.approvedHoursLabel, '24h');
  assert.equal(dev.summary.nightHours, 24);
  assert.equal(dev.summary.nightHoursLabel, '24h');
  assert.equal(dev.summary.paymentState, 'unpaid');
  assert.equal(dev.summary.paymentStateLabel, 'Unpaid');

  assert.equal(dev.shifts.length, 4);
  const included = dev.shifts.filter((shift) => shift.status === 'included');
  assert.equal(included.length, 3);
  assert.equal(included.every((shift) => shift.overnight), true);
  assert.deepEqual(included.map((shift) => shift.contributionCents), [20800, 20800, 20800]);

  const feb25 = dev.shifts.find((shift) => shift.plannedStart === '2027-02-25T22:00');
  assert.ok(feb25);
  assert.equal(feb25.status, 'excluded');
  assert.equal(feb25.missingClockOut, true);
  assert.equal(feb25.clockOut, null);
  assert.equal(feb25.approvalStatus, 'pending');
  assert.equal(feb25.contributionCents, 0);
  assert.equal(feb25.includedLineText, 'Not included · $0.00 contribution');
  assert.deepEqual(feb25.exclusionReasons, ['Missing clock-out', 'Missing approval']);
  assert.match(feb25.exclusionExplanation, /\$0\.00 contribution/);

  assert.equal(dev.payment.state, 'unpaid');
  assert.equal(dev.payment.totalCents, 0);
  assert.deepEqual(dev.payment.records, []);
  assert.equal(dev.payment.explanation, 'No payment has been recorded yet. The latest gross is $624.00.');

  assert.match(dev.phoneScript, /\$624\.00/);
  assert.match(dev.phoneScript, /no clock-out/);
  assert.match(dev.phoneScript, /hasn't been approved/);
  assert.match(dev.phoneScript, /adds \$0\.00/);
  assert.match(dev.phoneScript, /No payment has been recorded yet/);
});

test('Ben Carter Feb 1–15 shows $2,039.00 gross, $1,974.00 paid, and a $65.00 underpayment', () => {
  const snapshot = readPayrollSnapshot();
  const ben = caseFor(snapshot, 'Ben Carter', '2027-02-01', '2027-02-15');

  assert.equal(ben.headline, 'Ben Carter · Semimonthly Feb 1-15');
  assert.equal(ben.calendarName, 'Semimonthly');
  assert.equal(ben.payDateLabel, 'Fri 19 Feb');

  assert.equal(ben.summary.grossCents, 203900);
  assert.equal(ben.summary.grossLabel, '$2,039.00');
  assert.equal(ben.summary.paidCents, 197400);
  assert.equal(ben.summary.paidLabel, '$1,974.00');
  assert.equal(ben.summary.differenceCents, -6500);
  assert.equal(ben.summary.differenceKind, 'underpaid');
  assert.equal(ben.summary.differenceLabel, '$65.00 underpayment');
  assert.equal(ben.summary.paymentState, 'partially-paid');
  assert.equal(ben.summary.paymentStateLabel, 'Partially paid');
  assert.equal(ben.summary.approvedHours, 77);
  assert.equal(ben.summary.nightHours, 8);

  assert.equal(ben.payment.records.length, 1);
  assert.equal(ben.payment.records[0]?.id, 'pay018');
  assert.equal(ben.payment.totalCents, 197400);
  assert.equal(ben.payment.remainingCents, 6500);
  assert.equal(ben.payment.differenceLabel, '$65.00 underpayment');
  assert.match(ben.payment.explanation, /1,974\.00 has been paid so far/);
  assert.match(ben.payment.explanation, /\$65\.00 underpayment/);
  assert.match(ben.payment.explanation, /still to pay/);

  assert.match(ben.phoneScript, /\$2,039\.00/);
  assert.match(ben.phoneScript, /\$65\.00 underpayment/);
  assert.match(ben.phoneScript, /77h/);
  assert.match(ben.phoneScript, /later timesheet change is on file/);

  const overnight = ben.shifts.find((shift) => shift.timesheet.id === 't0120');
  assert.ok(overnight);
  assert.equal(overnight.overnight, true);
  assert.equal(overnight.approvedStart, '2027-02-12T22:00');
  assert.equal(overnight.approvedEnd, '2027-02-13T08:00');
  assert.equal(overnight.approvedHours, 10);
  assert.equal(overnight.status, 'included');
  assert.equal(overnight.contributionCents, 28400);

  const overtime = ben.lines.find((line) => line.line.kind === 'hourly' && line.line.timesheetId === 't0135');
  assert.ok(overtime?.hourly);
  assert.equal(overtime.hourly.baseCents, 18200);
  assert.equal(overtime.hourly.nightDifferentialCents, 0);
  assert.equal(overtime.hourly.overtimePremiumCents, 1300);
  assert.equal(overtime.hourly.suppliedTotalCents, 19500);
  assert.equal(overtime.hourly.matchesSupplied, true);
});

test('hourly line breakdown uses supplied fields for explanation and amountCents as the authority', () => {
  const line: PayLine = {
    kind: 'hourly',
    timesheetId: 'custom',
    hours: 8,
    hourlyRateCents: 2300,
    nightHours: 8,
    nightDifferentialCentsPerHour: 300,
    overtimeHours: 1,
    overtimePremiumMultiplier: 0.5,
    amountCents: 22000,
  };
  const breakdown = explainHourlyLine(line);
  assert.equal(breakdown.baseCents, 18400);
  assert.equal(breakdown.nightDifferentialCents, 2400);
  assert.equal(breakdown.overtimePremiumCents, 1150);
  assert.equal(breakdown.explainedTotalCents, 21950);
  assert.equal(breakdown.suppliedTotalCents, 22000);
  assert.equal(breakdown.matchesSupplied, false);

  // The supplied line amount is never replaced by the explanatory arithmetic.
  const snapshot = readPayrollSnapshot();
  const dev = caseFor(snapshot, 'Dev Patel', '2027-02-22', '2027-02-28');
  assert.deepEqual(dev.lines.map((item) => item.suppliedTotalCents), [20800, 20800, 20800]);
  assert.equal(dev.lines.reduce((total, item) => total + item.suppliedTotalCents, 0), 62400);
  for (const item of dev.lines) {
    assert.ok(item.hourly);
    assert.equal(item.hourly.matchesSupplied, true);
    assert.equal(item.hourly.baseCents, 18400);
    assert.equal(item.hourly.nightDifferentialCents, 2400);
    assert.equal(item.hourly.overtimePremiumCents, 0);
  }
  assert.deepEqual(dev.lines.map((item) => item.detail), [
    '8h at $23.00/h = $184.00 + 8h night at $3.00/h = $24.00 = $208.00',
    '8h at $23.00/h = $184.00 + 8h night at $3.00/h = $24.00 = $208.00',
    '8h at $23.00/h = $184.00 + 8h night at $3.00/h = $24.00 = $208.00',
  ]);
});

test('pay breakdown detail keeps a mismatched supplied total as the authoritative figure', () => {
  const person: Person = {
    id: 'p', name: 'Pat Example', role: 'Nurse', site: 'Ward',
    contracts: [{ from: '2027-01-01', to: null, calendar: 'weekly', pay: { type: 'hourly', rate: 20 } }],
  };
  const period: PayPeriod = {
    id: 'weekly:2027-02-01:2027-02-07', calendarId: 'weekly',
    workFrom: '2027-02-01', workThrough: '2027-02-07', payDate: '2027-02-12',
  };
  const timesheet: Timesheet = {
    id: 'ts1', personId: 'p', periodId: period.id, site: 'Ward',
    planned: { start: '2027-02-01T22:00', end: '2027-02-02T06:00' },
    clock: { in: '2027-02-01T22:00', out: '2027-02-02T06:00' },
    approval: { status: 'approved', start: '2027-02-01T22:00', end: '2027-02-02T06:00', by: 'Manager', at: '2027-02-02T09:00' },
    history: [],
  };
  const gross: GrossPay = {
    personId: 'p', periodId: period.id, grossCents: 19900,
    lines: [{
      kind: 'hourly', timesheetId: 'ts1', hours: 8, hourlyRateCents: 2000,
      nightHours: 8, nightDifferentialCentsPerHour: 300,
      overtimeHours: 1, overtimePremiumMultiplier: 0.5, amountCents: 19900,
    }],
  };
  const payments: Payment[] = [{ id: 'pay1', personId: 'p', periodId: period.id, amountCents: 19900, paidOn: '2027-02-12' }];
  const result = buildPayCase({
    person, calendarName: 'Weekly', payDate: period.payDate,
    workFrom: period.workFrom, workThrough: period.workThrough,
    timesheets: [timesheet], gross, payment: summarizePayments(gross, payments),
  });

  const line = result.lines[0];
  assert.ok(line?.hourly);
  assert.equal(line.suppliedTotalCents, 19900);
  assert.equal(line.hourly.suppliedTotalCents, 19900);
  assert.equal(line.hourly.explainedTotalCents, 19400);
  assert.equal(line.hourly.matchesSupplied, false);
  assert.match(line.detail, /line total \$199\.00/);
  // Gross and payment totals still use the supplied amounts.
  assert.equal(result.summary.grossCents, 19900);
  assert.equal(result.summary.paidCents, 19900);
  assert.equal(result.summary.differenceKind, 'matches');
  assert.equal(result.summary.paymentState, 'paid');
});

test('salary-covered shifts are attributed to the salary line rather than excluded', () => {
  const snapshot = readPayrollSnapshot();
  const rachel = caseFor(snapshot, 'Rachel Stone', '2027-02-01', '2027-02-15');
  assert.equal(rachel.summary.grossCents, 260000);
  assert.equal(rachel.shifts.length, 11);
  assert.equal(rachel.shifts.every((shift) => shift.status === 'salary-covered'), true);
  assert.equal(rachel.shifts.every((shift) => shift.contributionCents === 0), true);
  assert.equal(rachel.lines.length, 1);
  assert.equal(rachel.lines[0]?.line.kind, 'salary');
  assert.equal(rachel.lines[0]?.hourly, null);
  assert.equal(rachel.summary.nightHours, 0);
  assert.equal(rachel.summary.approvedHours, 99);
});

test('a period without a calculation shows pending status and zero payment evidence', () => {
  const snapshot = readPayrollSnapshot();
  const person = searchPeopleAndPeriods(snapshot, 'Aisha Rahman').people[0];
  assert.ok(person);
  const period = getPersonPeriods(snapshot, person.id).find(
    (item) => item.workFrom === '2027-03-08' && item.workThrough === '2027-03-14',
  );
  assert.ok(period);
  const key = (record: { personId: string; periodId: string }) => record.personId === person.id && record.periodId === period.id;
  const result = buildPayCase({
    person, calendarName: 'Weekly', payDate: period.payDate,
    workFrom: period.workFrom, workThrough: period.workThrough,
    timesheets: snapshot.timesheets.filter(key),
    gross: snapshot.grossPay.find(key),
    payment: summarizePayments(snapshot.grossPay.find(key), snapshot.payments.filter(key)),
  });
  assert.equal(result.summary.grossCents, null);
  assert.equal(result.summary.grossLabel, 'Not calculated yet');
  assert.equal(result.summary.differenceKind, 'not-calculated');
  assert.equal(result.summary.paymentState, 'unpaid');
  assert.equal(result.shifts.every((shift) => shift.status === 'not-calculated'), true);
  assert.equal(result.shifts.every((shift) => shift.includedLineText === 'Not calculated yet'), true);
  assert.match(result.phoneScript, /hasn't been calculated yet/);
});

test('payment states distinguish unpaid, partially paid, paid, and overpaid', () => {
  const snapshot = readPayrollSnapshot();
  const dev = caseFor(snapshot, 'Dev Patel', '2027-02-22', '2027-02-28');
  assert.equal(dev.payment.state, 'unpaid');

  const ben = caseFor(snapshot, 'Ben Carter', '2027-02-01', '2027-02-15');
  assert.equal(ben.payment.state, 'partially-paid');

  const paidPerson = searchPeopleAndPeriods(snapshot, 'Rachel Stone').people[0];
  assert.ok(paidPerson);
  const paidPeriod = snapshot.periods.find((item) => item.id === 'twice-a-month:2027-02-01:2027-02-15');
  assert.ok(paidPeriod);
  const paid = buildPayCase({
    person: paidPerson, calendarName: 'Semimonthly', payDate: paidPeriod.payDate,
    workFrom: paidPeriod.workFrom, workThrough: paidPeriod.workThrough,
    timesheets: snapshot.timesheets.filter((item) => item.personId === paidPerson.id && item.periodId === paidPeriod.id),
    gross: snapshot.grossPay.find((item) => item.personId === paidPerson.id && item.periodId === paidPeriod.id),
    payment: summarizePayments(
      snapshot.grossPay.find((item) => item.personId === paidPerson.id && item.periodId === paidPeriod.id),
      snapshot.payments.filter((item) => item.personId === paidPerson.id && item.periodId === paidPeriod.id),
    ),
  });
  assert.equal(paid.payment.state, 'paid');
  assert.equal(paid.payment.stateLabel, 'Paid');
  assert.equal(paid.payment.differenceKind, 'matches');
  assert.equal(paid.payment.differenceLabel, 'Matches the gross');

  const overpaidPerson = { ...paidPerson };
  const overpaid = buildPayCase({
      person: overpaidPerson, calendarName: 'Semimonthly', payDate: paidPeriod.payDate,
    workFrom: paidPeriod.workFrom, workThrough: paidPeriod.workThrough,
    timesheets: [],
    gross: { personId: 'x', periodId: 'y', grossCents: 100000, lines: [] },
    payment: summarizePayments({ personId: 'x', periodId: 'y', grossCents: 100000, lines: [] }, [
      { id: 'pay1', personId: 'x', periodId: 'y', amountCents: 110000, paidOn: '2027-02-19' },
    ]),
  });
  assert.equal(overpaid.payment.state, 'overpaid');
  assert.equal(overpaid.payment.stateLabel, 'Overpaid');
  assert.equal(overpaid.payment.differenceKind, 'overpaid');
  assert.equal(overpaid.payment.differenceLabel, '$100.00 overpayment');
});

test('formatMoney and formatHours handle the supplied case values', () => {
  assert.equal(formatMoney(62400), '$624.00');
  assert.equal(formatMoney(203900), '$2,039.00');
  assert.equal(formatMoney(197400), '$1,974.00');
  assert.equal(formatHours(24), '24h');
  assert.equal(formatHours(77), '77h');
  assert.equal(formatHours(7.5), '7.5h');
});
