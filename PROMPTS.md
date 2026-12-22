# Prompts for Claude Code

Put `CLAUDE.md` and `PLAN.md` in an empty project folder, open Claude Code there, and use these prompts in order.

## 1. Kickoff (use plan mode)

```text
Read CLAUDE.md and PLAN.md completely. Do not write any code yet.

1. Tell me about anything unclear, risky or contradictory in the plan.
2. Ask me to confirm the assumptions in section 1.
3. Check the official docs for the current stable versions of Next.js, NestJS,
   Prisma, Tailwind CSS, shadcn/ui and pg-boss. List the versions you will use
   and any compatibility problems.
4. Create a task list for Phase 0 only. For each task, give the files involved
   and how you will check that it works.

Wait for my approval before you implement anything.
```

## 2. Implement a phase (reuse for every phase)

Replace `N` with the phase number.

```text
Implement Phase N from PLAN.md.

- First show me the task list and the files you will change. Wait for my OK.
- Work on one task at a time. Write tests for business logic.
- After each task, run its check, tick it in PLAN.md and make a commit.
- Do not start work from a later phase.

When finished, report:
1. The result of each "Done when" condition, with real command output
2. Anything unfinished or not tested
3. How I can test it myself, step by step

Then stop.
```

## 3. Design (use for Phase 1 instead of prompt 2)

```text
Start Phase 1 from PLAN.md. Use the frontend-design and shadcn skills if they
are installed.

Build two home page designs at /design/a and /design/b, using the direction in
section 4. They must differ in layout, typography and accent color, not only in
color. Use original placeholder covers made with CSS or SVG. Do not copy
existing characters, logos or cover art.

Avoid the common AI look: purple gradients, glass cards everywhere, the same
rounded card for every section, and emoji as icons.

Take screenshots at 360, 768 and 1280 px, look at them yourself and fix problems.
Then show me both designs with the main trade-off of each. Stop so I can choose.
```

After choosing:

```text
I choose design [A or B]. Changes I want: [your changes].
Turn it into design tokens and shared components, then finish Phase 1.
Delete the other design.
```

## 4. Review after each phase (use a new session)

```text
Review the changes from Phase N against CLAUDE.md and PLAN.md. Do not edit files.

Look for real bugs, missing permission checks, exposed secrets, draft content
visible to the public, slow database queries and missing error states.

For each problem, give the file and line, how it fails, and how serious it is.
Do not report style preferences. If you find nothing serious, say so.
```

## 5. Fix a bug

```text
Bug: [what happens]
Expected: [what should happen]
Steps: [how to reproduce it]

Reproduce it first and find the root cause. Explain the cause to me, then write
a failing test, fix it and run all tests.
```

## 6. Continue in a new session

```text
Read CLAUDE.md, PLAN.md and the recent git history. Tell me which phase we are
in, what is finished and what comes next. Then wait.
```
