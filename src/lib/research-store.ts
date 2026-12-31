import type Database from "better-sqlite3";
import type { ResearchReport } from "@/lib/research";

export type ResearchRun = ResearchReport & {
  id: string;
  question: string;
  createdAt: string;
};

export function saveResearchRun(db: Database.Database, run: ResearchRun & { userId: string }) {
  db.prepare(`
    INSERT INTO research_runs(id,user_id,question,summary,findings,sources,limitations,created_at)
    VALUES(?,?,?,?,?,?,?,?)
  `).run(
    run.id,
    run.userId,
    run.question,
    run.summary,
    JSON.stringify(run.findings),
    JSON.stringify(run.sources),
    JSON.stringify(run.limitations),
    run.createdAt,
  );
  return run;
}

export function listResearchRuns(db: Database.Database, userId: string) {
  const rows = db.prepare(`
    SELECT id,question,summary,findings,sources,limitations,created_at
    FROM research_runs WHERE user_id=? ORDER BY created_at DESC LIMIT 50
  `).all(userId) as Array<{
    id: string;
    question: string;
    summary: string;
    findings: string;
    sources: string;
    limitations: string;
    created_at: string;
  }>;
  return rows.map((row): ResearchRun => ({
    id: row.id,
    question: row.question,
    summary: row.summary,
    findings: JSON.parse(row.findings) as ResearchRun["findings"],
    sources: JSON.parse(row.sources) as ResearchRun["sources"],
    limitations: JSON.parse(row.limitations) as ResearchRun["limitations"],
    createdAt: row.created_at,
  }));
}

export function deleteResearchRun(db: Database.Database, userId: string, runId: string) {
  return db.prepare("DELETE FROM research_runs WHERE id=? AND user_id=?").run(runId, userId).changes > 0;
}
