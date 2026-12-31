import assert from "node:assert/strict";
import test from "node:test";
import Database from "better-sqlite3";
import { deleteResearchRun, listResearchRuns, saveResearchRun } from "./research-store.ts";

test("saved research reports remain private to their owner", () => {
  const db = new Database(":memory:");
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE users (id TEXT PRIMARY KEY);
    CREATE TABLE research_runs (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      question TEXT NOT NULL, summary TEXT NOT NULL, findings TEXT NOT NULL, sources TEXT NOT NULL,
      limitations TEXT NOT NULL, created_at TEXT NOT NULL
    );
    INSERT INTO users VALUES ('user-a'),('user-b');
  `);
  try {
    saveResearchRun(db, {
      id: "run-a",
      userId: "user-a",
      question: "Research question",
      summary: "Evidence-based summary",
      findings: [{ claim: "A cited claim.", sourceIds: ["S1"] }],
      sources: [{ id: "S1", title: "Source", url: "https://example.com", excerpt: "Evidence", publishedAt: null }],
      limitations: [],
      createdAt: "2026-12-28T00:00:00.000Z",
    });
    assert.equal(listResearchRuns(db, "user-a").length, 1);
    assert.equal(listResearchRuns(db, "user-b").length, 0);
    assert.equal(deleteResearchRun(db, "user-b", "run-a"), false);
    assert.equal(listResearchRuns(db, "user-a").length, 1);
    assert.equal(deleteResearchRun(db, "user-a", "run-a"), true);
    assert.equal(listResearchRuns(db, "user-a").length, 0);
  } finally {
    db.close();
  }
});
