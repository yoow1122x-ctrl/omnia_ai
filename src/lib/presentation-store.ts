import type Database from "better-sqlite3";

export type PresentationSlide = { id: string; title: string; content: string };
export type PresentationTheme = "violet" | "midnight" | "light";
export type PresentationDeck = {
  id: string;
  title: string;
  theme: PresentationTheme;
  slides: PresentationSlide[];
  createdAt: string;
  updatedAt: string;
};
export type PresentationDeckInput = Pick<PresentationDeck, "title" | "theme" | "slides">;

type PresentationRow = {
  id: string;
  title: string;
  theme: PresentationTheme;
  slides: string;
  created_at: string;
  updated_at: string;
};

function mapPresentation(row: PresentationRow): PresentationDeck {
  return {
    id: row.id,
    title: row.title,
    theme: row.theme,
    slides: JSON.parse(row.slides) as PresentationSlide[],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listPresentations(db: Database.Database, userId: string, search = "") {
  const term = search.trim();
  const rows = db.prepare(`
    SELECT id,title,theme,slides,created_at,updated_at
    FROM presentation_decks
    WHERE user_id=?
      AND (?='' OR instr(lower(title),lower(?))>0 OR instr(lower(slides),lower(?))>0)
    ORDER BY updated_at DESC
  `).all(userId, term, term, term) as PresentationRow[];
  return rows.map(mapPresentation);
}

export function createPresentation(
  db: Database.Database,
  deck: PresentationDeck & { userId: string },
) {
  db.prepare(`
    INSERT INTO presentation_decks(id,user_id,title,theme,slides,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?)
  `).run(
    deck.id,
    deck.userId,
    deck.title,
    deck.theme,
    JSON.stringify(deck.slides),
    deck.createdAt,
    deck.updatedAt,
  );
  return {
    id: deck.id,
    title: deck.title,
    theme: deck.theme,
    slides: deck.slides,
    createdAt: deck.createdAt,
    updatedAt: deck.updatedAt,
  } satisfies PresentationDeck;
}

export function updatePresentation(
  db: Database.Database,
  userId: string,
  deckId: string,
  input: PresentationDeckInput,
  updatedAt: string,
) {
  const result = db.prepare(`
    UPDATE presentation_decks SET title=?,theme=?,slides=?,updated_at=?
    WHERE id=? AND user_id=?
  `).run(input.title, input.theme, JSON.stringify(input.slides), updatedAt, deckId, userId);
  if (!result.changes) return null;
  const row = db.prepare(`
    SELECT id,title,theme,slides,created_at,updated_at
    FROM presentation_decks WHERE id=? AND user_id=?
  `).get(deckId, userId) as PresentationRow | undefined;
  return row ? mapPresentation(row) : null;
}

export function deletePresentation(db: Database.Database, userId: string, deckId: string) {
  return db.prepare("DELETE FROM presentation_decks WHERE id=? AND user_id=?").run(deckId, userId).changes > 0;
}
