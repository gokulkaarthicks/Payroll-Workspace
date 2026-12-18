import { useEffect, useRef, useState, type Ref } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from 'cn';
import type { TimesheetAuthority } from '../domain/authority.ts';
import { formatClock, formatDay, timePart } from '../domain/dates.ts';
import type { ShiftEvidence } from '../domain/payExplanation.ts';
import { badgeToneClass } from './status.ts';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from './shadcn/alert-dialog.tsx';
import { Badge } from './shadcn/badge.tsx';
import { Button } from './shadcn/button.tsx';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './shadcn/collapsible.tsx';

export type ClockDraft = {
  clockIn: string;
  clockOut: string;
  reason: string;
  /** The correction form is open for this shift. */
  open: boolean;
};

type ShiftCardProps = {
  shift: ShiftEvidence;
  authority: TimesheetAuthority;
  actor: string;
  selected: boolean;
  rowRef?: Ref<HTMLLIElement>;
  busy: boolean;
  error: string | null;
  draft: ClockDraft;
  onDraftChange: (patch: Partial<ClockDraft>) => void;
  onReviewCorrection: () => void;
  onRequestManagerApproval: () => void;
  onRequestApprove: () => void;
};

const NEUTRAL_BADGE = badgeToneClass('quiet');
const SUBTLE_BADGE = badgeToneClass('neutralMuted');

function approvalInfo(shift: ShiftEvidence): { label: string; detail: string; badge: string } {
  if (shift.approvalStatus === 'approved') {
    const detail = shift.approvedAt
      ? `by ${shift.approvedBy ?? 'unknown'} · ${formatClock(shift.approvedAt)}`
      : `by ${shift.approvedBy ?? 'unknown'}`;
    return { label: 'Approved', detail, badge: badgeToneClass('settled') };
  }
  if (shift.approvalStatus === 'rejected') {
    return {
      label: 'Rejected',
      detail: shift.rejectionNote ?? (shift.approvedBy ? `by ${shift.approvedBy}` : 'Rejected'),
      badge: badgeToneClass('overdue'),
    };
  }
  return { label: 'Pending review', detail: 'Waiting for approval', badge: badgeToneClass('amber') };
}

function clockValue(value: string | null): string {
  return value ? formatClock(value) : 'missing';
}

function shiftSummaryText(shift: ShiftEvidence): string {
  const parts = [`${formatDay(shift.plannedStart)} ${timePart(shift.plannedStart)}-${timePart(shift.plannedEnd)}`, shift.timesheet.site];
  if (shift.includedLine) parts.push(shift.includedLineText);
  return parts.join(', ');
}

export function ShiftCard({
  shift,
  authority,
  actor,
  selected,
  rowRef,
  busy,
  error,
  draft,
  onDraftChange,
  onReviewCorrection,
  onRequestManagerApproval,
  onRequestApprove,
}: ShiftCardProps) {
  const { timesheet } = shift;
  const incomplete = shift.missingClockIn || shift.missingClockOut;
  const pendingReview = shift.approvalStatus === 'pending';
  const excluded = shift.status === 'excluded';
  const requestedBy = shift.managerReviewRequestedBy;
  const approvedByActor = shift.approvalStatus === 'approved' && shift.approvedBy === actor;
  const showStatus = shift.needsRecalculation || requestedBy !== null || approvedByActor;
  const fieldPrefix = `clock-correction-${timesheet.id}`;
  const timesValid = Boolean(draft.clockIn && draft.clockOut && draft.clockOut > draft.clockIn);
  const canSave = !busy && timesValid && draft.reason.trim().length > 0;
  const approval = approvalInfo(shift);

  const [open, setOpen] = useState(selected || draft.open || Boolean(error));
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (selected || draft.open || error) setOpen(true);
  }, [selected, draft.open, error]);

  useEffect(() => {
    if (!selected || !triggerRef.current) return;
    triggerRef.current.scrollIntoView({ block: 'center' });
    triggerRef.current.focus({ preventScroll: true });
  }, [selected]);

  return (
    <li
      ref={rowRef}
      className={cn(
        'rounded-lg border bg-card shadow-sm',
        excluded ? 'border-amber/40' : 'border-border',
        selected && 'border-primary ring-1 ring-primary',
      )}
    >
      <Collapsible open={open} onOpenChange={setOpen}>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-3.5 py-2.5">
          <CollapsibleTrigger
            ref={triggerRef}
            className="group flex min-w-0 flex-1 items-center gap-2 rounded-sm text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/70"
            aria-label={`${shiftSummaryText(shift)}. ${open ? 'Hide' : 'Show'} shift details`}
          >
            <ChevronDown
              aria-hidden="true"
              className={cn(
                'size-4 shrink-0 text-muted-foreground transition-transform duration-150',
                open && 'rotate-180',
              )}
            />
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-semibold text-foreground">
                  {formatDay(shift.plannedStart)} {timePart(shift.plannedStart)}-{timePart(shift.plannedEnd)}
                </span>
                {shift.overnight ? (
                  <Badge variant="outline" className={cn('rounded-sm text-[11px] font-medium', SUBTLE_BADGE)}>
                    Overnight
                  </Badge>
                ) : null}
                {excluded ? (
                  <Badge variant="outline" className={cn('rounded-sm text-[11px] font-medium', badgeToneClass('amber'))}>
                    Excluded
                  </Badge>
                ) : shift.status === 'not-calculated' ? (
                  <Badge variant="outline" className={cn('rounded-sm text-[11px] font-medium', NEUTRAL_BADGE)}>
                    Not calculated
                  </Badge>
                ) : shift.status === 'salary-covered' ? (
                  <Badge variant="outline" className={cn('rounded-sm text-[11px] font-medium', SUBTLE_BADGE)}>
                    Salary covered
                  </Badge>
                ) : null}
                {incomplete ? (
                  <Badge variant="outline" className={cn('rounded-sm text-[11px] font-medium', badgeToneClass('amber'))}>
                    Missing clock
                  </Badge>
                ) : null}
              </span>
              <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                {timesheet.site}
                {shift.includedLine ? ` · ${shift.includedLineText}` : ''}
              </span>
            </span>
          </CollapsibleTrigger>
          <Badge variant="outline" className={cn('shrink-0 rounded-sm text-[11px] font-medium', approval.badge)}>
            {approval.label}
          </Badge>
        </div>

        <CollapsibleContent>
          <div className="border-t border-border px-3.5 pb-3 pt-2.5">
            <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
              <ShiftField label="Planned start" value={`${formatDay(shift.plannedStart)} ${timePart(shift.plannedStart)}`} />
              <ShiftField label="Planned end" value={`${formatDay(shift.plannedEnd)} ${timePart(shift.plannedEnd)}`} />
              <ShiftField label="Clock-in" value={formatClock(shift.clockIn)} missing={shift.missingClockIn} />
              <ShiftField label="Clock-out" value={formatClock(shift.clockOut)} missing={shift.missingClockOut} />
              <ShiftField label="Approved start" value={shift.approvedStart ? formatClock(shift.approvedStart) : '-'} />
              <ShiftField label="Approved end" value={shift.approvedEnd ? formatClock(shift.approvedEnd) : '-'} />
              <div>
                <dt className="text-xs text-muted-foreground">Approval status</dt>
                <dd className="mt-1 flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline" className={cn('rounded-sm', approval.badge)}>
                    {approval.label}
                  </Badge>
                  <span className="text-xs text-muted-foreground">{approval.detail}</span>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Included gross line</dt>
                <dd className={cn('mt-0.5 text-sm', excluded ? 'text-amber' : shift.status === 'not-calculated' ? 'text-muted-foreground' : 'text-foreground')}>
                  {shift.includedLineText}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted-foreground">Exclusion reason</dt>
                <dd className="mt-0.5 text-sm">
                  {excluded ? (
                    <>
                      <div className="flex flex-wrap gap-1.5">
                        {shift.exclusionReasons.map((reason) => (
                          <Badge
                            key={reason}
                            variant="outline"
                            className={cn('rounded-sm font-medium', badgeToneClass('amber'))}
                          >
                            {reason}
                          </Badge>
                        ))}
                      </div>
                      <p className="mt-1.5 text-foreground">{shift.exclusionExplanation}</p>
                    </>
                  ) : (
                    <span className="text-muted-foreground">{shift.exclusionExplanation}</span>
                  )}
                </dd>
              </div>
            </dl>

            {showStatus ? (
              <div className="mt-2.5 space-y-1 rounded-md border border-border bg-muted/50 px-3 py-2 text-xs" aria-live="polite">
                {approvedByActor ? (
                  <p className="font-medium text-settled">Approved by {actor}.</p>
                ) : null}
                {requestedBy ? (
                  <p className="font-medium text-foreground">Manager review requested by {requestedBy}.</p>
                ) : null}
                {shift.needsRecalculation ? (
                  <p className="font-medium text-amber">Needs recalculation.</p>
                ) : null}
              </div>
            ) : null}

            {timesheet.history.length > 0 ? (
              <Collapsible>
                <CollapsibleTrigger className="group mt-2.5 flex items-center gap-1.5 rounded-sm border-t border-border pt-2 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/70">
                  <ChevronDown
                    aria-hidden="true"
                    className="size-3.5 transition-transform duration-150 group-data-[state=open]:rotate-180"
                  />
                  History ({timesheet.history.length})
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <ul className="mt-1.5 space-y-1 text-xs text-muted-foreground">
                    {timesheet.history.map((entry, index) => (
                      <li key={`${entry.at}-${entry.what}-${index}`}>
                        {formatClock(entry.at)} · {entry.by}: {entry.what}
                        {entry.previous && entry.next ? (
                          <span className="block text-foreground">
                            Previous clock - in {clockValue(entry.previous.clockIn)}, out {clockValue(entry.previous.clockOut)}. New
                            clock - in {clockValue(entry.next.clockIn)}, out {clockValue(entry.next.clockOut)}.
                          </span>
                        ) : null}
                        {entry.reason ? <span className="block">Reason: {entry.reason}</span> : null}
                      </li>
                    ))}
                  </ul>
                </CollapsibleContent>
              </Collapsible>
            ) : null}

            <div className="mt-3 space-y-3">
              {draft.open ? (
                <form
                  className="space-y-3 rounded-md border border-border bg-muted/60 p-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (canSave) onReviewCorrection();
                  }}
                >
                  <p className="text-sm font-semibold">
                    {incomplete ? 'Complete the missing clock times' : 'Correct the clock times'}
                  </p>
                  <p className="text-xs leading-5 text-muted-foreground">
                    Enter both corrected times and a reason.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <label htmlFor={`${fieldPrefix}-in`} className="text-xs font-medium text-muted-foreground">
                      Corrected clock-in
                      <input
                        id={`${fieldPrefix}-in`}
                        type="datetime-local"
                        required
                        className="mt-1 block h-9 rounded-md border border-input bg-background px-2.5 text-sm text-foreground"
                        value={draft.clockIn}
                        onChange={(event) => onDraftChange({ clockIn: event.target.value })}
                      />
                    </label>
                    <label htmlFor={`${fieldPrefix}-out`} className="text-xs font-medium text-muted-foreground">
                      Corrected clock-out
                      <input
                        id={`${fieldPrefix}-out`}
                        type="datetime-local"
                        required
                        className="mt-1 block h-9 rounded-md border border-input bg-background px-2.5 text-sm text-foreground"
                        value={draft.clockOut}
                        onChange={(event) => onDraftChange({ clockOut: event.target.value })}
                      />
                    </label>
                  </div>
                  <label htmlFor={`${fieldPrefix}-reason`} className="block text-xs font-medium text-muted-foreground">
                    Correction reason
                    <input
                      id={`${fieldPrefix}-reason`}
                      type="text"
                      required
                      className="mt-1 block h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground placeholder:text-muted-foreground"
                      placeholder="e.g. Charge nurse confirmed the shift ended at 06:00"
                      value={draft.reason}
                      onChange={(event) => onDraftChange({ reason: event.target.value })}
                    />
                  </label>
                  {draft.clockIn && draft.clockOut && draft.clockOut <= draft.clockIn ? (
                    <p className="text-xs text-overdue">Clock-out must be after clock-in.</p>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="submit" size="sm" disabled={!canSave}>
                      Save correction
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => onDraftChange({ open: false })}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              ) : null}

              {error ? (
                <p role="alert" className="text-sm text-overdue">
                  {error}
                </p>
              ) : null}

              {!draft.open ? (
                <div className="flex flex-wrap items-center gap-2">
                  {incomplete ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => onDraftChange({ open: true })}
                    >
                      Correct missing clock
                    </Button>
                  ) : null}

                  {!incomplete && pendingReview && authority.payrollMayApprove ? (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button type="button" size="sm" disabled={busy}>
                          Approve timesheet
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Approve this timesheet?</AlertDialogTitle>
                          <AlertDialogDescription>
                            Approving confirms the clocked times for this shift.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={onRequestApprove}>Approve timesheet</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  ) : null}

                  {!incomplete && pendingReview && authority.payrollMayRequestManagerReview && requestedBy === null ? (
                    <Button type="button" size="sm" disabled={busy} onClick={onRequestManagerApproval}>
                      Request manager approval
                    </Button>
                  ) : null}

                  {!incomplete ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => onDraftChange({ open: true })}
                    >
                      Correct clock
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

function ShiftField({
  label,
  value,
  missing = false,
}: {
  label: string;
  value: string;
  missing?: boolean;
}) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1">
        {missing ? (
          <Badge variant="outline" className={cn('rounded-sm text-[11px] font-medium', badgeToneClass('amber'))}>
            Missing
          </Badge>
        ) : (
          <span className="text-sm text-foreground">{value}</span>
        )}
      </dd>
    </div>
  );
}
