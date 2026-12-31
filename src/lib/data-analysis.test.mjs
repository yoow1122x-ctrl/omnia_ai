import assert from "node:assert/strict";
import test from "node:test";
import { analyzeCsvBuffer, analyzeCsvRows } from "./data-analysis.ts";

test("analysis computes numeric and category summaries without losing quoted CSV values", async () => {
  const source = 'Name,Revenue,Region\n"Acme, Inc.",10,West\nBeta,20,West\nGamma,,East\n';
  const result = await analyzeCsvBuffer(Buffer.from(source));
  assert.equal(result.rowCount, 3);
  assert.deepEqual(result.headers, ["Name", "Revenue", "Region"]);
  assert.equal(result.preview[0].cells[0], "Acme, Inc.");
  assert.equal(result.columns[1].type, "number");
  assert.equal(result.columns[1].missing, 1);
  assert.equal(result.columns[1].average, 15);
  assert.deepEqual(result.columns[2].chartPoints, [
    { label: "West", value: 2 },
    { label: "East", value: 1 },
  ]);
});

test("duplicate and blank headings are normalized and invalid dimensions are rejected", () => {
  const result = analyzeCsvRows(["", "Score", "score"], [["A", "1", "2"]]);
  assert.deepEqual(result.headers, ["Column 1", "Score", "score (2)"]);
  assert.throws(() => analyzeCsvRows(Array.from({ length: 101 }, (_, index) => `C${index}`), [["x"]]), /columns/);
  assert.throws(() => analyzeCsvRows(["value"], []), /no data rows/);
});
