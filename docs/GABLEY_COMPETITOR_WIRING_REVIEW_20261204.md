# Gabley competitor, functionality and device review — 4 December 2026

## Review scope

GitHub main baseline after PR #35: 7af7d3524839c6521ec3472d0a7976a8a547a633. Selected marketplace, search, map, saved-search worker, listing details, native shell, reporting, portal syndication and previous release source were inspected. Prior to PR #35 the repository contained 535 tracked files; this is an inventory count, not an exhaustive code audit. PR #35 quality and CodeQL passed; dependency review failed with a GitHub API permission error. No dependency changes. Authenticated deployed browser, native device, provider and live database verification were not available in this review.

## Competitor-led priorities

| Competitor / primary source | Relevant capabilities | Gabley priority |
|---|---|---|
| [Rightmove saved searches](https://faq.rightmove.co.uk/support/solutions/articles/7000048758-how-to-register-for-property-alerts) | Saved criteria and matching alerts | Search fidelity, clear opt-in and account continuity |
| [Zoopla map search](https://help.zoopla.co.uk/hc/en-gb/articles/360006033758-How-can-I-search-for-properties-using-Map-view), [mobile feed](https://support.zoopla.co.uk/hc/en-gb/articles/36148051932178-Agent-FAQ-App-Homepage-Update) | Map boundary search, saved homes, discovery recommendations and price drops | Responsive map/list navigation, property comparison, later consent-based recommendations and price history |
| [Street agent app](https://live.street.co.uk/product/agent-apps), [sales CRM](https://api.street.co.uk/product/sales) | Diary, branch schedule, immediate feedback, communications and matching | Field-friendly agendas, feedback, branch permissions and CRM progression |
| [Reapit Go](https://www.reapit.com/platform/reapit-go), [Reapit platform](https://www.reapit.com/platform) | Mobile appointments, records, messaging and client accounts | Unified agenda, linked records, reconciliation and role-based journey QA |
| [Fixflo contractor app](https://www.fixflo.com/support/contractor-app), [quotation workflow](https://contractor-help.fixflo.com/support/solutions/articles/61000271568-providing-quotes) | Multi-agency work, quotations, invoices, evidence, comments | Maintenance quote/approval lifecycle, evidence, push delivery and field UX |
| [Arthur stakeholder apps](https://www.arthuronline.co.uk/support/our-apps) | Dedicated manager, owner, tenant and contractor experiences | Role-specific native navigation, verified quote approval and statements |
| [Alto property management](https://www.altosoftware.co.uk/blog/the-uks-best-property-management-software-for-2026-alto-vs-reapit-vs-street-compared/) | Accounting, certificate automation and AI skills | Human-reviewed workflow execution and verified certificate/provider operations |

Vendor descriptions are benchmarks, not independent product tests or proof that a capability is absent from every competing product.

## Wiring and gap register

| Area | Source wiring / current release | Remaining gaps |
|---|---|---|
| Marketplace | Public listing/search/map handlers, detail route, save button, AI search, offers and lead intake; comparison, query consistency, error/retry and price handling added in this branch | Complete candidate pagination and ranking, commercial/short-let unit semantics, live public API, map and photo provider checks |
| Saved searches | Account-owned server CRUD, local guest storage, scheduled match worker, email queue; filter fidelity and explicit settings added | Geometric/radius alert matching, reliable worker delivery/deduplication at scale, opt-in push and scheduler verification |
| Sales and lettings | CRM routes, matching, viewing, offer and tenancy workflows exist; direct property/contact navigation is merged | End-to-end applicant-to-viewing-to-offer-to-tenancy acceptance; field diary and branch calendar |
| Maintenance | Work-order queues, assignment, shared notes, scheduling and recorded costs; expenditure reports merged | Quote revisions, approvals, invoices, attachment evidence and configurable service targets; no claim that recorded expenditure is paid |
| Financial reporting | Charge allocations, arrears ageing, owner statement and agency report source; bounded data exports | Full receipt-ledger/reconciliation and accountant acceptance, branch attribution and budget audit |
| AI | Existing configured gateway, validated natural-language filters and five read-only briefing modes | Provider credentials and quality/latency evaluation, approval-bound action execution and scoped MCP tools |
| Automations | Reviewed drafts, step validation, conditional claims and run review in merged PR #33 | Database-level atomic enrolment and legacy RPC permissions, live worker/queue testing; webhook/SMS unsupported until safely configured |
| Portal syndication | Channel and feed code exists in portals-core.server.ts and portals.server.ts | P0: resolve agency explicitly, scope selected listing and feed rows to channel agency, confirm persistence and removal receipts; external partner credentials and contracts unverified. Existing source selects listing by ID without an explicit agency predicate. Do not assert live syndication. |
| Security | Existing role gate, RLS migrations, admin MFA checks and source tests | Verify deployed RLS/storage and cross-agency isolation with test accounts; resolve dependency graph permission and validate main release SHA |
| Native | Capacitor shell, status bar, splash, haptics, Android back and browser helper; PWA build | Native project/signing/store submission, deep links, permission prompts, push, offline queues and real iOS/Android acceptance. No store-ready claim. |

## Layout and journey acceptance

- Mobile: 320, 375 and 430 CSS px; grid/map toggle, wrap controls, one-card comparison, safe-area comparison bar, no horizontal page overflow; keyboard and touch target checks.
- Tablet: 768 and 1024 CSS px, portrait and landscape; two-column result/comparison layouts, explicit map, split only from 1024 px; inspect dialog scroll and tap targets.
- Desktop: 1280, 1440 and 1920 CSS px; grid and opt-in split view, map/list focus and price consistency, long titles and loading/error states.
- Verify a listing selection survives filter/view changes while the page stays mounted; when comparison opens query only current published marketplace records. Removed/private listings must not be returned.
- Verify a full postcode and district search (LU1 must not match LU10), URL/back navigation, clear/reset, no inaccurate zero results on failed queries, and price-on-application without numeric disclosure in the comparison.
- Save only the applied search. Radius/drawn-area alerts must not silently broaden to unrelated properties. Confirm signed-out device storage, account identity separation and deliberate opt-in email settings.
- Test native WebView, browser, keyboard-only, slow/failed network and reduced motion. Measure LCP/INP/CLS and API p95 with fixtures. Source layout changes are not device screenshots or measured accessibility/performance compliance.

## Prioritised next releases

1. Portal feed cross-agency protection and verified publication/removal receipts.
2. Live deployment and database access verification, including old workflow RPC restrictions.
3. Maintenance quote/request/revision/approval and invoice lifecycle (transactional schema and tests required).
4. Field-worker appointment agenda, branch calendar and viewing feedback.
5. Price-change history, privacy-controlled personalised marketplace feed, and full filtered search pagination.
6. Provider/MCP tool scope, model evaluation and approval-controlled agent actions.

No live data, schema, dependencies, paid AI requests, or production deployment actions were changed in this marketplace batch. Review and verify the branch's CI before merging.
