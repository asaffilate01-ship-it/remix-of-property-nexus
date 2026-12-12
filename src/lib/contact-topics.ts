export const CONTACT_TOPICS = ["demo", "migration", "pricing", "support", "press", "accountant_partner", "council_partner", "developer_partner", "service_partner", "agent_partner"] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];
export const CONTACT_TOPIC_LABELS: Record<ContactTopic, string> = {
  demo: "A product demo", migration: "CRM migration", pricing: "Pricing", support: "Account support", press: "Press / general partnerships",
  accountant_partner: "Accountant / tax practice partnership", council_partner: "Council / housing partnership", developer_partner: "Property developer partnership", service_partner: "Surveyor / contractor / professional partner", agent_partner: "Estate / letting agency partnership",
};
export const PARTNER_PATHWAYS = [
  { topic: "agent_partner", title: "Estate & letting agents", description: "Discuss direct listing supply, CRM migration, agency onboarding and branch requirements." },
  { topic: "accountant_partner", title: "Accountants & tax practices", description: "Discuss landlord referrals, client-authorised rental records, statement exports and accounting integration requirements." },
  { topic: "council_partner", title: "Councils & housing teams", description: "Discuss landlord engagement, property requirements, licensing, housing referrals and procurement. No applicant records at this stage." },
  { topic: "developer_partner", title: "Developers & investors", description: "Discuss development inventory, new homes, project referrals and verified property intelligence." },
  { topic: "service_partner", title: "Surveyors & service professionals", description: "Discuss repairs, surveys, retrofit, conveyancing and professional-service referrals." },
] as const;
export function isContactTopic(value: unknown): value is ContactTopic {
  return typeof value === "string" && CONTACT_TOPICS.some(topic => topic === value);
}
