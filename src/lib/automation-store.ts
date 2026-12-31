import type Database from "better-sqlite3";

export type AutomationWorkflow = {
  id: string;
  title: string;
  instructions: string;
  outputTitle: string;
  outputFolder: string;
  createdAt: string;
  updatedAt: string;
};

export type AutomationWorkflowInput = Pick<AutomationWorkflow, "title" | "instructions" | "outputTitle" | "outputFolder">;
export type AutomationRun = {
  id: string;
  workflowId: string;
  workflowTitle: string;
  status: "running" | "completed" | "failed";
  outputDocumentId: string | null;
  outputTitle: string;
  error: string;
  startedAt: string;
  completedAt: string | null;
};

type WorkflowRow = {
  id: string;
  title: string;
  instructions: string;
  output_title: string;
  output_folder: string;
  created_at: string;
  updated_at: string;
};

function mapWorkflow(row: WorkflowRow): AutomationWorkflow {
  return {
    id: row.id,
    title: row.title,
    instructions: row.instructions,
    outputTitle: row.output_title,
    outputFolder: row.output_folder,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listAutomationWorkflows(db: Database.Database, userId: string, search = "") {
  const term = search.trim();
  const rows = db.prepare(`
    SELECT id,title,instructions,output_title,output_folder,created_at,updated_at
    FROM automation_workflows
    WHERE user_id=?
      AND (?='' OR instr(lower(title),lower(?))>0 OR instr(lower(instructions),lower(?))>0)
    ORDER BY updated_at DESC
  `).all(userId, term, term, term) as WorkflowRow[];
  return rows.map(mapWorkflow);
}

export function getAutomationWorkflow(db: Database.Database, userId: string, workflowId: string) {
  const row = db.prepare(`
    SELECT id,title,instructions,output_title,output_folder,created_at,updated_at
    FROM automation_workflows WHERE id=? AND user_id=?
  `).get(workflowId, userId) as WorkflowRow | undefined;
  return row ? mapWorkflow(row) : null;
}

export function createAutomationWorkflow(
  db: Database.Database,
  workflow: AutomationWorkflow & { userId: string },
) {
  db.prepare(`
    INSERT INTO automation_workflows(id,user_id,title,instructions,output_title,output_folder,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?)
  `).run(
    workflow.id,
    workflow.userId,
    workflow.title,
    workflow.instructions,
    workflow.outputTitle,
    workflow.outputFolder,
    workflow.createdAt,
    workflow.updatedAt,
  );
  return {
    id: workflow.id,
    title: workflow.title,
    instructions: workflow.instructions,
    outputTitle: workflow.outputTitle,
    outputFolder: workflow.outputFolder,
    createdAt: workflow.createdAt,
    updatedAt: workflow.updatedAt,
  } satisfies AutomationWorkflow;
}

export function updateAutomationWorkflow(
  db: Database.Database,
  userId: string,
  workflowId: string,
  input: AutomationWorkflowInput,
  updatedAt: string,
) {
  const result = db.prepare(`
    UPDATE automation_workflows
    SET title=?,instructions=?,output_title=?,output_folder=?,updated_at=?
    WHERE id=? AND user_id=?
  `).run(input.title, input.instructions, input.outputTitle, input.outputFolder, updatedAt, workflowId, userId);
  if (!result.changes) return null;
  return getAutomationWorkflow(db, userId, workflowId);
}

export function deleteAutomationWorkflow(db: Database.Database, userId: string, workflowId: string) {
  return db.prepare("DELETE FROM automation_workflows WHERE id=? AND user_id=?").run(workflowId, userId).changes > 0;
}

export function createAutomationRun(
  db: Database.Database,
  run: { id: string; userId: string; workflowId: string; startedAt: string },
) {
  const result = db.prepare(`
    INSERT INTO automation_runs(id,user_id,workflow_id,status,started_at)
    SELECT ?,?,id,'running',? FROM automation_workflows WHERE id=? AND user_id=?
  `).run(run.id, run.userId, run.startedAt, run.workflowId, run.userId);
  if (result.changes !== 1) throw new Error("The workflow does not belong to this account.");
}

export function completeAutomationRun(
  db: Database.Database,
  run: { id: string; userId: string; outputDocumentId: string; outputTitle: string; completedAt: string },
) {
  return db.prepare(`
    UPDATE automation_runs SET status='completed',output_document_id=?,output_title=?,error='',completed_at=?
    WHERE id=? AND user_id=? AND status='running'
      AND EXISTS (SELECT 1 FROM workspace_documents WHERE id=? AND user_id=?)
  `).run(
    run.outputDocumentId,
    run.outputTitle,
    run.completedAt,
    run.id,
    run.userId,
    run.outputDocumentId,
    run.userId,
  ).changes === 1;
}

export function failAutomationRun(
  db: Database.Database,
  run: { id: string; userId: string; error: string; completedAt: string },
) {
  return db.prepare(`
    UPDATE automation_runs SET status='failed',error=?,completed_at=?
    WHERE id=? AND user_id=? AND status='running'
  `).run(run.error, run.completedAt, run.id, run.userId).changes === 1;
}

export function deleteAutomationRun(db: Database.Database, userId: string, runId: string) {
  return db.prepare("DELETE FROM automation_runs WHERE id=? AND user_id=?").run(runId, userId).changes > 0;
}

export function listAutomationRuns(db: Database.Database, userId: string, workflowId = "") {
  const rows = db.prepare(`
    SELECT r.id,r.workflow_id,w.title AS workflow_title,r.status,r.output_document_id,
      r.output_title,r.error,r.started_at,r.completed_at
    FROM automation_runs r
    INNER JOIN automation_workflows w ON w.id=r.workflow_id AND w.user_id=r.user_id
    WHERE r.user_id=? AND (?='' OR r.workflow_id=?)
    ORDER BY r.started_at DESC LIMIT 100
  `).all(userId, workflowId, workflowId) as Array<{
    id: string;
    workflow_id: string;
    workflow_title: string;
    status: AutomationRun["status"];
    output_document_id: string | null;
    output_title: string;
    error: string;
    started_at: string;
    completed_at: string | null;
  }>;
  return rows.map((row): AutomationRun => ({
    id: row.id,
    workflowId: row.workflow_id,
    workflowTitle: row.workflow_title,
    status: row.status,
    outputDocumentId: row.output_document_id,
    outputTitle: row.output_title,
    error: row.error,
    startedAt: row.started_at,
    completedAt: row.completed_at,
  }));
}
