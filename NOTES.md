# Payroll desk notes

**First on screen.** "Start here": a ranked attention queue (overdue payroll, ended shifts, payment differences, upcoming paydays, closing clocks), then every calendar lane. Ordering matters because leads work top-down: the 7 unpaid people (Feb 16–28, $14,391.38) precede Dev's $624.00 unpaid amount and Ben's $65.00 shortfall.

**Modeling.** One `PayrollClient` interface fronts an in-memory snapshot client, so the UI is backend-ready without one. Trade-off: mutations reset on reload and are not shared across tabs.

**Authority.** Snapshot history showed managers approve employees, so approval is role-based: payroll approves manager timesheets; employees need manager review.

**Payments.** All payments for a person-period are summed; difference is paid minus gross; zero/lower/equal/higher map to unpaid, partially paid, paid, overpaid.

**Gross.** Corrections and approvals only set `needsRecalculation`; supplied gross and lines never change, so the desk is not a payroll engine.

**AI review.** The initial design allowed Maya to approve every timesheet. Reviewing snapshot history showed managers normally approve employees. The simulation was restricted to manager-owned approval. Maya now corrects clocks and requests manager review.

**Checks.** `pnpm test` (42), `pnpm typecheck`, `pnpm build`, plus manual browser checks of overview, filters, calendar navigation, Dev and Ben, correction, manager review, return, keyboard, and empty search.

**300 people.** Paginate/virtualize lanes, move search/filtering server-side, persist history.

**Ten calendars.** Lanes already derive from snapshot data; add a calendar picker and shared date axis.

**Next.** Add a recalculation run that turns flagged timesheets into new gross lines.
