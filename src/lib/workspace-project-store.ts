import type Database from "better-sqlite3";
import type { LibraryFileMetadata } from "@/lib/library-file-store";

export type WorkspaceProject = {
  id: string;
  name: string;
  description: string;
  instructions: string;
  createdAt: string;
  updatedAt: string;
};

export type WorkspaceProjectInput = Pick<WorkspaceProject, "name" | "description" | "instructions">;
export type WorkspaceProjectFile = LibraryFileMetadata & { addedAt: string };

type WorkspaceProjectRow = {
  id: string;
  name: string;
  description: string;
  instructions: string;
  created_at: string;
  updated_at: string;
};

type WorkspaceProjectFileRow = {
  id: string;
  name: string;
  mime_type: string;
  size: number;
  created_at: string;
  added_at: string;
};

function mapProject(row: WorkspaceProjectRow): WorkspaceProject {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    instructions: row.instructions,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getWorkspaceProject(db: Database.Database, userId: string, projectId: string) {
  const row = db.prepare(`
    SELECT id,name,description,instructions,created_at,updated_at
    FROM workspace_projects
    WHERE id=? AND user_id=?
  `).get(projectId, userId) as WorkspaceProjectRow | undefined;
  return row ? mapProject(row) : null;
}

export function listWorkspaceProjects(db: Database.Database, userId: string, search = "") {
  const term = search.trim();
  const rows = db.prepare(`
    SELECT id,name,description,instructions,created_at,updated_at
    FROM workspace_projects
    WHERE user_id=?
      AND (?='' OR instr(lower(name),lower(?))>0 OR instr(lower(description),lower(?))>0)
    ORDER BY updated_at DESC
  `).all(userId, term, term, term) as WorkspaceProjectRow[];
  return rows.map(mapProject);
}

export function createWorkspaceProject(
  db: Database.Database,
  project: WorkspaceProject & { userId: string },
) {
  db.prepare(`
    INSERT INTO workspace_projects(id,user_id,name,description,instructions,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?)
  `).run(project.id, project.userId, project.name, project.description, project.instructions, project.createdAt, project.updatedAt);
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    instructions: project.instructions,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  } satisfies WorkspaceProject;
}

export function updateWorkspaceProject(
  db: Database.Database,
  userId: string,
  projectId: string,
  input: WorkspaceProjectInput,
  updatedAt: string,
) {
  const result = db.prepare(`
    UPDATE workspace_projects SET name=?,description=?,instructions=?,updated_at=?
    WHERE id=? AND user_id=?
  `).run(input.name, input.description, input.instructions, updatedAt, projectId, userId);
  if (!result.changes) return null;
  const row = db.prepare(`
    SELECT id,name,description,instructions,created_at,updated_at
    FROM workspace_projects WHERE id=? AND user_id=?
  `).get(projectId, userId) as WorkspaceProjectRow | undefined;
  return row ? mapProject(row) : null;
}

export function deleteWorkspaceProject(db: Database.Database, userId: string, projectId: string) {
  return db.prepare("DELETE FROM workspace_projects WHERE id=? AND user_id=?").run(projectId, userId).changes > 0;
}

export function listWorkspaceProjectFiles(db: Database.Database, userId: string, projectId: string) {
  const rows = db.prepare(`
    SELECT f.id,f.name,f.mime_type,f.size,f.created_at,pf.added_at
    FROM workspace_project_files pf
    JOIN workspace_projects p ON p.id=pf.project_id AND p.user_id=pf.user_id
    JOIN library_files f ON f.id=pf.file_id AND f.user_id=pf.user_id
    WHERE pf.project_id=? AND pf.user_id=?
    ORDER BY pf.added_at DESC
  `).all(projectId, userId) as WorkspaceProjectFileRow[];
  return rows.map((row): WorkspaceProjectFile => ({
    id: row.id,
    name: row.name,
    mimeType: row.mime_type,
    size: row.size,
    createdAt: row.created_at,
    addedAt: row.added_at,
  }));
}

export function linkWorkspaceProjectFile(
  db: Database.Database,
  userId: string,
  projectId: string,
  fileId: string,
  addedAt: string,
) {
  const result = db.prepare(`
    INSERT OR IGNORE INTO workspace_project_files(project_id,file_id,user_id,added_at)
    SELECT ?,?,?,?
    WHERE EXISTS (SELECT 1 FROM workspace_projects WHERE id=? AND user_id=?)
      AND EXISTS (SELECT 1 FROM library_files WHERE id=? AND user_id=?)
  `).run(projectId, fileId, userId, addedAt, projectId, userId, fileId, userId);
  return result.changes > 0;
}

export function unlinkWorkspaceProjectFile(db: Database.Database, userId: string, projectId: string, fileId: string) {
  const result = db.prepare(`
    DELETE FROM workspace_project_files
    WHERE project_id=? AND file_id=? AND user_id=?
      AND EXISTS (SELECT 1 FROM workspace_projects WHERE id=? AND user_id=?)
      AND EXISTS (SELECT 1 FROM library_files WHERE id=? AND user_id=?)
  `).run(projectId, fileId, userId, projectId, userId, fileId, userId);
  return result.changes > 0;
}
