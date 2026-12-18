import type { Ref } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from 'cn';
import { formatDay } from '../domain/dates.ts';
import type { PaymentEvidence } from '../domain/payExplanation.ts';
import { formatMoney } from '../domain/money.ts';
import { paymentStateLabel, type PaymentState } from '../domain/payments.ts';
import { paymentBadgeClass, paymentStateClass } from './status.ts';
import { Badge } from './shadcn/badge.tsx';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './shadcn/collapsible.tsx';

export function PaymentStateBadge({ state }: { state: PaymentState | null }) {
  return (
    <Badge variant="outline" className={cn('rounded-sm px-2 py-0.5 text-xs font-semibold', paymentBadgeClass(state))}>
      {paymentStateLabel(state)}
    </Badge>
  );
}

export function PaymentSection({
  payment,
  selectedId,
  selectedRow,
}: {
  payment: PaymentEvidence;
  selectedId: string | null;
  selectedRow: Ref<HTMLLIElement>;
}) {
  return (
    <section aria-labelledby="payment-heading">
      <h2 id="payment-heading" className="text-base font-semibold tracking-tight">
        Payment records ({payment.records.length})
      </h2>

      <div className="mt-2.5 rounded-lg border border-border bg-card px-4 py-3 shadow-sm">
        <dl className="grid grid-cols-3 gap-3">
          <div>
            <dt className="text-xs text-muted-foreground">Payment state</dt>
            <dd className={cn('mt-0.5 text-base font-semibold', paymentStateClass(payment.state))}>
              {payment.stateLabel}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Total paid</dt>
            <dd className="money mt-0.5 text-base font-semibold">{formatMoney(payment.totalCents)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Payment difference</dt>
            <dd className="money mt-0.5 text-base font-semibold">{payment.differenceLabel}</dd>
          </div>
        </dl>
        <p className="mt-2.5 border-t border-border pt-2.5 text-sm leading-6 text-foreground">{payment.explanation}</p>
      </div>

      {payment.records.length > 0 ? (
        <Collapsible defaultOpen className="mt-3">
          <CollapsibleTrigger className="group flex items-center gap-1.5 rounded-sm text-sm font-semibold text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/70">
            <ChevronDown
              aria-hidden="true"
              className="size-4 text-muted-foreground transition-transform duration-150 group-data-[state=open]:rotate-180"
            />
            {payment.records.length === 1 ? '1 record' : `${payment.records.length} records`}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="mt-2 divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
              {payment.records.map((record) => {
                const selected = selectedId === record.id;
                return (
                  <li
                    key={record.id}
                    ref={selected ? selectedRow : undefined}
                    tabIndex={selected ? -1 : undefined}
                    className={cn(
                      'flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm',
                      selected && 'bg-secondary ring-1 ring-inset ring-primary',
                    )}
                  >
                    <span className="money font-semibold text-foreground">{formatMoney(record.amountCents)}</span>
                    <span className="text-xs text-muted-foreground">
                      sent {formatDay(record.paidOn)} · record {record.id}
                    </span>
                  </li>
                );
              })}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </section>
  );
}
