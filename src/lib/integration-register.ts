export const INTEGRATION_REGISTER = [
  { title: "Council & planning", status: "Public lookup / official links", requirements: "Postcodes.io district lookup; planning API coverage and council agreements before case exchange.", link: "https://www.planning.data.gov.uk/" },
  { title: "HM Land Registry", status: "Importer in repository; live data unverified", requirements: "Verified production database, import ledger, provenance and licensed source refresh.", link: "https://www.gov.uk/government/statistical-data-sets/price-paid-data-downloads" },
  { title: "Energy certificates", status: "Official source link", requirements: "Authorised EPC data access; match property and certificate identifiers; check expiry.", link: "https://www.gov.uk/find-energy-certificate" },
  { title: "Rightmove / Zoopla", status: "Feed foundations", requirements: "Agency authorisation, partner onboarding, documented feed format and import/removal acknowledgement. No scraping." },
  { title: "WhatsApp Business", status: "Direct link only", requirements: "Approved business number, templates, scoped API access, signed webhooks, consent and conversation delivery evidence." },
  { title: "Telephone relay", status: "Not connected", requirements: "Number pool, carrier account, verified caller routing, signed callbacks, retention rules and test calls. Do not expose underlying numbers in relay mode." },
  { title: "Accounting & open banking", status: "Not verified", requirements: "Authorised OAuth provider, client consent, read-only scope, reconciliation and export checks; no automatic money movement." },
  { title: "Referencing & signatures", status: "Provider settings available", requirements: "Contract, sandbox credentials, signed events, isolated agency mapping, real provider result validation." },
  { title: "DOMUREVA / Omniqora", status: "Server configuration foundations", requirements: "Verified target URL, scoped service token, tenant binding, reviewed request, replay rejection and delivery evidence." },
  { title: "Gabley Retrofit / Dokuvera / Craftvaro / Taxnuvia / Skillfinch", status: "Proposed connectors", requirements: "Separate provider agreements, versioned consented payloads, signed webhooks, revocation and acceptance tests." },
  { title: "AI / MCP / agentic workflows", status: "Constrained AI foundations", requirements: "Provider/model approval, least-privilege tools, source evidence, cost caps, no autonomous regulated decisions or data writes." },
  { title: "Stripe / Resend / Google Maps", status: "Existing adapters; live unverified", requirements: "Correct production secrets, sender/domain verification, signed events, restricted map keys and end-to-end acceptance." },
] as const;
