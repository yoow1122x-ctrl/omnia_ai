import assert from "node:assert/strict";
import test from "node:test";
import { parseGeneratedResponse } from "./generation-response.ts";

const project = {
  name: "Portfolio",
  summary: "A responsive portfolio",
  files: [
    { path: "src/App.jsx", content: "export default function App() { return <main />; }" },
    { path: "src/styles.css", content: "main { display: grid; }" },
  ],
};

test("skips unrelated JSON before the generated project", () => {
  const response = `Generation status: {"state":"complete"}\n\n${JSON.stringify(project)}`;

  assert.deepEqual(parseGeneratedResponse(response, "Fallback"), project);
});

test("normalizes a JSON file map inside a fenced block", () => {
  const response = `Project ready:\n\`\`\`json\n${JSON.stringify({
    project: {
      name: "Mapped project",
      summary: "Project files returned as a map",
      files: {
        "src/App.jsx": "export default function App() { return <main />; }",
        "src/styles.css": "main { display: grid; }",
      },
    },
  })}\n\`\`\``;
  const result = parseGeneratedResponse(response, "Fallback");

  assert.equal(result.name, "Mapped project");
  assert.deepEqual(result.files, [
    { path: "src/App.jsx", content: "export default function App() { return <main />; }" },
    { path: "src/styles.css", content: "main { display: grid; }" },
  ]);
});

test("reports an empty generation explicitly", () => {
  assert.throws(() => parseGeneratedResponse(" \n ", "Fallback"), /empty response/i);
});
