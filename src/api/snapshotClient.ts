import { readPayrollSnapshot } from '../data.ts';
import { timesheetAuthority } from '../domain/authority.ts';
import type { Person, Timesheet } from '../types.ts';
import type {
  ApproveTimesheetInput,
  CorrectClockInput,
  PayQuery,
  PayrollClient,
  RejectTimesheetInput,
  TimesheetQuery,
} from './client.ts';
import { PayrollApiError } from './errors.ts';

function matchesPay(record: { personId: string; periodId: string }, query?: PayQuery): boolean {
  if (query?.personId && record.personId !== query.personId) return false;
  if (query?.periodId && record.periodId !== query.periodId) return false;
  return true;
}

function needsReview(timesheet: Timesheet): boolean {
  return timesheet.approval === null;
}

function isValidLocalDateTime(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

/**
 * Local stand-in for the future payroll API.
 * Reads the supplied snapshot and keeps mutations in memory.
 */
export function createSnapshotClient(): PayrollClient {
  const store = readPayrollSnapshot();
  const actor = 'Maya Lin' as const;

  function verifyActor(by?: string) {
    if (by !== undefined && by !== actor) {
      throw new PayrollApiError('Actions must be performed by Maya Lin.', 403, 'forbidden_actor');
    }
  }

  function personFor(timesheet: Timesheet): Person | undefined {
    return store.people.find((person) => person.id === timesheet.personId);
  }

  function requireCompleteClock(timesheet: Timesheet) {
    if (!timesheet.clock.in || !timesheet.clock.out) {
      throw new PayrollApiError('Correct the missing clock times before requesting or approving this shift.', 409, 'incomplete_clock');
    }
  }

  function requireTimesheet(timesheetId: string): Timesheet {
    const timesheet = store.timesheets.find((item) => item.id === timesheetId);
    if (!timesheet) {
      throw new PayrollApiError(`Timesheet ${timesheetId} was not found.`, 404, 'not_found');
    }
    return timesheet;
  }

  return {
    source: 'snapshot',
    actor,

    async getSnapshot() {
      return structuredClone(store);
    },

    async getCompany() {
      return structuredClone(store.company);
    },

    async listCalendars() {
      return structuredClone(store.calendars);
    },

    async listPeriods(calendarId) {
      const periods = calendarId
        ? store.periods.filter((period) => period.calendarId === calendarId)
        : store.periods;
      return structuredClone(periods);
    },

    async listPeople(query) {
      const q = query?.q?.trim().toLowerCase();
      if (!q) return structuredClone(store.people);
      return structuredClone(store.people.filter((person) =>
        `${person.name} ${person.role} ${person.site}`.toLowerCase().includes(q)));
    },

    async getPerson(personId) {
      const person = store.people.find((item) => item.id === personId);
      if (!person) {
        throw new PayrollApiError(`Person ${personId} was not found.`, 404, 'not_found');
      }
      return structuredClone(person);
    },

    async listTimesheets(query?: TimesheetQuery) {
      const timesheets = store.timesheets.filter((timesheet) => {
        if (query?.personId && timesheet.personId !== query.personId) return false;
        if (query?.periodId && timesheet.periodId !== query.periodId) return false;
        if (query?.needsReview && !needsReview(timesheet)) return false;
        return true;
      });
      return structuredClone(timesheets);
    },

    async getTimesheet(timesheetId) {
      return structuredClone(requireTimesheet(timesheetId));
    },

    async listGrossPay(query) {
      return structuredClone(store.grossPay.filter((record) => matchesPay(record, query)));
    },

    async listPayments(query) {
      return structuredClone(store.payments.filter((record) => matchesPay(record, query)));
    },

    async approveTimesheet(timesheetId, input: ApproveTimesheetInput) {
      const timesheet = requireTimesheet(timesheetId);
      verifyActor(input.by);
      const authority = timesheetAuthority(personFor(timesheet));
      if (!authority.payrollMayApprove) {
        throw new PayrollApiError(
          `${authority.role} timesheets require manager approval.`,
          403,
          'manager_approval_required',
        );
      }
      requireCompleteClock(timesheet);
      const start = input.start ?? timesheet.planned.start;
      const end = input.end ?? timesheet.planned.end;
      timesheet.approval = {
        status: 'approved',
        start,
        end,
        by: actor,
        at: store.company.now,
      };
      timesheet.history.push({
        at: store.company.now,
        by: actor,
        what: `Approved ${start.slice(11)}-${end.slice(11)}`,
      });
      // The supplied calculation is not rebuilt here; gross stays as supplied until recalculation.
      timesheet.needsRecalculation = true;
      delete timesheet.approvalRequested;
      return structuredClone(timesheet);
    },

    async rejectTimesheet(timesheetId, input: RejectTimesheetInput) {
      requireTimesheet(timesheetId);
      verifyActor(input.by);
      throw new PayrollApiError('Maya cannot reject a timesheet. Request manager approval for employee shifts.', 403, 'forbidden_action');
    },

    async correctClock(timesheetId, input: CorrectClockInput) {
      const timesheet = requireTimesheet(timesheetId);
      verifyActor(input.by);
      const reason = input.note.trim();
      if (!reason) throw new PayrollApiError('Enter a reason for the clock correction.', 400, 'reason_required');
      const { clockIn, clockOut } = input;
      if (
        !clockIn ||
        !clockOut ||
        !isValidLocalDateTime(clockIn) ||
        !isValidLocalDateTime(clockOut) ||
        clockOut <= clockIn
      ) {
        throw new PayrollApiError('Enter both corrected clock times, with clock-out after clock-in.', 400, 'invalid_clock');
      }
      if (input.confirmed !== true) {
        throw new PayrollApiError('Confirm the corrected clock times before saving.', 400, 'confirmation_required');
      }
      const previous = { clockIn: timesheet.clock.in, clockOut: timesheet.clock.out };
      const next = { clockIn, clockOut };
      timesheet.clock = { in: clockIn, out: clockOut };
      // A correction never approves the shift: manager review is still required.
      timesheet.approval = null;
      delete timesheet.approvalRequested;
      timesheet.needsRecalculation = true;
      timesheet.history.push({
        at: store.company.now,
        by: actor,
        what: 'Clock corrected',
        reason,
        previous,
        next,
      });
      return structuredClone(timesheet);
    },

    async requestManagerApproval(timesheetId, input) {
      const timesheet = requireTimesheet(timesheetId);
      verifyActor(input?.by);
      const authority = timesheetAuthority(personFor(timesheet));
      if (!authority.payrollMayRequestManagerReview) {
        throw new PayrollApiError(
          `${authority.role} timesheets are approved by payroll.`,
          403,
          'payroll_approval_required',
        );
      }
      requireCompleteClock(timesheet);
      if (timesheet.approval !== null) {
        throw new PayrollApiError('This timesheet already has a decision.', 409, 'already_reviewed');
      }
      if (!timesheet.approvalRequested) {
        timesheet.approvalRequested = { by: actor, at: store.company.now };
        timesheet.history.push({ at: store.company.now, by: actor, what: 'Manager review requested' });
      }
      return structuredClone(timesheet);
    },
  };
}
