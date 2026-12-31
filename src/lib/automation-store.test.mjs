import assert from "node:assert/strict";
import test from "node:test";
import Database from "better-sqlite3";
import {
  completeAutomationRun,
  createAutomationRun,
  createAutomationWorkflow,
  deleteAutomationRun,
  deleteAutomationWorkflow,
  failAutomationRun,
  getAutomationWorkflow,
  listAutomationRuns,
  listAutomationWorkflows,
  updateAutomationWorkflow,
} from "./automation-store.ts";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE users (id TEXT PRIMARY KEY);
    CREATE TABLE workspace_documents (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL, content TEXT NOT NULL, folder TEXT NOT NULL,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE automation_workflows (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL, instructions TEXT NOT NULL, output_title TEXT NOT NULL,
      output_folder TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE automation_runs (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      workflow_id TEXT NOT NULL REFERENCES automation_workflows(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK(status IN ('running','completed','failed')),
      output_document_id TEXT REFERENCES workspace_documents(id) ON DELETE SET NULL,
      output_title TEXT NOT NULL DEFAULT '', error TEXT NOT NULL DEFAULT '',
      started_at TEXT NOT NULL, completed_at TEXT
    );
    INSERT INTO users VALUES ('user-a'),('user-b');
    INSERT INTO workspace_documents VALUES ('doc-a','user-a','Report','Generated','Ops','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z');
    INSERT INTO workspace_documents VALUES ('doc-b','user-b','Private report','Other','Ops','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z');
  `);
  return db;
}

test("workflows are owner-scoped and execution history records real completion or failure", () => {
  const db = createDatabase();
  try {
    const workflow = createAutomationWorkflow(db, {
      id: "workflow-a",
      userId: "user-a",
      title: "Weekly report",
      instructions: "Summarize the latest work.",
      outputTitle: "Weekly summary",
      outputFolder: "Ops",
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    });
    assert.equal(getAutomationWorkflow(db, "user-b", workflow.id), null);
    assert.equal(listAutomationWorkflows(db, "user-a", "latest")[0].id, workflow.id);
    assert.equal(listAutomationWorkflows(db, "user-b").length, 0);

    assert.throws(() => createAutomationRun(db, {
      id: "run-foreign",
      userId: "user-b",
      workflowId: workflow.id,
      startedAt: "2026-12-02T00:00:00.000Z",
    }), /does not belong/);

    createAutomationRun(db, {
      id: "run-success",
      userId: "user-a",
      workflowId: workflow.id,
      startedAt: "2026-12-02T00:00:00.000Z",
    });
    assert.equal(completeAutomationRun(db, {
      id: "run-success",
      userId: "user-a",
      outputDocumentId: "doc-a",
      outputTitle: "Weekly summary",
      completedAt: "2026-12-02T00:01:00.000Z",
    }), true);
    assert.equal(listAutomationRuns(db, "user-a")[0].status, "completed");
    assert.equal(listAutomationRuns(db, "user-b").length, 0);
    createAutomationRun(db, {
      id: "run-wrong-document",
      userId: "user-a",
      workflowId: workflow.id,
      startedAt: "2026-12-02T00:02:00.000Z",
    });
    assert.equal(completeAutomationRun(db, {
      id: "run-wrong-document",
      userId: "user-a",
      outputDocumentId: "doc-b",
      outputTitle: "Wrong account document",
      completedAt: "2026-12-02T00:03:00.000Z",
    }), false);
    assert.equal(completeAutomationRun(db, {
      id: "run-wrong-document",
      userId: "user-a",
      outputDocumentId: "doc-a",
      outputTitle: "Same account document",
      completedAt: "2026-12-02T00:04:00.000Z",
    }), true);
    assert.equal(deleteAutomationRun(db, "user-b", "run-success"), false);
    assert.equal(deleteAutomationRun(db, "user-a", "run-success"), true);

    createAutomationRun(db, {
      id: "run-failed",
      userId: "user-a",
      workflowId: workflow.id,
      startedAt: "2026-12-03T00:00:00.000Z",
    });
    assert.equal(failAutomationRun(db, {
      id: "run-failed",
      userId: "user-a",
      error: "Gemini API is not configured.",
      completedAt: "2026-12-03T00:00:01.000Z",
    }), true);
    assert.equal(listAutomationRuns(db, "user-a")[0].error, "Gemini API is not configured.");
    assert.equal(updateAutomationWorkflow(db, "user-b", workflow.id, {
      title: "Not yours",
      instructions: "",
      outputTitle: "",
      outputFolder: "",
    }, "2026-12-04T00:00:00.000Z"), null);
    assert.equal(deleteAutomationWorkflow(db, "user-b", workflow.id), false);
    assert.equal(deleteAutomationWorkflow(db, "user-a", workflow.id), true);
    assert.equal(listAutomationRuns(db, "user-a").length, 0);
  } finally {
    db.close();
  }
});
