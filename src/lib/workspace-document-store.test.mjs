import assert from "node:assert/strict";
import test from "node:test";
import Database from "better-sqlite3";
import {
  createWorkspaceDocument,
  deleteWorkspaceDocument,
  listWorkspaceDocuments,
  updateWorkspaceDocument,
} from "./workspace-document-store.ts";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE users (id TEXT PRIMARY KEY);
    CREATE TABLE workspace_documents (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      folder TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    INSERT INTO users VALUES ('user-a'),('user-b');
  `);
  return db;
}

test("documents persist edits, search across fields, and remain owner-scoped", () => {
  const db = createDatabase();
  try {
    const document = createWorkspaceDocument(db, {
      id: "doc-a",
      userId: "user-a",
      title: "Launch brief",
      content: "Research and timeline",
      folder: "Work",
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    });
    assert.equal(document.id, "doc-a");
    assert.equal(listWorkspaceDocuments(db, "user-a", "timeline").length, 1);
    assert.equal(listWorkspaceDocuments(db, "user-a", "work")[0].folder, "Work");
    assert.equal(listWorkspaceDocuments(db, "user-b").length, 0);

    assert.equal(updateWorkspaceDocument(db, "user-b", "doc-a", {
      title: "Stolen",
      content: "",
      folder: "",
    }, "2026-12-02T00:00:00.000Z"), null);
    assert.equal(deleteWorkspaceDocument(db, "user-b", "doc-a"), false);
    assert.equal(listWorkspaceDocuments(db, "user-a")[0].title, "Launch brief");

    const updated = updateWorkspaceDocument(db, "user-a", "doc-a", {
      title: "Updated brief",
      content: "New content",
      folder: "Archive",
    }, "2026-12-03T00:00:00.000Z");
    assert.equal(updated?.title, "Updated brief");
    assert.equal(updated?.folder, "Archive");
    assert.equal(updated?.updatedAt, "2026-12-03T00:00:00.000Z");
    assert.equal(deleteWorkspaceDocument(db, "user-a", "doc-a"), true);
    assert.equal(listWorkspaceDocuments(db, "user-a").length, 0);
  } finally {
    db.close();
  }
});
