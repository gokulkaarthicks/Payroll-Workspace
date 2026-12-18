import type { GrossPay, PayLine, Payment, Person, Timesheet } from '../types.ts';
import type { PaymentState, PaymentSummary } from './payments.ts';
import { paymentStateLabel } from './payments.ts';
import { formatDay, formatDayRange, isOvernight, parseLocal, timePart } from './dates.ts';
import { formatMoney, formatRate } from './money.ts';

export type HourlyLine = Extract<PayLine, { kind: 'hourly' }>;

export type LineExplanation = {
  line: PayLine;
  timesheet: Timesheet | undefined;
  title: string;
  detail: string;
};

export type HourlyLineBreakdown = {
  line: HourlyLine;
  // Explanatory arithmetic from the supplied line fields. Never used in place of amountCents.
  baseCents: number;
  nightDifferentialCents: number;
  overtimePremiumCents: number;
  explainedTotalCents: number;
  // The supplied line total. This is the authority for money.
  suppliedTotalCents: number;
  matchesSupplied: boolean;
};

export type ShiftLineStatus = 'included' | 'salary-covered' | 'excluded' | 'not-calculated';

export type ShiftEvidence = {
  timesheet: Timesheet;
  overnight: boolean;
  plannedStart: string;
  plannedEnd: string;
  clockIn: string | null;
  clockOut: string | null;
  missingClockIn: boolean;
  missingClockOut: boolean;
  approvedStart: string | null;
  approvedEnd: string | null;
  approvalStatus: 'approved' | 'rejected' | 'pending';
  approvedBy: string | null;
  approvedAt: string | null;
  rejectionNote: string | null;
  approvedHours: number;
  status: ShiftLineStatus;
  includedLine: PayLine | null;
  includedLineText: string;
  contributionCents: number;
  exclusionReasons: string[];
  exclusionExplanation: string;
  pendingRecalculation: boolean;
  needsRecalculation: boolean;
  managerReviewRequestedBy: string | null;
  managerReviewRequestedAt: string | null;
};

export type PaymentDifferenceKind = 'matches' | 'underpaid' | 'overpaid' | 'no-payment' | 'not-calculated';

export type PaymentEvidence = {
  state: PaymentState | null;
  stateLabel: string;
  records: Payment[];
  totalCents: number;
  differenceCents: number | null;
  differenceKind: PaymentDifferenceKind;
  differenceLabel: string;
  remainingCents: number | null;
  explanation: string;
};

export type LineEvidence = LineExplanation & {
  hourly: HourlyLineBreakdown | null;
  suppliedTotalCents: number;
};

export type PayCaseSummary = {
  grossCents: number | null;
  grossLabel: string;
  paidCents: number;
  paidLabel: string;
  differenceCents: number | null;
  differenceKind: PaymentDifferenceKind;
  differenceLabel: string;
  approvedHours: number;
  approvedHoursLabel: string;
  nightHours: number;
  nightHoursLabel: string;
  paymentState: PaymentState | null;
  paymentStateLabel: string;
};

export type PayCase = {
  headline: string;
  calendarName: string;
  periodLabel: string;
  workDatesLabel: string;
  payDateLabel: string;
  phoneScript: string;
  summary: PayCaseSummary;
  shifts: ShiftEvidence[];
  lines: LineEvidence[];
  payment: PaymentEvidence;
};

const HOUR_MS = 3_600_000;

export function hoursBetween(start: string, end: string): number {
  const hours = (parseLocal(end).getTime() - parseLocal(start).getTime()) / HOUR_MS;
  return hours > 0 ? hours : 0;
}

export function formatHours(hours: number): string {
  const rounded = Math.round(hours * 100) / 100;
  return `${Number.isInteger(rounded) ? rounded : rounded.toLocaleString('en-US', { maximumFractionDigits: 2 })}h`;
}

function joinWords(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items.at(-1)}`;
}

function sentence(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  const capitalised = trimmed[0]!.toUpperCase() + trimmed.slice(1);
  return /[.!?]$/.test(capitalised) ? capitalised : `${capitalised}.`;
}

export function explainHourlyLine(line: HourlyLine): HourlyLineBreakdown {
  const baseCents = Math.round(line.hours * line.hourlyRateCents);
  const nightDifferentialCents = Math.round(line.nightHours * line.nightDifferentialCentsPerHour);
  const overtimePremiumCents = Math.round(
    line.overtimeHours * line.hourlyRateCents * line.overtimePremiumMultiplier,
  );
  const explainedTotalCents = baseCents + nightDifferentialCents + overtimePremiumCents;
  const suppliedTotalCents = line.amountCents;
  return {
    line,
    baseCents,
    nightDifferentialCents,
    overtimePremiumCents,
    explainedTotalCents,
    suppliedTotalCents,
    matchesSupplied: explainedTotalCents === suppliedTotalCents,
  };
}

function shiftWhen(timesheet: Timesheet | undefined, fallbackId: string): string {
  if (!timesheet) return fallbackId;
  return `${formatDay(timesheet.planned.start)} ${timePart(timesheet.planned.start)}-${timePart(timesheet.planned.end)}`;
}

export function explainLine(line: PayLine, timesheet: Timesheet | undefined): LineExplanation {
  if (line.kind === 'salary') {
    return {
      line,
      timesheet,
      title: 'Salary',
      detail: `${line.daysOnSalary} of ${line.daysInPeriod} days in this period · ${formatMoney(line.amountCents)}`,
    };
  }

  if (line.kind === 'per-shift') {
    return {
      line,
      timesheet,
      title: `Shift · ${shiftWhen(timesheet, line.timesheetId)}`,
      detail: `Approved shift paid at the contract rate · ${formatMoney(line.amountCents)}`,
    };
  }

  const breakdown = explainHourlyLine(line);
  const parts = [
    `${line.hours}h at ${formatRate(line.hourlyRateCents)} = ${formatMoney(breakdown.baseCents)}`,
  ];
  if (line.nightHours > 0) {
    parts.push(
      `${line.nightHours}h night at ${formatRate(line.nightDifferentialCentsPerHour)} = ${formatMoney(breakdown.nightDifferentialCents)}`,
    );
  }
  if (line.overtimeHours > 0) {
    parts.push(
      `${line.overtimeHours}h overtime at ${Math.round(line.overtimePremiumMultiplier * 100)}% premium = ${formatMoney(breakdown.overtimePremiumCents)}`,
    );
  }

  const when = shiftWhen(timesheet, line.timesheetId);
  const explanatory = parts.join(' + ');
  const detail = breakdown.matchesSupplied
    ? `${explanatory} = ${formatMoney(line.amountCents)}`
    : `${explanatory} = ${formatMoney(breakdown.explainedTotalCents)} · line total ${formatMoney(line.amountCents)}`;

  return {
    line,
    timesheet,
    title: `${timesheet && isOvernight(timesheet.planned.start, timesheet.planned.end) ? 'Overnight · ' : ''}${when}`,
    detail,
  };
}

/** Plain-language reasons a shift is excluded, shared by the explanation and the phone script. */
function exclusionSpokenReasons(shift: Pick<
  ShiftEvidence,
  'missingClockIn' | 'missingClockOut' | 'approvalStatus' | 'pendingRecalculation'
> & { rejectionNote?: string | null }): string[] {
  if (shift.approvalStatus === 'rejected') {
    return [
      shift.rejectionNote
        ? `the timesheet was rejected (${shift.rejectionNote})`
        : 'the timesheet was rejected',
    ];
  }
  const spoken: string[] = [];
  if (shift.missingClockIn) spoken.push('no clock-in');
  if (shift.missingClockOut) spoken.push('no clock-out');
  if (shift.approvalStatus === 'pending') spoken.push("the timesheet hasn't been approved yet");
  if (shift.pendingRecalculation) spoken.push('it is approved but a recalculation is still needed');
  return spoken;
}

function buildShiftEvidence(
  timesheet: Timesheet,
  gross: GrossPay | undefined,
  linesByTimesheet: Map<string, PayLine[]>,
): ShiftEvidence {
  const overnight = isOvernight(timesheet.planned.start, timesheet.planned.end);
  const missingClockIn = !timesheet.clock.in;
  const missingClockOut = !timesheet.clock.out;
  const approval = timesheet.approval;
  const approvalStatus: ShiftEvidence['approvalStatus'] =
    approval?.status === 'approved' ? 'approved' : approval?.status === 'rejected' ? 'rejected' : 'pending';
  const approvedStart = approval?.status === 'approved' ? approval.start : null;
  const approvedEnd = approval?.status === 'approved' ? approval.end : null;
  const approvedHours = approvedStart && approvedEnd ? hoursBetween(approvedStart, approvedEnd) : 0;

  const shiftLines = linesByTimesheet.get(timesheet.id) ?? [];
  const salaryLine = gross?.lines.find((line) => line.kind === 'salary');
  const includedLine = shiftLines[0] ?? salaryLine ?? null;
  const lineCents = shiftLines.reduce((total, line) => total + line.amountCents, 0);

  const base = {
    timesheet,
    overnight,
    plannedStart: timesheet.planned.start,
    plannedEnd: timesheet.planned.end,
    clockIn: timesheet.clock.in,
    clockOut: timesheet.clock.out,
    missingClockIn,
    missingClockOut,
    approvedStart,
    approvedEnd,
    approvalStatus,
    approvedBy: approval?.by ?? null,
    approvedAt: approval?.at ?? null,
    rejectionNote: approval?.status === 'rejected' ? approval.note : null,
    approvedHours,
    needsRecalculation: timesheet.needsRecalculation === true,
    managerReviewRequestedBy: timesheet.approvalRequested?.by ?? null,
    managerReviewRequestedAt: timesheet.approvalRequested?.at ?? null,
  };

  if (!gross) {
    return {
      ...base,
      status: 'not-calculated',
      includedLine: null,
      includedLineText: 'Not calculated yet',
      contributionCents: 0,
      exclusionReasons: [],
      exclusionExplanation: 'No calculation is on file for this period yet.',
      pendingRecalculation: false,
    };
  }

  if (shiftLines.length > 0) {
    const first = shiftLines[0]!;
    const kindLabel = first.kind === 'hourly' ? 'Hourly line' : 'Per-shift line';
    return {
      ...base,
      status: 'included',
      includedLine: first,
      includedLineText: `${kindLabel} · ${formatMoney(lineCents)}`,
      contributionCents: lineCents,
      exclusionReasons: [],
      exclusionExplanation: 'Included in the latest calculation.',
      pendingRecalculation: false,
    };
  }

  if (salaryLine) {
    return {
      ...base,
      status: 'salary-covered',
      includedLine: salaryLine,
      includedLineText: `Covered by salary line · ${formatMoney(salaryLine.amountCents)}`,
      contributionCents: 0,
      exclusionReasons: [],
      exclusionExplanation: 'No shift line - the salary line covers this period.',
      pendingRecalculation: false,
    };
  }

  const reasons: string[] = [];
  if (missingClockIn) reasons.push('Missing clock-in');
  if (missingClockOut) reasons.push('Missing clock-out');
  if (approvalStatus === 'pending') reasons.push('Missing approval');
  const rejectionNote = approval?.status === 'rejected' ? approval.note : undefined;
  if (approvalStatus === 'rejected') {
    reasons.push(rejectionNote ? `Rejected: ${rejectionNote}` : 'Rejected');
  }
  const pendingRecalculation = approvalStatus === 'approved';
  if (pendingRecalculation) reasons.push('Approved, but not in the latest calculation');

  const spoken = exclusionSpokenReasons({
    missingClockIn,
    missingClockOut,
    approvalStatus,
    rejectionNote,
    pendingRecalculation,
  });

  return {
    ...base,
    status: 'excluded',
    includedLine,
    includedLineText: 'Not included · $0.00 contribution',
    contributionCents: 0,
    exclusionReasons: reasons,
    exclusionExplanation: `$0.00 contribution - ${joinWords(spoken)}.`,
    pendingRecalculation,
  };
}

function paymentDifference(
  payment: PaymentSummary,
): Pick<PaymentEvidence, 'differenceKind' | 'differenceLabel' | 'differenceCents' | 'remainingCents'> {
  const grossCents = payment.grossCents;
  const differenceCents = payment.differenceCents;

  if (grossCents === null) {
    return { differenceCents: null, differenceKind: 'not-calculated', differenceLabel: 'Calculation pending', remainingCents: null };
  }
  const remainingCents = Math.max(0, grossCents - payment.paidCents);

  if (payment.status === 'unpaid' || differenceCents === null) {
    return { differenceCents: null, differenceKind: 'no-payment', differenceLabel: 'No payment yet', remainingCents };
  }
  if (differenceCents < 0) {
    return {
      differenceCents,
      differenceKind: 'underpaid',
      differenceLabel: `${formatMoney(Math.abs(differenceCents))} underpayment`,
      remainingCents,
    };
  }
  if (differenceCents > 0) {
    return {
      differenceCents,
      differenceKind: 'overpaid',
      differenceLabel: `${formatMoney(differenceCents)} overpayment`,
      remainingCents,
    };
  }
  return { differenceCents, differenceKind: 'matches', differenceLabel: 'Matches the gross', remainingCents };
}

export function buildPaymentEvidence(payment: PaymentSummary): PaymentEvidence {
  const difference = paymentDifference(payment);
  const state = payment.status;
  const stateLabel = paymentStateLabel(state);
  const totalLabel = formatMoney(payment.paidCents);
  const records = payment.payments;
  const grossLabel = payment.grossCents === null ? null : formatMoney(payment.grossCents);

  let explanation: string;
  if (grossLabel === null) {
    if (records.length === 0) {
      explanation = 'Gross has not been calculated yet and no payment has been recorded.';
    } else {
      explanation = `${totalLabel} across ${records.length} ${records.length === 1 ? 'payment record' : 'payment records'}. Gross has not been calculated yet.`;
    }
  } else if (difference.differenceKind === 'no-payment') {
    explanation = `No payment has been recorded yet. The latest gross is ${grossLabel}.`;
  } else if (difference.differenceKind === 'underpaid' && difference.differenceCents !== null) {
    explanation = `${totalLabel} has been paid so far. That is ${formatMoney(Math.abs(difference.differenceCents))} underpayment against the latest gross of ${grossLabel}, so ${formatMoney(Math.abs(difference.differenceCents))} is still to pay.`;
  } else if (difference.differenceKind === 'overpaid' && difference.differenceCents !== null) {
    explanation = `${totalLabel} has been paid so far. That is ${formatMoney(difference.differenceCents)} overpayment against the latest gross of ${grossLabel}.`;
  } else {
    explanation = `${totalLabel} has been paid, which matches the latest gross of ${grossLabel}.`;
  }

  return {
    state,
    stateLabel,
    records,
    totalCents: payment.paidCents,
    ...difference,
    explanation,
  };
}

function buildPhoneScript(args: {
  person: Person;
  periodLabel: string;
  payDate: string;
  shifts: ShiftEvidence[];
  gross: GrossPay | undefined;
  summary: PayCaseSummary;
  payment: PaymentEvidence;
  timesheets: Timesheet[];
}): string {
  const { person, periodLabel, payDate, shifts, gross, summary, payment, timesheets } = args;
  const paragraphs: string[] = [];

  if (!gross) {
    let opening = `${person.name} is asking about ${periodLabel}. Gross pay hasn't been calculated yet.`;
    if (summary.approvedHours > 0) opening += ` We have ${formatHours(summary.approvedHours)} of approved hours on the timesheets.`;
    paragraphs.push(opening);
    paragraphs.push(payment.explanation);
    paragraphs.push(`The scheduled pay date is ${formatDay(payDate)}.`);
    return paragraphs.join(' ');
  }

  const includedShifts = shifts.filter((shift) => shift.status === 'included');
  const excludedShifts = shifts.filter((shift) => shift.status === 'excluded');
  const salaryCovered = shifts.filter((shift) => shift.status === 'salary-covered');

  let opening = `${person.name}, for ${periodLabel}, the latest calculation is ${summary.grossLabel}.`;
  opening += ` The timesheets show ${formatHours(summary.approvedHours)} of approved hours.`;
  if (summary.nightHours > 0) {
    opening += ` That includes ${formatHours(summary.nightHours)} at the $3 night differential.`;
  }
  if (includedShifts.length > 0) {
    opening += ` The calculation includes ${includedShifts.length} approved ${includedShifts.length === 1 ? 'shift' : 'shifts'}.`;
  }
  if (salaryCovered.length > 0) {
    opening += ' It is a salary line, so the shift hours are covered by salary rather than paid per shift.';
  }
  paragraphs.push(opening);

  const recalculatingShifts = shifts.filter((shift) => shift.needsRecalculation);
  if (recalculatingShifts.length > 0) {
    paragraphs.push(
      `${recalculatingShifts.length === 1 ? 'One timesheet has' : `${recalculatingShifts.length} timesheets have`} been updated and needs recalculation.`,
    );
  }

  for (const shift of excludedShifts) {
    const day = formatDay(shift.plannedStart);
    const sentenceStart = `${shift.overnight ? 'The overnight shift' : 'The shift'} on ${day} ${timePart(shift.plannedStart)}-${timePart(shift.plannedEnd)} is not included`;
    const spoken: string[] = [];
    spoken.push(...exclusionSpokenReasons(shift));
    paragraphs.push(`${sentenceStart}: ${joinWords(spoken)}. It adds $0.00 to this amount.`);
  }

  if (payment.differenceKind === 'no-payment') {
    paragraphs.push('No payment has been recorded yet.');
    paragraphs.push(`The scheduled pay date is ${formatDay(payDate)}.`);
  } else {
    paragraphs.push(payment.explanation);
  }

  const laterCorrection = timesheets
    .flatMap((timesheet) => timesheet.history)
    .find((entry) => /changed|handover|forgot/i.test(entry.what));
  if (laterCorrection && payment.differenceCents) {
    paragraphs.push(`A later timesheet change is on file: ${sentence(laterCorrection.what)}`);
  }

  return paragraphs.join(' ');
}

export function buildPayCase(args: {
  person: Person;
  calendarName: string;
  payDate: string;
  workFrom: string;
  workThrough: string;
  timesheets: Timesheet[];
  gross: GrossPay | undefined;
  payment: PaymentSummary;
}): PayCase {
  const { person, calendarName, payDate, workFrom, workThrough, timesheets, gross, payment } = args;
  const periodLabel = `${calendarName} ${formatDayRange(workFrom, workThrough)}`;
  const headline = `${person.name} · ${periodLabel}`;

  const linesByTimesheet = new Map<string, PayLine[]>();
  for (const line of gross?.lines ?? []) {
    if (line.kind === 'salary') continue;
    const list = linesByTimesheet.get(line.timesheetId);
    if (list) list.push(line);
    else linesByTimesheet.set(line.timesheetId, [line]);
  }

  const sorted = [...timesheets].sort((a, b) => a.planned.start.localeCompare(b.planned.start));
  const shifts = sorted.map((timesheet) => buildShiftEvidence(timesheet, gross, linesByTimesheet));

  const lines: LineEvidence[] = (gross?.lines ?? []).map((line) => {
    const timesheet = line.kind === 'salary' ? undefined : shifts.find((shift) => shift.timesheet.id === line.timesheetId)?.timesheet;
    const explained = explainLine(line, timesheet);
    return {
      ...explained,
      hourly: line.kind === 'hourly' ? explainHourlyLine(line) : null,
      suppliedTotalCents: line.amountCents,
    };
  });

  const approvedHours = shifts.reduce((total, shift) => total + shift.approvedHours, 0);
  const nightHours = (gross?.lines ?? []).reduce(
    (total, line) => total + (line.kind === 'hourly' ? line.nightHours : 0),
    0,
  );

  const evidence = buildPaymentEvidence(payment);
  const summary: PayCaseSummary = {
    grossCents: payment.grossCents,
    grossLabel: payment.grossCents === null ? 'Not calculated yet' : formatMoney(payment.grossCents),
    paidCents: payment.paidCents,
    paidLabel: formatMoney(payment.paidCents),
    differenceCents: evidence.differenceCents,
    differenceKind: evidence.differenceKind,
    differenceLabel: evidence.differenceLabel,
    approvedHours,
    approvedHoursLabel: formatHours(approvedHours),
    nightHours,
    nightHoursLabel: formatHours(nightHours),
    paymentState: evidence.state,
    paymentStateLabel: evidence.stateLabel,
  };

  const phoneScript = buildPhoneScript({
    person,
    periodLabel,
    payDate,
    shifts,
    gross,
    summary,
    payment: evidence,
    timesheets,
  });

  return {
    headline,
    calendarName,
    periodLabel,
    workDatesLabel: `${formatDay(workFrom)} - ${formatDay(workThrough)}`,
    payDateLabel: formatDay(payDate),
    phoneScript,
    summary,
    shifts,
    lines,
    payment: evidence,
  };
}
