import assert from "node:assert/strict";
import test from "node:test";
import Database from "better-sqlite3";
import {
  deleteLibraryFile,
  getLibraryFile,
  listLibraryFiles,
  saveLibraryFile,
  saveLibraryFiles,
} from "./library-file-store.ts";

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
    INSERT INTO users VALUES ('user-a'),('user-b');
  `);
  return db;
}

test("library file metadata and bytes are searchable and scoped to the owner", () => {
  const db = createDatabase();
  const original = Buffer.from("%PDF-test bytes");
  try {
    const saved = saveLibraryFile(db, {
      id: "file-a",
      userId: "user-a",
      name: "notes.pdf",
      mimeType: "application/pdf",
      size: original.length,
      content: original,
      createdAt: "2026-12-28T00:00:00.000Z",
    });

    test("a failed multi-file insert does not leave a partial upload batch", () => {
      const db = createDatabase();
      const file = {
        userId: "user-a",
        name: "notes.txt",
        mimeType: "text/plain",
        size: 1,
        content: Buffer.from("x"),
        createdAt: "2026-12-28T00:00:00.000Z",
      };
      try {
        saveLibraryFile(db, { ...file, id: "existing" });
        assert.throws(() => saveLibraryFiles(db, [
          { ...file, id: "batch-first" },
          { ...file, id: "existing" },
        ]));
        assert.equal(db.prepare("SELECT COUNT(*) AS count FROM library_files WHERE id='batch-first'").get().count, 0);
      } finally {
        db.close();
      }
    });
    assert.equal(saved.name, "notes.pdf");
    assert.equal(listLibraryFiles(db, "user-a", "NOTES").length, 1);
    assert.equal(listLibraryFiles(db, "user-b").length, 0);
    assert.equal(getLibraryFile(db, "user-b", "file-a"), null);
    assert.deepEqual(getLibraryFile(db, "user-a", "file-a")?.content, original);
    assert.equal(deleteLibraryFile(db, "user-b", "file-a"), false);
    assert.equal(deleteLibraryFile(db, "user-a", "file-a"), true);
    assert.equal(getLibraryFile(db, "user-a", "file-a"), null);
  } finally {
    db.close();
  }
});
