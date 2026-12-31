import assert from "node:assert/strict";
import test from "node:test";
import Database from "better-sqlite3";
import {
  createPresentation,
  deletePresentation,
  listPresentations,
  updatePresentation,
} from "./presentation-store.ts";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE users (id TEXT PRIMARY KEY);
    CREATE TABLE presentation_decks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      theme TEXT NOT NULL,
      slides TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    INSERT INTO users VALUES ('user-a'),('user-b');
  `);
  return db;
}

test("presentation decks persist slide edits and cannot be read or changed by another owner", () => {
  const db = createDatabase();
  try {
    const deck = createPresentation(db, {
      id: "deck-a",
      userId: "user-a",
      title: "Quarterly review",
      theme: "violet",
      slides: [{ id: "slide-a", title: "Overview", content: "Revenue grew." }],
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    });
    assert.equal(deck.id, "deck-a");
    assert.equal(listPresentations(db, "user-a", "revenue")[0].title, "Quarterly review");
    assert.equal(listPresentations(db, "user-b").length, 0);
    assert.equal(updatePresentation(db, "user-b", "deck-a", {
      title: "Stolen",
      theme: "midnight",
      slides: [],
    }, "2026-12-02T00:00:00.000Z"), null);
    assert.equal(deletePresentation(db, "user-b", "deck-a"), false);
    assert.equal(listPresentations(db, "user-a")[0].slides[0].content, "Revenue grew.");

    const updated = updatePresentation(db, "user-a", "deck-a", {
      title: "Updated review",
      theme: "light",
      slides: [{ id: "slide-a", title: "Summary", content: "Updated text." }],
    }, "2026-12-03T00:00:00.000Z");
    assert.equal(updated?.title, "Updated review");
    assert.equal(updated?.theme, "light");
    assert.equal(updated?.slides[0].content, "Updated text.");
    assert.equal(deletePresentation(db, "user-a", "deck-a"), true);
    assert.equal(listPresentations(db, "user-a").length, 0);
  } finally {
    db.close();
  }
});
