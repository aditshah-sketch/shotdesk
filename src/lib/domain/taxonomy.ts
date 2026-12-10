// Controlled, versioned newsroom taxonomy. IDs are stable; labels and
// definitions are display data. Translated display names live in the UI
// message catalogues under "tax.<id>" so editions never change the IDs.

export const TAXONOMY_VERSION = "2026-12-10.1";

export interface Subsection {
  id: string;
  label: string;
  definition: string;
}
export interface Section {
  id: string;
  label: string;
  definition: string;
  subsections: Subsection[];
}

const sub = (id: string, label: string, definition: string): Subsection => ({ id, label, definition });

export const TAXONOMY: Section[] = [
  {
    id: "public-safety",
    label: "Public safety and emergencies",
    definition: "Immediate threats to life or property and the response to them.",
    subsections: [
      sub("public-safety.fire-rescue", "Fire and rescue", "Fires, rescues and fire-service operations."),
      sub("public-safety.accidents", "Accidents", "Unintentional collisions, crashes, explosions and industrial accidents."),
      sub("public-safety.structural-collapse", "Structural collapse", "Buildings, bridges or structures failing."),
      sub("public-safety.missing-persons", "Missing persons", "People reported missing and searches for them."),
      sub("public-safety.disaster-response", "Disaster response", "Evacuations, relief and recovery after disasters."),
    ],
  },
  {
    id: "crime-justice",
    label: "Crime and justice",
    definition: "Alleged offences, policing and the courts.",
    subsections: [
      sub("crime-justice.allegations", "Allegations and investigations", "Reported or alleged offences under investigation."),
      sub("crime-justice.arrests-charges", "Arrests and charges", "Detentions, arrests and formal charges."),
      sub("crime-justice.court-proceedings", "Court proceedings", "Hearings, bail, trials in progress."),
      sub("crime-justice.judgments", "Judgments", "Verdicts, convictions, acquittals and sentences."),
    ],
  },
  {
    id: "government-politics",
    label: "Government and politics",
    definition: "Elections, lawmaking and the conduct of government.",
    subsections: [
      sub("government-politics.elections", "Elections", "Campaigns, polling and results."),
      sub("government-politics.legislation", "Legislation", "Bills, laws and legislative votes."),
      sub("government-politics.policy", "Policy decisions", "Executive decisions and policy announcements."),
      sub("government-politics.administration", "Public administration", "Running of public bodies and services."),
      sub("government-politics.diplomacy", "Diplomacy", "Relations between governments."),
    ],
  },
  {
    id: "conflict-security",
    label: "Conflict and security",
    definition: "Armed conflict, unrest and national security.",
    subsections: [
      sub("conflict-security.armed-conflict", "Armed conflict", "Hostilities between armed groups or states."),
      sub("conflict-security.civil-unrest", "Civil unrest", "Riots, violent protests and clashes."),
      sub("conflict-security.defence", "Defence", "Military policy, exercises and procurement."),
      sub("conflict-security.peace-negotiations", "Peace negotiations", "Ceasefires, talks and agreements."),
    ],
  },
  {
    id: "transport-infrastructure",
    label: "Transport and infrastructure",
    definition: "Movement of people and goods, and the networks that serve them.",
    subsections: [
      sub("transport-infrastructure.road-restrictions", "Road restrictions", "Closures, diversions and reopening of roads."),
      sub("transport-infrastructure.rail-metro", "Rail and metro", "Train and metro services and stations."),
      sub("transport-infrastructure.aviation", "Aviation", "Airports, flights and air safety."),
      sub("transport-infrastructure.ports", "Ports", "Ports, shipping and waterways."),
      sub("transport-infrastructure.utilities-outages", "Utilities and outages", "Power, water, telecoms and their outages."),
    ],
  },
  {
    id: "weather-environment",
    label: "Weather and environment",
    definition: "Weather, natural hazards and the environment.",
    subsections: [
      sub("weather-environment.forecasts-warnings", "Forecasts and warnings", "Predicted conditions and official warnings."),
      sub("weather-environment.observed-weather", "Observed weather", "Weather that has actually occurred."),
      sub("weather-environment.flooding-hazards", "Flooding and natural hazards", "Floods, landslides, earthquakes, cyclones."),
      sub("weather-environment.pollution", "Pollution", "Air, water and soil pollution."),
      sub("weather-environment.conservation", "Conservation", "Wildlife, habitats and protected areas."),
    ],
  },
  {
    id: "health",
    label: "Health",
    definition: "Public health and healthcare.",
    subsections: [
      sub("health.advisories", "Public health advisories", "Official health guidance and alerts."),
      sub("health.outbreaks", "Outbreaks", "Disease outbreaks and case counts."),
      sub("health.services", "Healthcare services", "Hospitals, clinics and access to care."),
      sub("health.research", "Medical research", "Studies, trials and findings."),
    ],
  },
  {
    id: "business-economy",
    label: "Business and economy",
    definition: "Companies, markets and the economy.",
    subsections: [
      sub("business-economy.companies", "Companies", "Corporate news and results."),
      sub("business-economy.markets", "Markets", "Stocks, currencies and commodities."),
      sub("business-economy.employment", "Employment", "Jobs, layoffs and labour."),
      sub("business-economy.economic-policy", "Economic policy", "Budgets, rates and fiscal policy."),
      sub("business-economy.trade", "Trade", "Imports, exports and trade agreements."),
    ],
  },
  {
    id: "science-technology",
    label: "Science and technology",
    definition: "Research, space and technology.",
    subsections: [
      sub("science-technology.discoveries", "Research discoveries", "New scientific findings."),
      sub("science-technology.space", "Space", "Space missions and astronomy."),
      sub("science-technology.products", "Technology products", "Devices, software and launches."),
      sub("science-technology.digital-services", "Digital services", "Online platforms and their outages."),
    ],
  },
  {
    id: "education",
    label: "Education",
    definition: "Schools, universities and examinations.",
    subsections: [
      sub("education.schools", "Schools", "Primary and secondary schooling."),
      sub("education.higher-education", "Higher education", "Colleges and universities."),
      sub("education.exams-admissions", "Exams and admissions", "Examinations, results and admissions."),
      sub("education.policy", "Education policy", "Government education decisions."),
    ],
  },
  {
    id: "sport",
    label: "Sport",
    definition: "Sporting events and organisations.",
    subsections: [
      sub("sport.fixtures", "Fixtures", "Upcoming matches and events."),
      sub("sport.results", "Results", "Outcomes of matches and events."),
      sub("sport.tournaments", "Tournaments", "Multi-event competitions."),
      sub("sport.governance", "Governance", "Sporting bodies, rules and disputes."),
    ],
  },
  {
    id: "society-culture",
    label: "Society and culture",
    definition: "Community life, arts and heritage.",
    subsections: [
      sub("society-culture.community", "Community affairs", "Local community matters."),
      sub("society-culture.arts-entertainment", "Arts and entertainment", "Film, music, arts."),
      sub("society-culture.public-events", "Public events", "Festivals, gatherings, ceremonies."),
      sub("society-culture.heritage", "Heritage", "Historic sites and traditions."),
    ],
  },
  {
    id: "other",
    label: "Other or unresolved",
    definition: "Use when evidence does not support a more specific desk.",
    subsections: [
      sub("other.emerging", "Emerging topic", "A real topic without a fitting desk yet."),
      sub("other.insufficient-evidence", "Insufficient evidence", "Not enough evidence to classify."),
    ],
  },
];

const sectionById = new Map(TAXONOMY.map((x) => [x.id, x]));
const subById = new Map(TAXONOMY.flatMap((x) => x.subsections.map((y) => [y.id, { section: x, subsection: y }] as const)));

export function getSection(id: string) {
  return sectionById.get(id);
}
export function getSubsection(id: string) {
  return subById.get(id);
}

/** A subsection is valid only as a child of its own section. */
export function isValidPair(sectionId: string, subsectionId: string): boolean {
  return subById.get(subsectionId)?.section.id === sectionId;
}

export interface TaxonomyChoice {
  sectionId: string;
  subsectionId: string;
}

/** Coerce a model proposal into a valid pair; invalid proposals become Other/Insufficient evidence. */
export function coerceTaxonomy(sectionId: string | null | undefined, subsectionId: string | null | undefined): TaxonomyChoice & { coerced: boolean } {
  if (subsectionId && subById.has(subsectionId)) {
    const parent = subById.get(subsectionId)!.section.id;
    return { sectionId: parent, subsectionId, coerced: parent !== sectionId };
  }
  if (sectionId && sectionById.has(sectionId) && sectionId !== "other") {
    // Section known, subsection missing/invalid: keep the section, but there is no evidence for a child.
    return { sectionId: "other", subsectionId: "other.insufficient-evidence", coerced: true };
  }
  return { sectionId: "other", subsectionId: "other.insufficient-evidence", coerced: true };
}

export const REACH = ["local", "city-district", "subnational", "national", "international", "unknown"] as const;
export const STAGES = ["scheduled", "breaking", "developing", "follow-up", "resolved", "unknown"] as const;
export const PRIORITIES = ["urgent", "elevated", "routine", "undetermined"] as const;
export const CLAIM_STATUS = ["script-only", "attributed", "corroborated", "disputed", "unknown"] as const;
export type Reach = (typeof REACH)[number];
export type Stage = (typeof STAGES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type ClaimStatus = (typeof CLAIM_STATUS)[number];

/**
 * Geographic reach is the evidenced affected area. Coverage by national or
 * international media is not evidence of a wider affected area.
 */
export function reachFromEvidence(input: { proposed: Reach; affectedAreaEvidence: boolean; basis: string }): { reach: Reach; note: string | null } {
  if (input.proposed === "unknown") return { reach: "unknown", note: null };
  if (!input.affectedAreaEvidence && (input.proposed === "national" || input.proposed === "international")) {
    return { reach: "unknown", note: `Proposed ${input.proposed} reach was not supported by evidence of the affected area (${input.basis}). Media coverage alone cannot establish reach.` };
  }
  return { reach: input.proposed, note: null };
}

/** Urgent needs a concrete, sourced reason (e.g. an active evacuation order), never dramatic wording alone. */
export function validatePriority(p: Priority, reason: string | null | undefined, hasSourcedInstruction: boolean): { priority: Priority; note: string | null } {
  if (p === "urgent" && (!reason || !hasSourcedInstruction)) {
    return { priority: "undetermined", note: "Urgent priority needs a sourced, active instruction or threat; dramatic wording alone does not qualify." };
  }
  if ((p === "urgent" || p === "elevated") && !reason) return { priority: "undetermined", note: "Priority needs a stated reason." };
  return { priority: p, note: null };
}
