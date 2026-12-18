import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readPayrollSnapshot } from '../data.ts';
import { createSnapshotClient } from './snapshotClient.ts';

const actor = 'Maya Lin';

test('loads the supplied snapshot and keeps corrections and manager approval requests in memory', async () => {
  const client = createSnapshotClient();
  const supplied = readPayrollSnapshot();
  const before = await client.getSnapshot();
  assert.deepEqual(before, supplied);

  const original = before.timesheets.find((item) => item.id === 't0246');
  assert.ok(original);
  assert.equal(original.clock.out, null);

  const corrected = await client.correctClock(original.id, {
    by: actor,
    clockIn: original.clock.in,
    clockOut: original.planned.end,
    note: 'Confirmed missing clock-out.',
    confirmed: true,
  });
  assert.deepEqual(corrected.clock, { in: original.clock.in, out: original.planned.end });
  assert.equal(corrected.approval, null);
  assert.deepEqual(corrected.history, [
    ...original.history,
    {
      at: before.company.now,
      by: actor,
      what: 'Clock corrected',
      reason: 'Confirmed missing clock-out.',
      previous: { clockIn: original.clock.in, clockOut: original.clock.out },
      next: { clockIn: original.clock.in, clockOut: original.planned.end },
    },
  ]);

  assert.equal(corrected.needsRecalculation, true);
  await assert.rejects(client.approveTimesheet(original.id, { by: actor }), {
    code: 'manager_approval_required',
  });
  const requested = await client.requestManagerApproval(original.id, { by: actor });
  assert.deepEqual(requested.approvalRequested, { by: actor, at: before.company.now });
  assert.equal(requested.approval, null);
  assert.equal(requested.history.length, corrected.history.length + 1);
  assert.equal(corrected.approvalRequested, undefined);
  assert.deepEqual(await client.requestManagerApproval(original.id, { by: actor }), requested);

  const after = await client.getSnapshot();
  assert.deepEqual(after, {
    ...before,
    timesheets: before.timesheets.map((item) => item.id === original.id ? requested : item),
  });
  assert.deepEqual(before, supplied);
  assert.deepEqual(await createSnapshotClient().getSnapshot(), supplied);
  assert.deepEqual(readPayrollSnapshot(), supplied);
});

test('a clock correction requires both times, a reason, and confirmation', async () => {
  const client = createSnapshotClient();
  const before = await client.getSnapshot();
  const original = before.timesheets.find((item) => item.id === 't0246');
  assert.ok(original);

  await assert.rejects(client.correctClock(original.id, {
    by: actor,
    clockIn: original.clock.in,
    clockOut: original.planned.end,
    note: '   ',
    confirmed: true,
  }), { code: 'reason_required' });
  await assert.rejects(client.correctClock(original.id, {
    by: actor,
    clockIn: original.clock.in,
    clockOut: null,
    note: 'Missing clock-out.',
    confirmed: true,
  }), { code: 'invalid_clock' });
  await assert.rejects(client.correctClock(original.id, {
    by: actor,
    clockIn: original.planned.end,
    clockOut: original.clock.in,
    note: 'Clock-out before clock-in.',
    confirmed: true,
  }), { code: 'invalid_clock' });
  await assert.rejects(client.correctClock(original.id, {
    by: actor,
    clockIn: original.clock.in,
    clockOut: original.planned.end,
    note: 'Confirmed missing clock-out.',
    confirmed: false,
  }), { code: 'confirmation_required' });
  await assert.rejects(client.correctClock(original.id, {
    by: 'Someone Else',
    clockIn: original.clock.in,
    clockOut: original.planned.end,
    note: 'Confirmed missing clock-out.',
    confirmed: true,
  }), { code: 'forbidden_actor' });

  assert.deepEqual(await client.getSnapshot(), before);
});

test('managers approve employee timesheets: Maya can request review but cannot approve them', async () => {
  const client = createSnapshotClient();
  const before = await client.getSnapshot();
  const employeeShift = before.timesheets.find((item) => {
    const person = before.people.find((candidate) => candidate.id === item.personId);
    return item.approval === null && person?.role === 'Registered Nurse' && item.clock.in && item.clock.out;
  });
  assert.ok(employeeShift, 'expected a complete pending registered-nurse timesheet');

  await assert.rejects(client.approveTimesheet(employeeShift.id, { by: actor }), {
    code: 'manager_approval_required',
  });
  assert.deepEqual(await client.getSnapshot(), before);

  const requested = await client.requestManagerApproval(employeeShift.id, { by: actor });
  assert.deepEqual(requested.approvalRequested, { by: actor, at: before.company.now });
  assert.equal(requested.approval, null);
  assert.deepEqual(requested.history.at(-1), {
    at: before.company.now,
    by: actor,
    what: 'Manager review requested',
  });
});

test('authority comes from the role: Maya approves manager timesheets and cannot request review for them', async () => {
  const client = createSnapshotClient();
  const before = await client.getSnapshot();
  const managerShift = before.timesheets.find((item) => {
    const person = before.people.find((candidate) => candidate.id === item.personId);
    return person?.role === 'Nurse Manager' && !item.needsRecalculation;
  });
  assert.ok(managerShift);

  await assert.rejects(client.requestManagerApproval(managerShift.id, { by: actor }), {
    code: 'payroll_approval_required',
  });

  // A correction clears approval, then Maya (payroll) may approve the nurse-manager timesheet again.
  const corrected = await client.correctClock(managerShift.id, {
    by: actor,
    clockIn: managerShift.planned.start,
    clockOut: managerShift.planned.end,
    note: 'Confirmed clock times with the manager.',
    confirmed: true,
  });
  assert.equal(corrected.approval, null);

  const approved = await client.approveTimesheet(managerShift.id, { by: actor });
  assert.deepEqual(approved.approval, {
    status: 'approved',
    start: managerShift.planned.start,
    end: managerShift.planned.end,
    by: actor,
    at: before.company.now,
  });
  assert.equal(approved.needsRecalculation, true);
  assert.equal(approved.approvalRequested, undefined);
});

test('every role is routed by role, not by a named approver', async () => {
  const client = createSnapshotClient();
  const before = await client.getSnapshot();
  const pendingByRole = new Map<string, string>();
  for (const timesheet of before.timesheets) {
    if (timesheet.approval !== null || !timesheet.clock.in || !timesheet.clock.out) continue;
    const role = before.people.find((person) => person.id === timesheet.personId)?.role ?? '';
    if (!pendingByRole.has(role)) pendingByRole.set(role, timesheet.id);
  }
  for (const [role, timesheetId] of pendingByRole) {
    const isManagerRole = role === 'Nurse Manager' || role === 'Float Pool Coordinator';
    if (isManagerRole) {
      await assert.rejects(client.requestManagerApproval(timesheetId, { by: actor }), {
        code: 'payroll_approval_required',
      });
    } else {
      await assert.rejects(client.approveTimesheet(timesheetId, { by: actor }), {
        code: 'manager_approval_required',
      });
    }
  }
});

test('changes to a paid timesheet preserve calculation and payment records', async () => {
  const client = createSnapshotClient();
  const before = await client.getSnapshot();
  const original = before.timesheets.find((item) =>
    item.approval?.status === 'approved' &&
    before.people.some((person) => person.id === item.personId && person.role === 'Nurse Manager') &&
    before.payments.some((payment) => payment.personId === item.personId && payment.periodId === item.periodId),
  );
  assert.ok(original);
  assert.equal(original.approval?.status, 'approved');

  const corrected = await client.correctClock(original.id, {
    by: actor,
    clockIn: original.planned.start,
    clockOut: original.planned.end,
    note: 'Confirmed actual clock times.',
    confirmed: true,
  });
  assert.equal(corrected.approval, null);

  const approved = await client.approveTimesheet(original.id, {
    by: actor,
    start: corrected.planned.start,
    end: corrected.planned.end,
  });
  assert.equal(approved.approval?.status, 'approved');

  assert.equal(approved.needsRecalculation, true);
  await assert.rejects(client.rejectTimesheet(original.id, {
    by: actor,
    note: 'Requires manager review.',
  }), { code: 'forbidden_action' });
  assert.deepEqual(await client.getSnapshot(), {
    ...before,
    timesheets: before.timesheets.map((item) => item.id === original.id ? approved : item),
  });
});

test('failed actions leave the snapshot unchanged', async () => {
  const client = createSnapshotClient();
  const before = await client.getSnapshot();

  await assert.rejects(client.requestManagerApproval('t0246', { by: actor }), {
    code: 'incomplete_clock',
  });
  await assert.rejects(client.approveTimesheet('t0246', { by: actor }), {
    code: 'manager_approval_required',
  });
  await assert.rejects(client.approveTimesheet('missing', { by: actor }), { code: 'not_found' });
  await assert.rejects(client.rejectTimesheet('missing', { by: actor, note: 'No show.' }), {
    code: 'not_found',
  });
  await assert.rejects(client.correctClock('missing', {
    by: actor,
    clockIn: null,
    clockOut: null,
    note: 'Missing clock times.',
    confirmed: true,
  }), { code: 'not_found' });
  assert.deepEqual(await client.getSnapshot(), before);
});

test('returned records cannot change the stored snapshot outside client actions', async () => {
  const client = createSnapshotClient();
  const original = await client.getSnapshot();
  const copy = await client.getSnapshot();
  copy.timesheets.length = 0;
  copy.grossPay.length = 0;
  copy.payments.length = 0;
  const payment = (await client.listPayments())[0];
  const gross = (await client.listGrossPay())[0];
  assert.ok(payment && gross);
  payment.amountCents = 0;
  gross.lines.length = 0;
  assert.deepEqual(await client.getSnapshot(), original);

  const originalSheet = await client.getTimesheet('t0246');
  const result = await client.correctClock(originalSheet.id, {
    by: actor,
    clockIn: originalSheet.clock.in,
    clockOut: originalSheet.planned.end,
    note: 'Confirmed clock-out.',
    confirmed: true,
  });
  const stored = await client.getTimesheet(result.id);
  result.history.length = 0;
  result.approval = null;
  assert.deepEqual(await client.getTimesheet(result.id), stored);
});
