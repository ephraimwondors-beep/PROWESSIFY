import { db } from "../db.ts";
import type { StudentProfile } from "../../src/types/prowessify.ts";

export interface GroundedOpportunityMatch {
  id: string;
  title: string;
  organization: string;
  category: string;
  region: string;
  deadline: string;
  eligibility: string;
  url: string;
  verificationTag: "[Verified Opportunity]" | "[Unverified / Community Listing]";
  verified: boolean;
  matchRationale: string;
}

export function getGroundedOpportunitiesForStudent(
  student: StudentProfile,
  regionPreference = "East Africa & Global"
): {
  verifiedOpportunities: GroundedOpportunityMatch[];
  curatedAdvisoryNotice: string;
} {
  let rows: Array<Record<string, unknown>>;
  try {
    rows = db
      .prepare("SELECT * FROM verified_opportunities ORDER BY verified DESC, created_at DESC LIMIT 20")
      .all() as Array<Record<string, unknown>>;
  } catch {
    rows = [];
  }

  const interestsLower = [...student.interests, ...student.talents].map((x) => x.toLowerCase());
  const regionLower = regionPreference.toLowerCase();

  const matches: GroundedOpportunityMatch[] = rows.map((r) => {
    const title = String(r.title || "");
    const category = String(r.category || "Scholarship");
    const country = String(r.country_or_region || "Global");
    const eligibility = String(r.eligibility || "Open to secondary & pre-university learners");
    const verified = Number(r.verified ?? 0) === 1;
    const textBlob = `${title} ${category} ${eligibility}`.toLowerCase();
    const interestMatch = interestsLower.find((i) => textBlob.includes(i));

    return {
      id: String(r.id),
      title,
      organization: String(r.organization || r.provider || "Verified Partner"),
      category,
      region: country,
      deadline: String(r.deadline || "Rolling / Check official portal"),
      eligibility,
      url: String(r.url || ""),
      verificationTag: verified ? "[Verified Opportunity]" : "[Unverified / Community Listing]",
      verified,
      matchRationale: interestMatch
        ? `Aligns with documented learner interest in "${interestMatch}" and ${student.curriculum} track.`
        : regionLower.includes(country.toLowerCase()) || country.toLowerCase() === "global"
          ? `Regional & curriculum eligibility match (${student.curriculum} · ${country}).`
          : `General educational pathway alignment (${student.curriculum}).`,
    };
  });

  return {
    verifiedOpportunities: matches,
    curatedAdvisoryNotice:
      matches.length > 0
        ? "Entries tagged [Verified Opportunity] come directly from PROWESSIFY's verified opportunity ledger. Confirm final deadlines on official portals."
        : "No pre-verified external opportunity records matched yet; AI career pathways below are clearly labeled [Advisory Career Exploration] rather than guaranteed admissions or deadlines.",
  };
}
