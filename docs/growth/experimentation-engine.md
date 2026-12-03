# Growth Experimentation Engine

## Purpose

Growth Experimentation turns an accepted Growth Strategy recommendation or a manually defined opportunity into a structured, reviewable experiment brief. It is an operational planning and evidence register, not an autonomous execution platform.

## Experiment brief

Each experiment records:

- organisation-owned customer segment and Product Registry slug;
- optional accepted strategy recommendation as provenance;
- hypothesis, experiment type and primary metric;
- optional baseline and target values;
- guardrail metrics;
- minimum detectable effect (MDE), confidence level and statistical power assumptions;
- optional sample-size target;
- success and stop criteria;
- accountable owner, planned dates, budget and currency;
- lifecycle status, outcome summary and decision note.

Unknown measurement inputs remain blank. NEXORA does not calculate or invent sample sizes, baseline rates, statistical significance, conversion uplift or revenue impact. A sample-size target may be recorded only when a baseline and MDE are supplied; the actual statistical method and assumptions must be documented by the experiment owner.

## Lifecycle and approval

The status lifecycle is explicit:

- `draft` → `proposed` or `cancelled`;
- `proposed` → `draft`, `approved` or `cancelled`;
- `approved` → `running` or `cancelled`;
- `running` → `paused`, `completed` or `cancelled`;
- `paused` → `running`, `completed` or `cancelled`;
- `completed` and `cancelled` are terminal.

Only an accepted strategy recommendation can be linked as a source. Approval requires a recorded decision note that captures the review rationale and any prerequisites. A completed experiment requires an outcome summary. Every creation and status change is audited.

Recording `approved` or `running` changes the NEXORA register only. It does not execute an experiment, publish content, send messages, change prices, spend budget or alter a product. Those activities require separate systems and explicit human action.

## Data and safety boundaries

- Every query and mutation is scoped to the active organisation.
- Composite foreign keys enforce organisation ownership for segment and source recommendation references.
- Product slugs are checked against Product Registry.
- Budgets are recorded as integer minor currency units; they are not spend authorisations.
- Pricing-related experiments are limited to research and validation planning.
- Guardrails, stop criteria and outcome notes are required parts of the brief.
- No personal contact details or sensitive personal attributes belong in experiment notes.

## Next integration boundary

A future iteration may connect completed experiment records to verified analytics and campaign drafts. Such integration must preserve metric provenance, separate observed results from assumptions, and require an explicit approval before any external action.
