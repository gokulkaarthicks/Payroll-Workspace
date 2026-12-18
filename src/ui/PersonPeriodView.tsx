import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from 'cn';
import type { CaseTarget } from '../domain/caseLink.ts';
import type { PayrollClient } from '../api/client.ts';
import { PayrollApiError } from '../api/errors.ts';
import { authorityNote, timesheetAuthority } from '../domain/authority.ts';
import { personPeriodKey, type PayrollIndex } from '../domain/indexes.ts';
import { formatClock } from '../domain/dates.ts';
import { buildPayCase, type PaymentDifferenceKind } from '../domain/payExplanation.ts';
import { summarizePayments } from '../domain/payments.ts';
import type { PayPeriod, Person, Timesheet } from '../types.ts';
import { BackToOverview } from './BackLink.tsx';
import { PayBreakdownTable } from './PayBreakdownTable.tsx';
import { PaymentSection, PaymentStateBadge } from './PaymentSection.tsx';
import { ShiftCard, type ClockDraft } from './ShiftCard.tsx';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './shadcn/alert-dialog.tsx';
import { Button } from './shadcn/button.tsx';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './shadcn/collapsible.tsx';

type ActionError = { timesheetId: string; message: string };

type PersonPeriodViewProps = {
  person: Person;
  period: PayPeriod;
  calendarName: string;
  index: PayrollIndex;
  client: PayrollClient;
  onChanged: () => Promise<void>;
  target?: CaseTarget;
};

function differenceTone(kind: PaymentDifferenceKind): string {
  switch (kind) {
    case 'underpaid':
    case 'overpaid':
      return 'text-overdue';
    case 'matches':
      return 'text-settled';
    case 'no-payment':
      return 'text-amber';
    default:
      return 'text-muted-foreground';
  }
}

function ContextItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-medium text-foreground">{value}</dd>
    </div>
  );
}

function Figure({
  label,
  value,
  money = false,
  tone = '',
}: {
  label: string;
  value: string;
  money?: boolean;
  tone?: string;
}) {
  return (
    <div className="px-4 first:pl-0 last:pr-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn('mt-1 text-xl font-semibold leading-tight tracking-tight', money ? 'money' : '', tone || 'text-foreground')}>
        {value}
      </dd>
    </div>
  );
}

function SecondaryStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="money mt-1 text-base font-semibold text-foreground">{value}</dd>
    </div>
  );
}

export function PersonPeriodView({
  person,
  period,
  calendarName,
  index,
  client,
  onChanged,
  target,
}: PersonPeriodViewProps) {
  const key = personPeriodKey(person.id, period.id);
  const timesheets = index.timesheetsByPersonPeriod.get(key) ?? [];
  const gross = index.grossByKey.get(key);
  const payment = summarizePayments(gross, index.paymentsByKey.get(key) ?? []);
  const payCase = buildPayCase({
    person,
    calendarName,
    payDate: period.payDate,
    workFrom: period.workFrom,
    workThrough: period.workThrough,
    timesheets,
    gross,
    payment,
  });
  const { summary } = payCase;

  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<ActionError | null>(null);
  const [drafts, setDrafts] = useState<Record<string, ClockDraft>>({});
  const [confirmCorrectionId, setConfirmCorrectionId] = useState<string | null>(null);
  const [evidenceOpen, setEvidenceOpen] = useState(target?.kind === 'timesheet');
  const selectedRow = useRef<HTMLLIElement>(null);
  const actor = client.actor;
  const authority = timesheetAuthority(person);

  useEffect(() => {
    if (target?.kind === 'timesheet') setEvidenceOpen(true);
  }, [target, person.id, period.id]);

  useEffect(() => {
    if (!target || target.kind !== 'payment' || !selectedRow.current) return;
    selectedRow.current.scrollIntoView({ block: 'center' });
    selectedRow.current.focus({ preventScroll: true });
  }, [target, person.id, period.id]);

  function defaultDraft(timesheet: Timesheet | undefined): ClockDraft {
    return {
      clockIn: timesheet?.clock.in ?? '',
      clockOut: timesheet?.clock.out ?? '',
      reason: '',
      open: !timesheet?.clock.in || !timesheet?.clock.out,
    };
  }

  function draftFor(timesheet: Timesheet): ClockDraft {
    return drafts[timesheet.id] ?? defaultDraft(timesheet);
  }

  function updateDraft(timesheetId: string, patch: Partial<ClockDraft>) {
    setDrafts((current) => {
      const timesheet = timesheets.find((item) => item.id === timesheetId);
      const base = current[timesheetId] ?? defaultDraft(timesheet);
      return { ...current, [timesheetId]: { ...base, ...patch } };
    });
  }

  function clearDraft(timesheetId: string) {
    setDrafts((current) => {
      const next = { ...current };
      delete next[timesheetId];
      return next;
    });
  }

  async function run(timesheetId: string, work: () => Promise<unknown>, successMessage?: string) {
    setBusyId(timesheetId);
    setError(null);
    try {
      await work();
      await onChanged();
      if (successMessage) toast.success(successMessage);
    } catch (cause) {
      const message = cause instanceof PayrollApiError ? cause.message : 'The timesheet could not be updated.';
      setError({ timesheetId, message });
      toast.error(message);
    } finally {
      setBusyId(null);
    }
  }

  function correctClock(timesheetId: string, draft: ClockDraft) {
    return run(timesheetId, async () => {
      await client.correctClock(timesheetId, {
        by: actor,
        clockIn: draft.clockIn || null,
        clockOut: draft.clockOut || null,
        note: draft.reason,
        confirmed: true,
      });
      clearDraft(timesheetId);
    }, 'Clock correction saved.');
  }

  function requestManagerApproval(timesheetId: string) {
    return run(timesheetId, () => client.requestManagerApproval(timesheetId, { by: actor }), 'Manager review requested.');
  }

  function approveTimesheet(timesheetId: string) {
    return run(
      timesheetId,
      () => client.approveTimesheet(timesheetId, { by: actor }),
      'Timesheet approved.',
    );
  }

  const correctionTarget = confirmCorrectionId
    ? payCase.shifts.find((shift) => shift.timesheet.id === confirmCorrectionId)
    : undefined;
  const correctionDraft = correctionTarget ? draftFor(correctionTarget.timesheet) : undefined;

  return (
    <div>
      <BackToOverview />

      <div className="mt-3 flex flex-wrap gap-4 text-sm">
        <a href={`#/people/${person.id}`} className="text-muted-foreground underline-offset-4 no-underline hover:text-foreground hover:underline">
          {person.name}
        </a>
        <a
          href={`#/periods/${encodeURIComponent(period.id)}`}
          className="text-muted-foreground underline-offset-4 no-underline hover:text-foreground hover:underline"
        >
          Whole period
        </a>
      </div>

      <h1 className="mt-2 text-2xl font-semibold leading-tight tracking-tight text-foreground">
        {payCase.headline}
      </h1>

      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 border-y border-border py-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
        <ContextItem label="Person" value={person.name} />
        <ContextItem label="Role" value={person.role} />
        <ContextItem label="Site" value={person.site} />
        <ContextItem label="Calendar" value={calendarName} />
        <ContextItem label="Work period" value={payCase.workDatesLabel} />
        <ContextItem label="Scheduled pay date" value={payCase.payDateLabel} />
      </dl>

      <section aria-labelledby="phone-heading" className="mt-4 rounded-lg border border-primary/20 bg-secondary px-4 py-3">
        <h2 id="phone-heading" className="text-xs font-semibold text-muted-foreground">If they call</h2>
        <p className="mt-1.5 max-w-4xl text-[15px] leading-7 text-foreground">{payCase.phoneScript}</p>
      </section>

      <section aria-labelledby="summary-heading" className="mt-6">
        <h2 id="summary-heading" className="text-base font-semibold tracking-tight">Summary</h2>
        <dl className="mt-2.5 grid gap-4 divide-border border-b border-t border-border py-3.5 sm:grid-cols-3 sm:divide-x">
          <Figure label="Calculated gross" value={summary.grossLabel} money={summary.grossCents !== null} />
          <Figure label="Amount paid" value={summary.paidLabel} money />
          <Figure
            label="Payment difference"
            value={summary.differenceLabel}
            money={summary.differenceCents !== null}
            tone={differenceTone(summary.differenceKind)}
          />
        </dl>
        <dl className="mt-3 grid grid-cols-3 gap-4">
          <SecondaryStat label="Approved hours" value={summary.approvedHoursLabel} />
          <SecondaryStat label="Night hours" value={summary.nightHoursLabel} />
          <div>
            <dt className="text-xs text-muted-foreground">Payment state</dt>
            <dd className="mt-1">
              <PaymentStateBadge state={summary.paymentState} />
            </dd>
          </div>
        </dl>
      </section>

      {error && payCase.shifts.every((shift) => shift.timesheet.id !== error.timesheetId) ? (
        <p role="alert" className="mt-3 text-sm text-overdue">{error.message}</p>
      ) : null}

      <div className="mt-7 grid gap-8 xl:grid-cols-2 xl:gap-6">
        <section aria-labelledby="timesheets-heading" className="min-w-0">
          <Collapsible open={evidenceOpen} onOpenChange={setEvidenceOpen}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 id="timesheets-heading" className="text-base font-semibold tracking-tight">Timesheet evidence</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  {payCase.shifts.length} {payCase.shifts.length === 1 ? 'shift' : 'shifts'}
                </p>
              </div>
              <CollapsibleTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0"
                  aria-expanded={evidenceOpen}
                  aria-controls="timesheet-evidence-list"
                >
                  {evidenceOpen ? 'Hide shifts' : `Show shifts (${payCase.shifts.length})`}
                  <ChevronDown
                    aria-hidden="true"
                    className={cn('transition-transform duration-150', evidenceOpen && 'rotate-180')}
                  />
                </Button>
              </CollapsibleTrigger>
            </div>
            <CollapsibleContent>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{authorityNote(authority)}</p>
              <ul id="timesheet-evidence-list" className="mt-3 space-y-2">
                {payCase.shifts.map((shift) => (
                  <ShiftCard
                    key={shift.timesheet.id}
                    shift={shift}
                    authority={authority}
                    actor={actor}
                    selected={target?.kind === 'timesheet' && target.id === shift.timesheet.id}
                    rowRef={target?.kind === 'timesheet' && target.id === shift.timesheet.id ? selectedRow : undefined}
                    busy={busyId === shift.timesheet.id}
                    error={error?.timesheetId === shift.timesheet.id ? error.message : null}
                    draft={draftFor(shift.timesheet)}
                    onDraftChange={(patch) => updateDraft(shift.timesheet.id, patch)}
                    onReviewCorrection={() => setConfirmCorrectionId(shift.timesheet.id)}
                    onRequestManagerApproval={() => requestManagerApproval(shift.timesheet.id)}
                    onRequestApprove={() => approveTimesheet(shift.timesheet.id)}
                  />
                ))}
              </ul>
            </CollapsibleContent>
          </Collapsible>
        </section>

        <div className="grid min-w-0 content-start gap-6">
          <section aria-labelledby="breakdown-heading">
            <h2 id="breakdown-heading" className="text-base font-semibold tracking-tight">Pay breakdown</h2>
            {gross ? (
              <>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  Gross <span className="money font-medium text-foreground">{summary.grossLabel}</span>
                </p>
                <PayBreakdownTable lines={payCase.lines} />
              </>
            ) : (
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                Not calculated yet.
              </p>
            )}
          </section>

          <PaymentSection
            payment={payCase.payment}
            selectedId={target?.kind === 'payment' ? target.id : null}
            selectedRow={selectedRow}
          />
        </div>
      </div>

      {correctionTarget && correctionDraft ? (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open) setConfirmCorrectionId(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Save clock correction?</AlertDialogTitle>
              <AlertDialogDescription>
                {correctionTarget.timesheet.approval === null ? 'This shift stays unapproved.' : 'This removes the current approval.'}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <dl className="grid gap-2 rounded-md border border-border bg-muted/50 px-3 py-2.5 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Clock-in</dt>
                <dd className="money font-medium">{correctionDraft.clockIn ? formatClock(correctionDraft.clockIn) : '-'}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Clock-out</dt>
                <dd className="money font-medium">{correctionDraft.clockOut ? formatClock(correctionDraft.clockOut) : '-'}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Reason</dt>
                <dd className="mt-0.5 font-medium">{correctionDraft.reason}</dd>
              </div>
            </dl>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  const targetTimesheetId = correctionTarget.timesheet.id;
                  setConfirmCorrectionId(null);
                  void correctClock(targetTimesheetId, correctionDraft);
                }}
              >
                Save clock correction
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </div>
  );
}
