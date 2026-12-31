import type Database from "better-sqlite3";

export type LibraryFileMetadata = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  createdAt: string;
};

export type StoredLibraryFile = LibraryFileMetadata & { content: Buffer };

type LibraryFileRow = {
  id: string;
  name: string;
  mime_type: string;
  size: number;
  created_at: string;
};

function mapFile(row: LibraryFileRow): LibraryFileMetadata {
  return {
    id: row.id,
    name: row.name,
    mimeType: row.mime_type,
    size: row.size,
    createdAt: row.created_at,
  };
}

export function listLibraryFiles(db: Database.Database, userId: string, search = "") {
  const term = search.trim();
  const rows = db.prepare(`
    SELECT id,name,mime_type,size,created_at
    FROM library_files
    WHERE user_id=?
      AND (?='' OR instr(lower(name),lower(?))>0 OR instr(lower(mime_type),lower(?))>0)
    ORDER BY created_at DESC
  `).all(userId, term, term, term) as LibraryFileRow[];
  return rows.map(mapFile);
}

export function saveLibraryFiles(
  db: Database.Database,
  files: Array<LibraryFileMetadata & { userId: string; content: Buffer }>,
) {
  const insert = db.prepare(`
    INSERT INTO library_files(id,user_id,name,mime_type,size,content,created_at)
    VALUES(?,?,?,?,?,?,?)
  `);
  return db.transaction(() => files.map((file) => {
    insert.run(file.id, file.userId, file.name, file.mimeType, file.size, file.content, file.createdAt);
    return {
      id: file.id,
      name: file.name,
      mimeType: file.mimeType,
      size: file.size,
      createdAt: file.createdAt,
    };
  }))();
}

export function saveLibraryFile(
  db: Database.Database,
  file: LibraryFileMetadata & { userId: string; content: Buffer },
) {
  return saveLibraryFiles(db, [file])[0];
}

export function getLibraryFile(db: Database.Database, userId: string, fileId: string): StoredLibraryFile | null {
  const row = db.prepare(`
    SELECT id,name,mime_type,size,content,created_at
    FROM library_files WHERE id=? AND user_id=?
  `).get(fileId, userId) as (LibraryFileRow & { content: Buffer }) | undefined;
  if (!row) return null;
  return { ...mapFile(row), content: row.content };
}

export function getLibraryFileMetadata(db: Database.Database, userId: string, fileId: string): LibraryFileMetadata | null {
  const row = db.prepare(`
    SELECT id,name,mime_type,size,created_at
    FROM library_files WHERE id=? AND user_id=?
  `).get(fileId, userId) as LibraryFileRow | undefined;
  return row ? mapFile(row) : null;
}

export function deleteLibraryFile(db: Database.Database, userId: string, fileId: string) {
  return db.prepare("DELETE FROM library_files WHERE id=? AND user_id=?").run(fileId, userId).changes > 0;
}
