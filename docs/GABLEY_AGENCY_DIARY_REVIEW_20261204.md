# Gabley agency diary — competitor and wiring review

## Baseline and scope

PR #37 portal release merged at c86694566946c563b982cab0c32baa9584cc01f8. Quality and CodeQL passed; GitHub dependency review failed with an API permission error. No dependency changes. Selected diary, inspection, navigation, work-order, generated database types and prior release sources reviewed; not an exhaustive live product audit.

## Competitor benchmarks

| Source | Benchmark | Gabley development |
|---|---|---|
| [Street calendar sync](https://street.co.uk/product/index/calendar-sync-diary-management), [viewing management](https://street.co.uk/product/index/viewing-management) | Team schedules, day/week views, external calendar sync, feedback and reminders | Agency selection and day/7-day views, recorded feedback; external calendar sync and notifications remain outstanding |
| [Reapit Go](https://www.reapit.com/platform/reapit-go) | Mobile diary, linked property and contact records, appointment edits and follow-up | Existing viewings and maintenance records combined; field communications and contact linkage require next iteration |
| [Alto mobile](https://support.altosoftware.co.uk/hc/en-gb/articles/5048146243871-Alto-on-mobile), [diary booking](https://support.altosoftware.co.uk/hc/en-gb/articles/5048167024543-Booking-a-viewing-via-the-diary), [follow-up](https://support.altosoftware.co.uk/hc/en-gb/articles/5051671760671-Adding-follow-up-notes-and-feedback-for-viewings) | Role-filtered diaries, linked applicant/property, feedback and separate private notes | Agency listing-linked bookings, ownership restrictions, existing feedback enum and notes; separate internal/vendor disclosure model not implemented |

These are documented vendor capabilities, not independent benchmark scores.

## Implemented

- Replace existing viewings route (no new route grant) with day/7-day agency diary using real viewings and scheduled work orders, including inspection category. Group by UK calendar day, filter by type, own assigned viewings, cancellation visibility.
- Agency scope on all server operations, agent/admin role and membership checks, admin MFA. Agency owners/managers or assigned/booking agents can edit; RLS remains authoritative.
- New viewing has a selected published listing in the agency, verified property linkage, assigned logged-in agent, future appointment, bounded duration, pending confirmation and stable request ID. Retry checks prior request data before returning existing booking. No automatic messages.
- Existing active viewing reschedule checks current record version and visible overlapping appointments sharing property/listing/agent; resets confirmation to pending. Final outcomes retained; completion/no-show requires appointment to start. Feedback uses existing enum, not a new offer or vendor notification.
- Preserve notes and show read-only outcome for other agents. Notes are not promised private; do not put private-only content into existing shared field.
- Inspection overview has explicit loading/error/retry states and separates cancelled from open work.
- Mobile agent tab now prioritises Diary; Lettings pipeline remains accessible in the full menu. Responsive day/week cards, safe form scroll and touch controls.
- Regression tests cover calendar boundaries, conflict detection, viewing lifecycle and route navigation.

## Gaps and acceptance

- Database transaction or exclusion constraints are necessary to prevent simultaneous cross-client bookings, including cross-agency staff availability. Current checks cover RLS-visible active viewings in the chosen agency only; maintenance durations and external calendar busy times are not known.
- Records without agency attribution are intentionally excluded. Review legacy data before migrating; no production data updates performed.
- Booking currently assigns to the signed-in agent. Add explicit agency team assignment and branch diary only after verifying user/team/branch schema and RLS.
- Valuations, external calendars, vendor/applicant confirmation, reminders, communication journals, separate private notes and offer conversion require verified integrations and schema/permission design.
- Test 320/375/430 px mobile, 768/1024 px tablet and 1280/1440 px desktop, portrait/landscape, slow network, keyboard focus, long text, date picker, UK daylight-saving transitions, account switching and real Android/iOS WebViews. Source responsive layouts are not screenshots or measured accessibility compliance.
- Verify authenticated agents, managers, viewer/accounts denials, administrator MFA, cross-agency record denial and booking retry with real test fixtures. Live RLS and database concurrency remain outstanding.
- Prioritise transactional maintenance quote/approval/invoice workflow, branch reporting, external calendar sync, AI proposals and secure provider/MCP acceptance next.
- No dependency, schema, live booking, notification or financial transaction changes.
