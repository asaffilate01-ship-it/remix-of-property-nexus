# Gabley repair reference and quality — 12 December 2026
- Manager-only server function verifies active caller permissions, platform-admin security, current work-order version, agency membership and property/optional tenancy association with caller-scoped Supabase access.
- Closed and emergency repairs are excluded from this review workflow. Emergency issues retain their direct safety pathway. The preview is read-only, contains only Craftvaro's existing source reference fields, and cannot send a job or approval.
- The work-order UI makes this distinction explicit; a user may copy the reference for authorised integration testing. It is not a dispatched job or proof of receiving-system permissions.
- Quality CI now exercises every checked-in Node regression test rather than the former subset, after generated routes/build and TypeScript. Existing migration, dependency and security gates remain.
- Next activation work: authenticated and explicitly authorised source-to-Craftvaro intake, persistent grant/mapping, idempotent creation, human quote approval, signed acknowledgement and evidence return. No live migration, dispatch or provider calls.
