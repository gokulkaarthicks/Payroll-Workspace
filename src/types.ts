// The shape of the files in data/. Times are local, written as "YYYY-MM-DDTHH:mm".

export type PayCalendar = {
  id: string;
  name: string;
  rule: string;
};

export type Pay =
  | { type: 'hourly'; rate: number }
  | { type: 'per-shift'; amount: number }
  | { type: 'salary'; monthly: number };

export type Contract = {
  from: string; // first day, "YYYY-MM-DD"
  to: string | null; // last day, or null if it hasn't ended
  calendar: PayCalendar['id'];
  pay: Pay;
};

export type Person = {
  id: string;
  name: string;
  role: string;
  site: string;
  contracts: Contract[];
};

export type ClockTimes = { clockIn: string | null; clockOut: string | null };

export type TimesheetHistoryEntry = {
  at: string;
  by: string;
  what: string;
  reason?: string;
  /** For clock corrections: the values before the change. */
  previous?: ClockTimes;
  /** For clock corrections: the values after the change. */
  next?: ClockTimes;
};

export type Timesheet = {
  id: string;
  personId: string;
  periodId: string;
  site: string;
  planned: { start: string; end: string };
  clock: { in: string | null; out: string | null };
  approval:
    | { status: 'approved'; start: string; end: string; by: string; at: string }
    | { status: 'rejected'; by: string; at: string; note: string }
    | null; // not reviewed yet
  history: TimesheetHistoryEntry[];
  approvalRequested?: { by: string; at: string };
  needsRecalculation?: boolean;
};

export type PayPeriod = {
  id: string;
  calendarId: PayCalendar['id'];
  workFrom: string;
  workThrough: string; // inclusive
  payDate: string;
};

export type PayLine =
  | { kind: 'per-shift'; timesheetId: string; amountCents: number }
  | { kind: 'salary'; daysOnSalary: number; daysInPeriod: number; amountCents: number }
  | {
      kind: 'hourly';
      timesheetId: string;
      hours: number;
      hourlyRateCents: number;
      nightHours: number;
      nightDifferentialCentsPerHour: number;
      overtimeHours: number;
      overtimePremiumMultiplier: number;
      amountCents: number;
    };

export type GrossPay = {
  personId: string;
  periodId: string;
  grossCents: number;
  lines: PayLine[];
};

export type Payment = {
  id: string;
  personId: string;
  periodId: string;
  paidOn: string;
  amountCents: number;
};

export type PayrollSnapshot = {
  company: { name: string; now: string };
  calendars: PayCalendar[];
  periods: PayPeriod[];
  people: Person[];
  timesheets: Timesheet[];
  grossPay: GrossPay[];
  payments: Payment[];
};
