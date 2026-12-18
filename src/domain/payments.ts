import type { GrossPay, Payment } from '../types.ts';

export type PaymentState = 'unpaid' | 'partially-paid' | 'paid' | 'overpaid';

export type PaymentSummary = {
  payments: Payment[];
  grossCents: number | null;
  paidCents: number;
  status: PaymentState | null;
  differenceCents: number | null;
};

export function summarizePayments(gross: GrossPay | undefined, payments: Payment[]): PaymentSummary {
  const paidCents = payments.reduce((total, payment) => total + payment.amountCents, 0);
  const grossCents = gross?.grossCents ?? null;
  // A negative difference is a shortfall. A missing record cannot be compared.
  const differenceCents = grossCents !== null && payments.length > 0
    ? paidCents - grossCents
    : null;

  let status: PaymentState | null = null;
  if (paidCents === 0) status = 'unpaid';
  else if (grossCents !== null) {
    if (paidCents < grossCents) status = 'partially-paid';
    else if (paidCents === grossCents) status = 'paid';
    else status = 'overpaid';
  }

  return { payments, grossCents, paidCents, status, differenceCents };
}

export function paymentStateLabel(status: PaymentState | null): string {
  switch (status) {
    case 'unpaid': return 'Unpaid';
    case 'partially-paid': return 'Partially paid';
    case 'paid': return 'Paid';
    case 'overpaid': return 'Overpaid';
    case null: return 'Calculation pending';
  }
}
