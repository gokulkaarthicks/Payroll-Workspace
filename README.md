# Build a payroll workspace

You have **three hours from when you first download the exercise**. Aim for two hours of work. Use the tools you work best with, including AI.

## The assignment

Harbor & Hill Health is a fictional hospital group. Maya runs payroll for nurses, nurse managers, and float pool staff. It's Monday, March 8, and she's catching up after several days away. The starter shows 18 people across three pay calendars. Design for Maya doing the same job with **300 people across ten pay calendars**, where several pay periods can need attention at once.

Build the desktop workspace she opens that morning. Give her a way to do two things:

1. **Get oriented.** See where things stand across all three pay calendars, including past work and what's coming up. Decide what she should look at first and show her enough to understand why it matters.
2. **Answer a pay question.** A nurse calls after handover with a question about an overnight shift and what was paid. Let Maya pull up the relevant pay period and explain the amount using the timesheet, the pay breakdown, and the payment record.

We’ll try both tasks in your app. Show us a concrete way Maya can narrow a busy workload and still understand where she is across the organization. Use the supplied sample to demonstrate it and build on the calculations already provided.

## Make it your own

One well-finished overview and one working path into the details are enough for a complete submission. If you have time, pick one or two ways to expand the product that you think would make Maya’s day easier. For example, you could help her find timesheets that need attention and see them through to approval or correction. Think about who should make that decision and what Maya needs to see afterward. You can also take the product in a direction of your own. A local simulation is enough for any actions you add.

## What we look for

- **Product judgment.** Make it easy for Maya to see what deserves her attention when several calendars have work in flight. Decide what she needs up front, what she can find when she digs in, and how to explain a discrepancy in language she can use on the phone.
- **UI and UX craft.** We look at the screen as someone using it to do a job. Visual hierarchy, spacing, labels, and interaction feedback all matter. Try the entire path yourself. Can you find the right record, understand what you're looking at, and get back without losing your place?
- **Engineering judgment.** We’ll read the code behind the two workflows. Make the payroll concepts and their relationships easy to follow. Organize the code so a teammate can see where a payroll rule lives, where data comes from, and where the UI decides how to present it. Think about what would change if the data came from an API or a payroll rule changed. Choose a structure that fits the exercise.

### Working with AI

We encourage you to use AI wherever it helps, including exploring approaches, implementing the UI, and reviewing the code. We’re interested in what you do with the first draft. Open the app, try Maya’s tasks against the supplied data, and spend time improving what’s confusing or rough. Aim to hand us something you’d be comfortable putting in front of Maya for these two tasks. We’ll assess the decisions and care we can see in the experience and the code.

## Starter data

Run `pnpm install && pnpm dev` with Node 22.12 or later and pnpm 11. The starter imports a static snapshot from `data/payroll.json`. Its types are in `src/types.ts`. You can use another stack if you include run instructions.

- `periods` has the date range worked and the scheduled pay date. `calendars` describes the three schedules.
- `grossPay` is the latest calculation for periods that have ended. It has a per-person amount and the lines that make it up. A line can link to a timesheet or represent salary. Harbor & Hill Health pays hourly staff a $3 per hour **night differential** for approved time worked between 22:00 and 06:00. That extra pay is already included in the hourly lines, alongside the base pay and any overtime.
- `payments` records what was actually sent. Join it to gross pay by person and period. An amount can have been calculated even when a payment hasn't gone out.
- `timesheets` includes the planned, clocked and approved times plus changes. In this snapshot, open periods have timesheets but no gross pay records yet.
- `people` holds the workers and their pay arrangements. Times are local. Amount fields ending in `Cents` are integer US cents.

## Submission

Reply with a repository link or zip and a short `NOTES.md`, up to 250 words. A few bullets are enough.

- What did you choose to show first, and why? If you took the product further, tell us what that adds for Maya.
- What’s one decision you made about how to model the data or organize the code? What trade-off did you make?
- What did you check by using the app, and what did you learn or change? If AI helped, give one concrete example of reviewing or refining its output.
- Which choice in the app helps Maya at 300 people and ten calendars? What would you revisit first as her workload grows?
