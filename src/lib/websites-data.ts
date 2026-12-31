import { database } from "@/lib/database";
import type { WebsiteProject } from "@/lib/web-builder/project";

type WebsiteProjectRow = {
  id: string;
  name: string;
  prompt: string;
  summary: string;
  files: string;
  created_at: string;
  updated_at: string;
};

function toWebsiteProject(row: WebsiteProjectRow): WebsiteProject {
  return {
    id: row.id,
    name: row.name,
    prompt: row.prompt,
    summary: row.summary,
    files: JSON.parse(row.files) as WebsiteProject["files"],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listWebsiteProjects(userId: string) {
  const rows = database.prepare("SELECT id,name,prompt,summary,files,created_at,updated_at FROM website_projects WHERE user_id=? ORDER BY updated_at DESC")
    .all(userId) as WebsiteProjectRow[];
  return rows.map(toWebsiteProject);
}

export function getWebsiteProject(userId: string, projectId: string) {
  const row = database.prepare("SELECT id,name,prompt,summary,files,created_at,updated_at FROM website_projects WHERE id=? AND user_id=?")
    .get(projectId, userId) as WebsiteProjectRow | undefined;
  return row ? toWebsiteProject(row) : null;
}

export function saveWebsiteProject(userId: string, project: WebsiteProject) {
  const save = database.transaction(() => {
    const existing = database.prepare("SELECT user_id FROM website_projects WHERE id=?").get(project.id) as { user_id: string } | undefined;
    if (existing && existing.user_id !== userId) return false;
    database.prepare(`
      INSERT INTO website_projects(id,user_id,name,prompt,summary,files,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name,prompt=excluded.prompt,summary=excluded.summary,files=excluded.files,updated_at=excluded.updated_at
    `).run(project.id, userId, project.name, project.prompt, project.summary, JSON.stringify(project.files), project.createdAt, project.updatedAt);
    return true;
  });
  return save();
}

export function deleteWebsiteProject(userId: string, projectId: string) {
  return database.prepare("DELETE FROM website_projects WHERE id=? AND user_id=?").run(projectId, userId).changes;
}
