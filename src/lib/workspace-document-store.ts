import type Database from "better-sqlite3";

export type WorkspaceDocument = {
  id: string;
  title: string;
  content: string;
  folder: string;
  createdAt: string;
  updatedAt: string;
};

export type WorkspaceDocumentInput = Pick<WorkspaceDocument, "title" | "content" | "folder">;

type WorkspaceDocumentRow = {
  id: string;
  title: string;
  content: string;
  folder: string;
  created_at: string;
  updated_at: string;
};

function mapDocument(row: WorkspaceDocumentRow): WorkspaceDocument {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    folder: row.folder,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listWorkspaceDocuments(db: Database.Database, userId: string, search = "") {
  const term = search.trim();
  const rows = db.prepare(`
    SELECT id,title,content,folder,created_at,updated_at
    FROM workspace_documents
    WHERE user_id=?
      AND (?='' OR instr(lower(title),lower(?))>0 OR instr(lower(content),lower(?))>0 OR instr(lower(folder),lower(?))>0)
    ORDER BY updated_at DESC
  `).all(userId, term, term, term, term) as WorkspaceDocumentRow[];
  return rows.map(mapDocument);
}

export function createWorkspaceDocument(
  db: Database.Database,
  document: WorkspaceDocument & { userId: string },
) {
  db.prepare(`
    INSERT INTO workspace_documents(id,user_id,title,content,folder,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?)
  `).run(
    document.id,
    document.userId,
    document.title,
    document.content,
    document.folder,
    document.createdAt,
    document.updatedAt,
  );
  return {
    id: document.id,
    title: document.title,
    content: document.content,
    folder: document.folder,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  } satisfies WorkspaceDocument;
}

export function updateWorkspaceDocument(
  db: Database.Database,
  userId: string,
  documentId: string,
  input: WorkspaceDocumentInput,
  updatedAt: string,
) {
  const result = db.prepare(`
    UPDATE workspace_documents SET title=?,content=?,folder=?,updated_at=?
    WHERE id=? AND user_id=?
  `).run(input.title, input.content, input.folder, updatedAt, documentId, userId);
  if (!result.changes) return null;
  const row = db.prepare(`
    SELECT id,title,content,folder,created_at,updated_at
    FROM workspace_documents WHERE id=? AND user_id=?
  `).get(documentId, userId) as WorkspaceDocumentRow | undefined;
  return row ? mapDocument(row) : null;
}

export function deleteWorkspaceDocument(db: Database.Database, userId: string, documentId: string) {
  return db.prepare("DELETE FROM workspace_documents WHERE id=? AND user_id=?").run(documentId, userId).changes > 0;
}
