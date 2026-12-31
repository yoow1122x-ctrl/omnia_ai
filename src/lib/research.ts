import { z } from "zod";

export type ResearchSource = {
  id: string;
  title: string;
  url: string;
  excerpt: string;
  publishedAt: string | null;
};

export type ResearchFinding = { claim: string; sourceIds: string[] };
export type ResearchReport = {
  summary: string;
  findings: ResearchFinding[];
  limitations: string[];
  sources: ResearchSource[];
};

const providerResponseSchema = z.object({
  results: z.array(z.object({
    title: z.string().optional(),
    url: z.string().optional(),
    content: z.string().optional(),
    published_date: z.string().nullable().optional(),
  }).passthrough()).optional(),
}).passthrough();

export function normalizeResearchSources(raw: unknown): ResearchSource[] {
  const parsed = providerResponseSchema.safeParse(raw);
  if (!parsed.success) return [];
  const sources: ResearchSource[] = [];
  for (const result of parsed.data.results ?? []) {
    if (typeof result.url !== "string" || typeof result.title !== "string" || typeof result.content !== "string") continue;
    let url: URL;
    try {
      url = new URL(result.url);
    } catch {
      continue;
    }
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) continue;
    sources.push({
      id: `S${sources.length + 1}`,
      title: result.title.trim().slice(0, 300) || url.hostname,
      url: url.toString(),
      excerpt: result.content.trim().slice(0, 6000),
      publishedAt: typeof result.published_date === "string" ? result.published_date.slice(0, 40) : null,
    });
    if (sources.length === 8) break;
  }
  return sources;
}

const synthesisSchema = z.object({
  summary: z.string().trim().min(1).max(4000),
  findings: z.array(z.object({
    claim: z.string().trim().min(1).max(1200),
    sourceIds: z.array(z.string().max(8)).max(8),
  })).max(12),
  limitations: z.array(z.string().trim().min(1).max(500)).max(6),
});

export function validateResearchSynthesis(raw: string, sources: ResearchSource[]): Omit<ResearchReport, "sources"> {
  const candidate = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let value: unknown;
  try {
    value = JSON.parse(candidate);
  } catch {
    throw new Error("The research synthesis was not valid JSON.");
  }
  const parsed = synthesisSchema.safeParse(value);
  if (!parsed.success) throw new Error("The research synthesis did not match the required report format.");
  const availableIds = new Set(sources.map((source) => source.id));
  const findings = parsed.data.findings.map((finding) => ({
    claim: finding.claim,
    sourceIds: [...new Set(finding.sourceIds)].filter((id) => availableIds.has(id)),
  })).filter((finding) => finding.sourceIds.length > 0);
  return {
    summary: parsed.data.summary,
    findings,
    limitations: parsed.data.limitations,
  };
}
