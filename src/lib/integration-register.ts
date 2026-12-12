export const INTEGRATION_REGISTER = [
  { title: "Council & planning", status: "Public lookup / official links", requirements: "Postcodes.io district lookup; planning API coverage and council agreements before case exchange.", link: "https://www.planning.data.gov.uk/" },
  { title: "HM Land Registry", status: "Importer in repository; live data unverified", requirements: "Verified production database, import ledger, provenance and licensed source refresh.", link: "https://www.gov.uk/government/statistical-data-sets/price-paid-data-downloads" },
  { title: "Energy certificates", status: "Official source link", requirements: "Authorised EPC data access; match property and certificate identifiers; check expiry.", link: "https://www.gov.uk/find-energy-certificate" },
  { title: "Rightmove / Zoopla", status: "Feed foundations", requirements: "Agency authorisation, partner onboarding, documented feed format and import/removal acknowledgement. No scraping." },
  { title: "WhatsApp Business", status: "Direct link only", requirements: "Approved business number, templates, scoped API access, signed webhooks, consent and conversation delivery evidence." },
  { title: "Telephone relay", status: "Not connected", requirements: "Number pool, carrier account, verified caller routing, signed callbacks, retention rules and test calls. Do not expose underlying numbers in relay mode." },
  { title: "Accounting & open banking", status: "Not verified", requirements: "Authorised OAuth provider, client consent, read-only scope, reconciliation and export checks; no automatic money movement." },
  { title: "Referencing & signatures", status: "Provider settings available", requirements: "Contract, sandbox credentials, signed events, isolated agency mapping, real provider result validation." },
  { title: "DOMUREVA", status: "Scoped receiving foundation", requirements: "Reviewed per-record grant, matching case reference, sender credential selection, audit and live acceptance." },
  { title: "Omniqora", status: "Reviewed, disabled-by-default connector", requirements: "Approved per-agency service grants, exact origin, confirmed data categories, scoped receipt lookup and receiving-system acceptance." },
  { title: "Craftvaro", status: "Reviewed reference preparation", requirements: "Use the work-order reference preview. Receiving-system intake, permission mapping, idempotent job creation and evidence return are not activated." },
  { title: "Gabley Retrofit", status: "Proposed connector", requirements: "Property identity, consented energy-improvement brief, quote approval, evidence return and verification." },
  { title: "Dokuvera", status: "Proposed connector", requirements: "Scoped private document references, revision approval, signed callbacks and revocation." },
  { title: "AI Construction / Quantivara", status: "Proposed connectors", requirements: "Review-only project and cost briefs, versioned quantity/cost evidence and approved handover." },
  { title: "Premisora / Immoviq / YourFirstFlip", status: "Proposed connectors", requirements: "Property and research references, provenance, planning or investment review and explicit consent." },
  { title: "TaxNuvia / Zoryn Pay", status: "Proposed connectors", requirements: "Separate ledgers, approved accounting/payment scopes, reconciliation, compliance and provider acceptance." },
  { title: "LeadLens / Skillfinch / Insure360", status: "Proposed connectors", requirements: "Purpose-specific consent, approved scopes, lawful referrals and receiving-system acceptance." },
  { title: "AI / MCP / agentic workflows", status: "Constrained AI foundations", requirements: "Provider/model approval, least-privilege tools, source evidence, cost caps, no autonomous regulated decisions or data writes." },
  { title: "Stripe / Resend / Google Maps", status: "Existing adapters; live unverified", requirements: "Correct production secrets, sender/domain verification, signed events, restricted map keys and end-to-end acceptance." },
] as const;

export function filterIntegrationRegister(query: string) {
  const term = query.trim().toLowerCase().slice(0, 120);
  return INTEGRATION_REGISTER.filter(item => !term ||
    [item.title, item.status, item.requirements].some(value => value.toLowerCase().includes(term)));
}
