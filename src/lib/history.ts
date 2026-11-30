import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import type { RewriteInput } from '../../shared/validation';

const DATABASE_NAME = 'unsaid.db';
const MAX_ENTRIES = 200;

export type HistoryEntry = RewriteInput & {
  id: number;
  createdAt: number;
  message: string;
};

type HistoryRow = {
  id: number;
  created_at: number;
  scenario: string;
  relationship: string;
  tone: string;
  draft: string | null;
  intent: string | null;
  message: string;
};

let databasePromise: Promise<SQLiteDatabase> | null = null;

async function getDatabase(): Promise<SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = (async () => {
      const db = await openDatabaseAsync(DATABASE_NAME);
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS messages (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          created_at INTEGER NOT NULL,
          scenario TEXT NOT NULL,
          relationship TEXT NOT NULL,
          tone TEXT NOT NULL,
          draft TEXT,
          intent TEXT,
          message TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(created_at DESC);
      `);
      return db;
    })().catch((error: unknown) => {
      databasePromise = null;
      throw error;
    });
  }
  return databasePromise;
}

function toEntry(row: HistoryRow): HistoryEntry {
  return {
    id: row.id,
    createdAt: row.created_at,
    scenario: row.scenario as HistoryEntry['scenario'],
    relationship: row.relationship as HistoryEntry['relationship'],
    tone: row.tone as HistoryEntry['tone'],
    ...(row.draft ? { draft: row.draft } : {}),
    ...(row.intent ? { intent: row.intent } : {}),
    message: row.message,
  };
}

/** Saves a generated message on the device. History is never sent to a server. */
export async function saveHistory(input: RewriteInput, message: string): Promise<HistoryEntry> {
  const db = await getDatabase();
  const createdAt = Date.now();
  const result = await db.runAsync(
    `INSERT INTO messages (created_at, scenario, relationship, tone, draft, intent, message)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [createdAt, input.scenario, input.relationship, input.tone, input.draft ?? null, input.intent ?? null, message],
  );

  return {
    id: Number(result.lastInsertRowId),
    createdAt,
    ...input,
    message,
  };
}

export async function listHistory(): Promise<HistoryEntry[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<HistoryRow>(
    `SELECT id, created_at, scenario, relationship, tone, draft, intent, message
     FROM messages ORDER BY created_at DESC, id DESC LIMIT ${MAX_ENTRIES}`,
  );
  return rows.map(toEntry);
}

export async function getHistoryEntry(id: number): Promise<HistoryEntry | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<HistoryRow>(
    `SELECT id, created_at, scenario, relationship, tone, draft, intent, message
     FROM messages WHERE id = ?`,
    id,
  );
  return row ? toEntry(row) : null;
}

export async function deleteHistoryEntry(id: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM messages WHERE id = ?', id);
}

export async function clearHistory(): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM messages');
}
