# Compatible dependency reconciliation — 6 December 2026

Current main 2362f65b3d100a9cadc717c9842913d8182da4c7. Reconciles PR #15 and #16 against the current tested tree. Both older grouped Dependabot branches proposed stale sets of dependency changes (including unrelated major upgrades). Do not replace the current manifest or overwrite security patches to merge those branches. The reconciled tree contains only verified within-range security and compatibility changes, not all 65 originally proposed updates.

## Verified npm candidate
Registry-generated lockfile records from workflow job 146098546262, on the read-only candidate branch, passed npm ci --ignore-scripts. No package manifest changes. The candidate updated all four aligned Capacitor packages from 8.5.3 to 8.6.3, TypeScript ESLint from 8.61.0 to 8.74.0 and its required packages, and xcode to 4.0.0, removed obsolete uuid, and introduced required graph entries. 22 lockfile entries changed; retain existing Terser 5.51.4, cross-spawn 7.1.2 and ws 8.23.1. Candidate audit reports 5 findings (4 moderate, 1 high, no critical) versus 14 at baseline. No fake hashes, forced major override, disabled audit or workflow credential escalation. The temporary candidate workflow is excluded from the final tree.

## Release checks
Normal npm ci, native CLI version and lint tooling import check, regression tests, production build, TypeScript, production audit and CodeQL must pass. Native iOS/Android packaging and actual-device acceptance are still unverified. Current native CLI still depends on tar ^7.5.3; its high advisory requires a compatible upstream fix or separately tested major override, not an unverified forced change. Vite PWA/Workbox/glob/minimatch moderate findings require dedicated PWA/offline and cross-platform compatibility validation. Original unrelated Stripe, React, framework, ESLint, TypeScript, icon and UI major proposals remain deliberately deferred to smaller reviewed changes.

Repository Dependency Graph 403 is a separate configuration/permission blocker. Keep dependency-review enabled. No schema, billing, provider, production data or Lovable build changes.
