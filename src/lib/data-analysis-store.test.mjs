import assert from "node:assert/strict";
import test from "node:test";
import Database from "better-sqlite3";
import { deleteDataAnalysis, listDataAnalyses, saveDataAnalysis } from "./data-analysis-store.ts";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE users (id TEXT PRIMARY KEY);
    CREATE TABLE library_files (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL, mime_type TEXT NOT NULL, size INTEGER NOT NULL,
      content BLOB NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE data_analysis_runs (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      file_id TEXT NOT NULL REFERENCES library_files(id) ON DELETE CASCADE,
      result TEXT NOT NULL, created_at TEXT NOT NULL
    );
    INSERT INTO users VALUES ('user-a'),('user-b');
    INSERT INTO library_files VALUES ('file-a','user-a','sales.csv','text/csv',1,X'78','2026-12-01T00:00:00.000Z');
  `);
  return db;
}

test("analysis runs are private, linked to the owner's CSV, and cascade with that file", () => {
  const db = createDatabase();
  const run = {
    id: "run-a",
    userId: "user-a",
    fileId: "file-a",
    fileName: "sales.csv",
    createdAt: "2026-12-02T00:00:00.000Z",
    result: { headers: ["value"], rowCount: 1, preview: [], columns: [], insights: [] },
  };
  try {
    saveDataAnalysis(db, run);
    assert.throws(() => saveDataAnalysis(db, { ...run, id: "run-foreign", userId: "user-b" }), /does not belong/);
    assert.deepEqual(listDataAnalyses(db, "user-a"), [{
      id: run.id,
      fileId: run.fileId,
      fileName: run.fileName,
      createdAt: run.createdAt,
      result: run.result,
    }]);
    assert.deepEqual(listDataAnalyses(db, "user-b"), []);
    assert.equal(deleteDataAnalysis(db, "user-b", run.id), false);
    assert.equal(listDataAnalyses(db, "user-a").length, 1);
    db.prepare("DELETE FROM library_files WHERE id='file-a'").run();
    assert.equal(listDataAnalyses(db, "user-a").length, 0);
  } finally {
    db.close();
  }
});
