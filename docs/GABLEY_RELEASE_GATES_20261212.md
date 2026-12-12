# Gabley release gates — 12 December 2026

Scope: P0/P1 foundation, builds on PR #51. No live DB/provider changes.

- CI runs every tests/*.test.ts file after migration verification, build and typecheck. Existing granular commands remain for debugging.
- Transactional email links and canonical URLs reject alternate slashes/control characters and enforce same origin.
- AI defaults to disabled; explicit direct OpenAI/Gemini or explicitly selected legacy gateway only. Configure approved provider before enabling AI features.
- DOMUREVA no longer accepts the unrestricted global bearer. Provision a random base64url token (at least 32 random bytes) on the sending service and its SHA-256 hex digest in Gabley's server-only DOMUREVA_SYNC_GRANTS JSON array. Each grant binds the exact agency, opportunity and approved case. Revoke by removing the grant and redeploying. Existing case binding cannot be replaced. Timestamp and optimistic concurrency checks remain. No grants means disabled. This configuration-based narrow pilot is not a general partner gateway: durable consent, issuance, event deduplication, audit and revocation UI still require a tested database design. Sender needs corresponding per-record credential selection before activation.

- Production preflight and confirmed Land Registry importer pin the exact hosted Gabley project. Both client/server URLs must match the approved host; dry-run imports require no credentials. The successful 7 December scheduled job skipped its download/import steps because the database secrets were absent. A green skipped run is not import evidence.
- Tracked .env keys were reviewed by name and known secret prefixes without printing values; they contain browser/public configuration, not an obvious server key. Keep restrictions verified and move deployment configuration into the hosting environment before removing tracked defaults. Historical secret scanning remains necessary.

## Outstanding production and repository gates
- Dependency review returned HTTP 403 on PR #51, despite contents:read. Repository administrator must verify Settings → Advanced Security → Dependency graph, enable if needed, and rerun checks. Do not disable dependency review or treat CodeQL as equivalent.
- PRs #52/#53 propose broad major dependency updates; isolate compatible upgrades and verify lockfile/registry, native CLI, full regression, production build and both audits.
- Gabley project klroruhutndtvxsapvcb is not available through the connected Supabase account. No live RLS, storage, migrations, payments, partner consent or provider acceptance verified. Do not use DISHBEE as a substitute.
- Verify deployment origin/SHA, device/browser journeys and signed app packaging. No live AI or partner transfer performed.

## Reconciled follow-up
- Reconcile reviewed Craftvaro reference PR #54 into #51 without replacing the expanded test command or project protection. Reference-only, no receiving-system activation.
- Refine role-specific mobile tabs, add native haptic feedback and dispose asynchronous hardware-back listeners correctly. Keep full menu and route authorization. Signed builds and real-device tests remain outstanding.
- Expand searchable provider inventory and optional service enquiry catalogue; distinguish proposed, review-only and configured foundations from real delivery.
- Bound Stripe webhook request bytes and signature size before verification; no live payment changes.

## Native security candidate — 12 December
- Upstream Capacitor 8.7.1 fixes the CLI's tar requirement and includes the 8.7.0 native bridge security fix. Pinned core, CLI, Android and iOS together at 8.7.1, without adopting the incompatible grouped major upgrades.
- Registry-generated lockfile records from isolated runner job 150722061873 were installation-tested (`npm ci --ignore-scripts`, Capacitor CLI reported 8.7.1). That isolated run failed because it typechecked before regenerating the stale route tree; normal Quality CI builds before typecheck and must pass on the actual commit. Candidate audit had no high/critical findings, four moderate PWA-related findings remain.
- No temporary candidate workflow is included in this PR. No native packaging or device verification has been performed.

## Deal workspace and controlled AI review
- Correct deal scenario economics: a negative surplus is preserved even when the proposed fee is zero. UI recalculates from recorded inputs and reports a shortfall rather than relying on stale stored economics. Estimates are not valuations.
- Omniqora is disabled unless explicitly activated with per-agency/tenant credentials and approved exact HTTPS origin. Former shared token is not accepted. External starts require caller-scoped agency management, current opportunity version and reviewed categories. No raw title, postcode, source references, investor identities or private notes are sent. Up to 25 numeric candidate summaries may be sent after review. Response metadata is bounded; status requires local opportunity/run association; no automatic output execution.
- The minimized v3 contract requires receiver compatibility testing, separately approved credentials and data-processing terms. The deterministic request key is a header, not proof of receiver idempotency; uncertain writes require operator reconciliation, not blind retry. No actual model calls, transfers or database migrations performed.

## HMLR integrity and operator evidence
- Confirmed imports validate the complete CSV into a private temporary normalized batch spool before connecting to the database. Enforce release date/row limits, UTF-8 decoding and quality threshold, including sale dates within the accepted SQL range. Dry-run reports valid records but zero applied writes. Full national import requires disk space for both source and normalized spool.
- Require exact returned applied/ignored counts from each RPC; don't infer success from missing receipts. The database RPC remains per-batch atomic, not globally atomic. A failed or uncertain batch requires reconciliation; prior accepted batches may remain. No claim of live import.
- Manual workflow fails when credentials are absent; scheduled runs warn and summarise that no import occurred. Incorrect project fails before download. Summary marks completion only after verified receipt counts.
