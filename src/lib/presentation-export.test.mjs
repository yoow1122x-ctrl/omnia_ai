import assert from "node:assert/strict";
import test from "node:test";
import { createPresentationHtml, createPresentationMarkdown, presentationFileName } from "./presentation-export.ts";

test("presentation exports preserve content while escaping active HTML", () => {
  const deck = {
    title: "Plan <script>",
    theme: "violet",
    slides: [{ id: "slide-a", title: "Launch <img src=x>", content: "<script>alert(1)</script>\n& safely" }],
  };
  const html = createPresentationHtml(deck);
  assert.match(html, /Plan &lt;script&gt;/);
  assert.match(html, /Launch &lt;img src=x&gt;/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(createPresentationMarkdown(deck), /# Plan <script>/);
  assert.equal(presentationFileName("Quarterly review"), "Quarterly-review");
  assert.equal(presentationFileName("!!!"), "omnia-presentation");
});
