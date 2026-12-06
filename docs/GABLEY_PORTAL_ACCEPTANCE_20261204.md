# Portal release and field-workflow acceptance — 4 December 2026

## Scope

PR #36 marketplace release is merged at e3c75c2ee3040222734efb6531a2aa5e6bb4601a. This follow-up reviews and changes the portal channel, listing-level feed operations, token endpoint, feed builders and provider settings source. It does not establish live partner certification or production database assurance.

## Competitor benchmark

- [Street Agent App](https://street.co.uk/product/agent-apps) and [feature index](https://street.co.uk/product/index): field diary, branch calendar, linked client communication and immediate viewing feedback. Next: a consolidated agenda and role-specific mobile workflow.
- [Reapit portal support](https://reapit.atlassian.net/wiki/spaces/RW/pages/88047663/Missing+property+on+a+portal+or+company+website+UK+only): separate submission from partner processing, show actionable publication exceptions.
- [Estates IT real-time feeds](https://www.estatesit.com/property-realtime-data-feeds): multiple portal formats, restricted publisher permissions and audit logging.
- [PropertyPal feed setup](https://www.propertypal.com/faq/agent-faq/property-listingsproperty-listings/can-i-set-up-a-feed-to-upload-our-propertiescan-i-set-up-a-feed-to-upload-our-properties): partner acceptance and format support matter; a feed endpoint alone is not an approved integration.

These are vendor-documented capabilities rather than independent benchmarks.

## What is wired in this branch

- Agency owner/manager and agent/admin role checks, explicit agency selection; MFA for platform admin.
- Existing agency-wide feed channel CRUD and token rotation; ambiguous duplicates refused instead of choosing a branch arbitrarily.
- Listing-level manual queue/exclude controls. The server verifies agency scope, channel scope and eligible publication data. A successful local write is not a successful partner delivery.
- Tokenised feed generation: service-role read is restricted by listing agency, branch and status; only included, eligible records; no shared caching; no raw provider response disclosure.
- External adapters retain BLM/XML feed serialization but unverified direct API push is deliberately unavailable. Own website uses the JSON feed and website publication flag. Only ordinary GBP sale and rent data with a recorded non-POA price are eligible for external feeds pending format certification. Private or relative media paths are omitted rather than inventing public URLs. Partner pickup and media access remain unverified.
- Provider configuration now uses selected agency scope; arbitrary custom endpoint overrides are refused by the settings handler. This does not certify or harden every existing runtime provider request.
- Responsive settings cards, tabs, listing dialogs, error/retry states and secret URL reveal/rotate controls.

## Gaps / live acceptance

| Priority | Requirement |
|---|---|
| P0 | Inspect and enforce live RLS and service-role paths; confirm agency and branch permissions with separate test accounts, including direct API denial. Review legacy auto-publish triggers, old queued records, existing provider endpoint configuration and old workflow RPC grants. No schema change has been applied. |
| P0 | Bind partner credentials to an approved agency/account/branch using a server-owned registry. Certify payloads and support provider receipts, retry/idempotency and explicit remove acknowledgements before restoring direct push. |
| P1 | Check 320/375/430px phone, 768/1024px tablet and 1280/1440px desktop at keyboard and touch; verify long labels, dialog scroll, safe areas, focus, and responsive navigation. Physical-device and live-browser verification outstanding. |
| P2 | Unified viewings/maintenance/valuation agenda, field feedback, role-safe contacts and branch scheduling. Existing modules should be linked rather than duplicated. |
| P3 | Maintenance quotes, landlord approvals, invoice evidence, branch profitability and completed bank reconciliation. |
| P4 | Provider test credentials, signed media delivery and full partner feed acceptance. Verify that old tokens fail after rotation, including CDN behaviour. Feed requests do not prove publication; omission may not prove partner removal. |
| P5 | Approval-controlled AI proposals, model evaluation, least-privilege MCP tools, secure native push and offline workflow acceptance. |

Repository source and automated tests are not a substitute for a live RLS audit, production deployment smoke, external provider acceptance, measured performance or app-store approval. No external calls, live listings, provider credentials or production database policies were changed during this source-development batch.
