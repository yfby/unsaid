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
  custom_scenario: string | null;
  relationship: string;
  custom_relationship: string | null;
  tone: string;
  custom_tone: string | null;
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
          custom_scenario TEXT,
          relationship TEXT NOT NULL,
          custom_relationship TEXT,
          tone TEXT NOT NULL,
          custom_tone TEXT,
          draft TEXT,
          intent TEXT,
          message TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(created_at DESC);
      `);

      // Existing installs predate custom values for situations, relationships, and tones.
      const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(messages)');
      const columnNames = new Set(columns.map((column) => column.name));
      for (const column of ['custom_scenario', 'custom_relationship', 'custom_tone'] as const) {
        if (!columnNames.has(column)) {
          await db.execAsync(`ALTER TABLE messages ADD COLUMN ${column} TEXT`);
        }
      }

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
    ...(row.custom_scenario ? { customScenario: row.custom_scenario } : {}),
    relationship: row.relationship as HistoryEntry['relationship'],
    ...(row.custom_relationship ? { customRelationship: row.custom_relationship } : {}),
    tone: row.tone as HistoryEntry['tone'],
    ...(row.custom_tone ? { customTone: row.custom_tone } : {}),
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
    `INSERT INTO messages (
       created_at, scenario, custom_scenario, relationship, custom_relationship,
       tone, custom_tone, draft, intent, message
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      createdAt,
      input.scenario,
      input.customScenario ?? null,
      input.relationship,
      input.customRelationship ?? null,
      input.tone,
      input.customTone ?? null,
      input.draft ?? null,
      input.intent ?? null,
      message,
    ],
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
    `SELECT id, created_at, scenario, custom_scenario, relationship, custom_relationship,
            tone, custom_tone, draft, intent, message
     FROM messages ORDER BY created_at DESC, id DESC LIMIT ${MAX_ENTRIES}`,
  );
  return rows.map(toEntry);
}

export async function getHistoryEntry(id: number): Promise<HistoryEntry | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<HistoryRow>(
    `SELECT id, created_at, scenario, custom_scenario, relationship, custom_relationship,
            tone, custom_tone, draft, intent, message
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
