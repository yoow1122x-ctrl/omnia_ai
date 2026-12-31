import assert from "node:assert/strict";
import test from "node:test";
import { AI_MODES, resolveAiMode } from "./modes.ts";

test("assistant modes have distinct instructions and resolve safely", () => {
  const expectedModes = ["writer", "developer", "research", "business", "study", "translation", "creative", "productivity"];
  for (const mode of expectedModes) assert.ok(AI_MODES[mode].instruction.length > 40);
  assert.equal(new Set(expectedModes.map((mode) => AI_MODES[mode].instruction)).size, expectedModes.length);
  assert.equal(resolveAiMode(null), "general");
  assert.equal(resolveAiMode("unknown"), "general");
  assert.equal(resolveAiMode("__proto__"), "general");
  assert.equal(resolveAiMode("business"), "business");
});
