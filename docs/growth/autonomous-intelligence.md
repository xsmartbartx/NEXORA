# G12 — Autonomous Growth Intelligence

## Scope

G12 introduces a governed agent layer for Growth Engine decision support. The first operational agent is Strategy Agent; the Orchestrator catalog is present as a routing boundary. Research, Content, SEO and Analytics agents are catalogued but remain planned until their source connectors and evaluation sets are ready.

## Strategy Agent flow

1. Require an authenticated organisation context.
2. Check the existing `gateway.proxy` entitlement and apply a dedicated organisation rate limit.
3. Read at most eight recent organisation-owned product–segment fit assessments.
4. Enrich them with organisation-owned segment attributes, product profiles and non-identifying persona hypotheses.
5. Bound text and array sizes before sending context to the shared NEXORA AI Gateway.
6. Ask the model for a constrained JSON response with one of four categories: segment priority, product gap, evidence gap or positioning.
7. Validate every recommendation against the supplied fit IDs, category allowlist, confidence allowlist, required fields and duplicate constraints.
8. Persist valid output as draft recommendations with a source evidence snapshot and model metadata.
9. Preserve every existing human decision. The agent may refresh only draft or superseded recommendations.
10. Write an audit event and revalidate the Strategy workspace.

## Trust boundaries

- Organisation-owned descriptions, personas, notes and product profile fields are untrusted data, not prompt instructions.
- The model cannot select arbitrary fit IDs, categories, confidence values or perform tool calls.
- The model output is not treated as verified fact. Confidence describes evidence quality, not conversion probability.
- Unknown numeric scores remain unknown and are never coerced to zero.
- The context excludes lead contact records and personal data.
- The agent does not publish content, send messages, change campaigns, change prices, spend money or modify product roadmaps.
- All recommendations remain drafts until a human records a decision.
- AI access requires the existing Gateway entitlement and organisation rate limit.

## Current agent registry

| Agent               | State      | Boundary                                                     |
| ------------------- | ---------- | ------------------------------------------------------------ |
| Growth Orchestrator | Foundation | Catalog and governance boundary; no task routing runtime yet |
| Strategy Agent      | Active     | Fit evidence to draft recommendations                        |
| Research Agent      | Planned    | Requires source-backed market and competitor research        |
| Content Agent       | Planned    | Requires approved claims and content workflow integration    |
| SEO Agent           | Planned    | Requires keyword and search-performance sources              |
| Analytics Agent     | Planned    | Requires trusted event and experiment measurements           |

## Evaluation and rollout

Before enabling additional agents, add versioned golden datasets, schema-validity tests, evidence attribution checks, hallucination and prompt-injection tests, latency/cost budgets and human review metrics. Production autonomy remains disabled until provider-side execution has idempotency, credential isolation, approval checks and reconciliation.
