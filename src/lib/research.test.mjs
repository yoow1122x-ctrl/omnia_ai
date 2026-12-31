import assert from "node:assert/strict";
import test from "node:test";
import { normalizeResearchSources, validateResearchSynthesis } from "./research.ts";

test("research sources keep only provider-backed HTTP(S) links", () => {
  const sources = normalizeResearchSources({
    results: [
      { title: "Valid result", url: "https://example.com/research", content: "Evidence excerpt", published_date: "2026-01-01" },
      { title: "Unsafe scheme", url: "javascript:alert(1)", content: "Not a source" },
      { title: "Credentials in URL", url: "https://user:pass@example.com/", content: "Not a source" },
    ],
  });
  assert.equal(sources.length, 1);
  assert.equal(sources[0].id, "S1");
  assert.equal(sources[0].url, "https://example.com/research");
});

test("research synthesis citations are restricted to actual search result IDs", () => {
  const sources = normalizeResearchSources({
    results: [{ title: "Source", url: "https://example.com/source", content: "Grounded excerpt" }],
  });
  const result = validateResearchSynthesis("```json\n" + JSON.stringify({
    summary: "A concise summary.",
    findings: [
      { claim: "Supported claim.", sourceIds: ["S1"] },
      { claim: "Unsupported claim.", sourceIds: ["S999"] },
    ],
    limitations: ["The results may not cover every perspective."],
  }) + "\n```", sources);
  assert.deepEqual(result.findings, [{ claim: "Supported claim.", sourceIds: ["S1"] }]);
  assert.throws(() => validateResearchSynthesis("not JSON", sources));
});
