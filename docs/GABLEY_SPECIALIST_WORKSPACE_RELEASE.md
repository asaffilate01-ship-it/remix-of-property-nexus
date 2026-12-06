# Gabley specialist workspace release — 2 December 2026

## Scope and evidence

Repository source inspection (523 tracked files at initial baseline), selected
navigation, action centre, Copilot, access-control and CI files, and prior
pull requests. This is not an exhaustive source-code, browser or live database
audit. PR #27 is merged, with successful quality and CodeQL checks. GitHub
dependency review returns an API permission error; no workflow bypass or
dependency change is proposed here.

## Competitor-led priorities

| Reference | Relevant strength | Gabley next gap / acceptance |
|---|---|---|
| [Reapit platform](https://www.reapit.com/platform) and [RAI](https://www.reapit.com/press-releases/reapit-sets-the-direction-for-the-ai-powered-estate-agency) | Integrated sales, lettings, accounts, portals, mobile workflow and specialist agents | Role-specific task queues, verified portal connections, field-agent workflows, measurable outcomes |
| [Fixflo](https://help.fixflo.com/support/solutions/articles/61000224476-what-is-fixflo-) | Multilingual repair intake, contractor app, planned maintenance and rule-based automation | Guided intake with human emergency escalation, assignment and SLA/expiry follow-up, supplier evidence |
| [AppFolio Realm-X](https://www.appfolio.com/newsroom/appfolio-deepens-agentic-ai-across-leasing-accounting-and-resident-operations) | Agentic workflows on governed property data | Read-only specialist first; later approval-gated operations, replay/idempotency and audit trail |
| [AppFolio agent connector](https://www.appfolio.com/newsroom/appfolio-connects-realm-x-to-anthropics-claude-2026) | Agent-to-agent access governed by native domain controls | Scoped tool broker; never expose unrestricted service-role SQL or raw tenant records |

Competitor statements are vendor descriptions, not independent performance
benchmarks or proof that equivalent Gabley functionality is absent.

## Implemented in this branch

- Specialist overview, maintenance, compliance, finance and lettings views in
  the agency action centre. Existing authenticated single-agency snapshot is
  used. Deterministic action cards work without model calls.
- Optional specialist model briefing sends only whitelisted numeric metrics
  and timestamp. No names, addresses, free-text certificate fields or history
  in this specialist path. Generic legacy Copilot remains a separate path.
- Quota check before model snapshot work, existing provider timeout retained.
- Session-only, account-scoped recent navigation; discard historical browser
  local-storage entries; never record detail URLs from the sidebar.
- Role-filtered shortcuts for messages, compliance, alerts and buyer documents;
  no new role grants. Command results tied to search and identity, no contact
  emails in results, public listing destinations use publication filters.
- Accessible search dialog title and description, explicit loading feedback,
  device safe-area padding and larger touch controls.
- Regression tests for specialist evidence and role navigation in existing
  CI test suites. No dependency or database migration changes.

## Selected tools and model approach

- [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs)
  and [function calling](https://developers.openai.com/api/docs/guides/function-calling):
  evaluate for typed extraction and approval-gated tools.
- [Claude tool use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/how-tool-use-works)
  and [structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs):
  evaluate for multi-step workflow reasoning and review.
- Current code calls Gemini through the configured Lovable gateway. No new
  model provider, account, credentials or external transfer is activated by
  this release. Compare models using synthetic cases, grounded accuracy,
  refusals, PII leakage, p95 latency and cost per successful task.
- [MCP authorization specification](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/specification/2025-11-25/basic/authorization.mdx):
  least privilege, per-tool authorization and explicit consent.
- [Playwright MCP](https://github.com/microsoft/playwright-mcp) for role/device
  journey QA; [axe-core](https://github.com/dequelabs/axe-core) for automated
  accessibility; [Promptfoo](https://github.com/promptfoo/promptfoo) for model
  evaluation and red teaming. Reviewed public descriptions, not installed or
  run. Prefer pinned reviewed versions, isolated fixtures and synthetic data.

## Release gates, in order

1. Quality, CodeQL and dependency review; enable dependency graph with repo
   administrator and rerun failed review. Do not merge dependency updates
   while the review is inaccessible without an equivalent reviewed process.
2. Verify deployed SHA, isolated role accounts and RLS/storage policies for
   every table and server function, including multi-agency denial and admin MFA.
3. Test keyboard and touch flows at 320, 375, 768, 1024 and 1440px, including
   native Android/iOS safe areas, offline/reconnect and long text.
4. Record actual LCP, INP, CLS and API p95 using representative test data.
   No latency or accessibility compliance claim until measured.
5. Validate property, maintenance, payments, marketplace, Copilot and
   integrations end to end with realistic fixtures; run supplier sandbox
   acceptance before enabling live writes.
6. Extend specialist agents with structured proposals, exact actor and agency
   scope, server-side policy and explicit human approval for consequential
   actions. Store redacted evidence and auditable decision outcomes. No
   autonomous rent collection, legal certification or contractor dispatch.
