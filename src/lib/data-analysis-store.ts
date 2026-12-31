import type Database from "better-sqlite3";
import type { DataAnalysisResult } from "@/lib/data-analysis";

export type DataAnalysisRun = {
  id: string;
  fileId: string;
  fileName: string;
  createdAt: string;
  result: DataAnalysisResult;
};

export function saveDataAnalysis(
  db: Database.Database,
  run: DataAnalysisRun & { userId: string },
) {
  const inserted = db.prepare(`
    INSERT INTO data_analysis_runs(id,user_id,file_id,result,created_at)
    SELECT ?,?,id,?,? FROM library_files WHERE id=? AND user_id=?
  `).run(run.id, run.userId, JSON.stringify(run.result), run.createdAt, run.fileId, run.userId);
  if (inserted.changes !== 1) throw new Error("The CSV file does not belong to this account.");
  return {
    id: run.id,
    fileId: run.fileId,
    fileName: run.fileName,
    createdAt: run.createdAt,
    result: run.result,
  };
}

export function listDataAnalyses(db: Database.Database, userId: string) {
  const rows = db.prepare(`
    SELECT r.id,r.file_id,f.name AS file_name,r.result,r.created_at
    FROM data_analysis_runs r
    INNER JOIN library_files f ON f.id=r.file_id AND f.user_id=r.user_id
    WHERE r.user_id=?
    ORDER BY r.created_at DESC
    LIMIT 100
  `).all(userId) as Array<{
    id: string;
    file_id: string;
    file_name: string;
    result: string;
    created_at: string;
  }>;
  return rows.map((row): DataAnalysisRun => ({
    id: row.id,
    fileId: row.file_id,
    fileName: row.file_name,
    createdAt: row.created_at,
    result: JSON.parse(row.result) as DataAnalysisResult,
  }));
}

export function deleteDataAnalysis(db: Database.Database, userId: string, runId: string) {
  return db.prepare("DELETE FROM data_analysis_runs WHERE id=? AND user_id=?").run(runId, userId).changes > 0;
}
