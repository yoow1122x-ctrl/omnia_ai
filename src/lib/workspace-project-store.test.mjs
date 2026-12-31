import assert from "node:assert/strict";
import test from "node:test";
import Database from "better-sqlite3";
import {
  createWorkspaceProject,
  deleteWorkspaceProject,
  getWorkspaceProject,
  linkWorkspaceProjectFile,
  listWorkspaceProjectFiles,
  listWorkspaceProjects,
  unlinkWorkspaceProjectFile,
  updateWorkspaceProject,
} from "./workspace-project-store.ts";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE users (id TEXT PRIMARY KEY);
    CREATE TABLE workspace_projects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      instructions TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE library_files (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size INTEGER NOT NULL,
      content BLOB NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE workspace_project_files (
      project_id TEXT NOT NULL REFERENCES workspace_projects(id) ON DELETE CASCADE,
      file_id TEXT NOT NULL REFERENCES library_files(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      added_at TEXT NOT NULL,
      PRIMARY KEY(project_id,file_id)
    );
    INSERT INTO users VALUES ('user-a'),('user-b');
  `);
  return db;
}

test("projects are searchable, editable, and removable only by their owner", () => {
  const db = createDatabase();
  try {
    const project = createWorkspaceProject(db, {
      id: "project-a",
      userId: "user-a",
      name: "Study plan",
      description: "Prepare for exams",
      instructions: "Explain concepts simply",
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    });

    assert.equal(project.id, "project-a");
    assert.equal(getWorkspaceProject(db, "user-a", project.id)?.id, project.id);
    assert.equal(getWorkspaceProject(db, "user-b", project.id), null);
    assert.equal(listWorkspaceProjects(db, "user-a", "exam").length, 1);
    assert.equal(listWorkspaceProjects(db, "user-b").length, 0);

    assert.equal(updateWorkspaceProject(db, "user-b", "project-a", {
      name: "Stolen",
      description: "",
      instructions: "",
    }, "2026-12-02T00:00:00.000Z"), null);
    assert.equal(deleteWorkspaceProject(db, "user-b", "project-a"), false);
    assert.equal(listWorkspaceProjects(db, "user-a")[0].name, "Study plan");

    const updated = updateWorkspaceProject(db, "user-a", "project-a", {
      name: "Updated plan",
      description: "Updated description",
      instructions: "Updated instructions",
    }, "2026-12-03T00:00:00.000Z");
    assert.equal(updated?.name, "Updated plan");
    assert.equal(updated?.updatedAt, "2026-12-03T00:00:00.000Z");
    assert.equal(deleteWorkspaceProject(db, "user-a", "project-a"), true);
    assert.equal(listWorkspaceProjects(db, "user-a").length, 0);
  } finally {
    db.close();
  }
});

test("project file links are owner-scoped and unlinking preserves library files", () => {
  const db = createDatabase();
  try {
    createWorkspaceProject(db, {
      id: "project-a",
      userId: "user-a",
      name: "Launch",
      description: "",
      instructions: "",
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    });
    db.prepare(`
      INSERT INTO library_files(id,user_id,name,mime_type,size,content,created_at)
      VALUES(?,?,?,?,?,?,?)
    `).run("file-a", "user-a", "brief.pdf", "application/pdf", 4, Buffer.from("%PDF"), "2026-12-01T00:00:00.000Z");
    db.prepare(`
      INSERT INTO library_files(id,user_id,name,mime_type,size,content,created_at)
      VALUES(?,?,?,?,?,?,?)
    `).run("file-b", "user-b", "private.txt", "text/plain", 4, Buffer.from("data"), "2026-12-01T00:00:00.000Z");

    assert.equal(linkWorkspaceProjectFile(db, "user-a", "project-a", "file-a", "2026-12-02T00:00:00.000Z"), true);
    assert.equal(linkWorkspaceProjectFile(db, "user-a", "project-a", "file-a", "2026-12-03T00:00:00.000Z"), false);
    assert.equal(linkWorkspaceProjectFile(db, "user-a", "project-a", "file-b", "2026-12-03T00:00:00.000Z"), false);
    assert.equal(linkWorkspaceProjectFile(db, "user-b", "project-a", "file-b", "2026-12-03T00:00:00.000Z"), false);
    assert.deepEqual(listWorkspaceProjectFiles(db, "user-a", "project-a").map((file) => file.id), ["file-a"]);
    assert.equal(listWorkspaceProjectFiles(db, "user-b", "project-a").length, 0);
    assert.equal(unlinkWorkspaceProjectFile(db, "user-b", "project-a", "file-a"), false);
    assert.equal(unlinkWorkspaceProjectFile(db, "user-a", "project-a", "file-a"), true);
    assert.equal(listWorkspaceProjectFiles(db, "user-a", "project-a").length, 0);
    assert.equal(db.prepare("SELECT id FROM library_files WHERE id='file-a'").get()?.id, "file-a");
  } finally {
    db.close();
  }
});
