import type {
  GrossPay,
  PayCalendar,
  PayPeriod,
  Payment,
  PayrollSnapshot,
  Person,
  Timesheet,
} from '../types.ts';

export type TimesheetQuery = {
  personId?: string;
  periodId?: string;
  needsReview?: boolean;
};

export type PayQuery = {
  personId?: string;
  periodId?: string;
};

export type ApproveTimesheetInput = {
  by?: string;
  start?: string;
  end?: string;
};

export type RejectTimesheetInput = {
  by?: string;
  note: string;
};

export type CorrectClockInput = {
  by?: string;
  clockIn: string | null;
  clockOut: string | null;
  note: string;
  /** Maya confirms the corrected times and the reason before saving. */
  confirmed: boolean;
};

/**
 * Future HTTP endpoints should match this contract.
 * The UI talks only to PayrollClient, never to payroll.json or fetch().
 */
export type PayrollClient = {
  readonly source: 'snapshot';
  readonly actor: 'Maya Lin';
  getSnapshot(): Promise<PayrollSnapshot>;
  getCompany(): Promise<PayrollSnapshot['company']>;
  listCalendars(): Promise<PayCalendar[]>;
  listPeriods(calendarId?: PayCalendar['id']): Promise<PayPeriod[]>;
  listPeople(query?: { q?: string }): Promise<Person[]>;
  getPerson(personId: string): Promise<Person>;
  listTimesheets(query?: TimesheetQuery): Promise<Timesheet[]>;
  getTimesheet(timesheetId: string): Promise<Timesheet>;
  listGrossPay(query?: PayQuery): Promise<GrossPay[]>;
  listPayments(query?: PayQuery): Promise<Payment[]>;
  approveTimesheet(timesheetId: string, input: ApproveTimesheetInput): Promise<Timesheet>;
  rejectTimesheet(timesheetId: string, input: RejectTimesheetInput): Promise<Timesheet>;
  correctClock(timesheetId: string, input: CorrectClockInput): Promise<Timesheet>;
  requestManagerApproval(timesheetId: string, input?: { by?: string }): Promise<Timesheet>;
};

export type PayrollBoard = PayrollSnapshot;
