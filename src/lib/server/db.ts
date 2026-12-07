import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const path = process.env.DATABASE_PATH ?? 'data/wichtel.db';
mkdirSync(dirname(path), { recursive: true });

export const db = new Database(path);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
	CREATE TABLE IF NOT EXISTS users (
		id INTEGER PRIMARY KEY,
		name TEXT NOT NULL,
		email TEXT NOT NULL UNIQUE COLLATE NOCASE,
		password_hash TEXT,
		is_admin INTEGER NOT NULL DEFAULT 0,
		invite_token_hash TEXT,
		invite_expires_at INTEGER
	);

	CREATE TABLE IF NOT EXISTS sessions (
		token_hash TEXT PRIMARY KEY,
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		expires_at INTEGER NOT NULL
	);

	CREATE TABLE IF NOT EXISTS events (
		id INTEGER PRIMARY KEY,
		year INTEGER NOT NULL UNIQUE,
		wishlist_deadline TEXT NOT NULL,
		vote_deadline TEXT NOT NULL,
		budget_cents INTEGER NOT NULL DEFAULT 12000
	);

	CREATE TABLE IF NOT EXISTS wishes (
		id INTEGER PRIMARY KEY,
		event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
		owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		title TEXT NOT NULL,
		url TEXT,
		price_cents INTEGER,
		priority INTEGER NOT NULL DEFAULT 2,
		note TEXT,
		selected INTEGER NOT NULL DEFAULT 0,
		buyer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
		bought INTEGER NOT NULL DEFAULT 0,
		created_at INTEGER NOT NULL DEFAULT (unixepoch())
	);

	CREATE TABLE IF NOT EXISTS votes (
		wish_id INTEGER NOT NULL REFERENCES wishes(id) ON DELETE CASCADE,
		voter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		PRIMARY KEY (wish_id, voter_id)
	);

	CREATE TABLE IF NOT EXISTS comments (
		id INTEGER PRIMARY KEY,
		event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
		recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		wish_id INTEGER REFERENCES wishes(id) ON DELETE CASCADE,
		author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		body TEXT NOT NULL,
		created_at INTEGER NOT NULL DEFAULT (unixepoch())
	);

	CREATE TABLE IF NOT EXISTS comment_reads (
		event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
		recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		reader_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		seen_at INTEGER NOT NULL,
		PRIMARY KEY (event_id, recipient_id, reader_id)
	);

	CREATE TABLE IF NOT EXISTS recipient_status (
		event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
		recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		finalized INTEGER NOT NULL DEFAULT 0,
		PRIMARY KEY (event_id, recipient_id)
	);
`);

// Columns added after the first release; CREATE TABLE IF NOT EXISTS leaves old databases alone.
function addColumn(table: string, column: string, definition: string) {
	const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
	if (!columns.some((c) => c.name === column)) {
		db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
	}
}

function dropColumn(table: string, column: string) {
	const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
	if (columns.some((c) => c.name === column)) {
		db.exec(`ALTER TABLE ${table} DROP COLUMN ${column}`);
	}
}

/** +1 = thumbs up, -1 = thumbs down */
addColumn('votes', 'value', 'INTEGER NOT NULL DEFAULT 1');
/** What the buyer actually paid; counts for the budget and the settlement */
addColumn('wishes', 'paid_cents', 'INTEGER');
/** Set for gift ideas the givers added themselves; the recipient never sees these */
addColumn('wishes', 'added_by', 'INTEGER REFERENCES users(id) ON DELETE CASCADE');
/** File name of an uploaded image (see images.ts) */
addColumn('wishes', 'image', 'TEXT');
/** Whether the "who owes whom" settlement is shown */
addColumn('events', 'settle_up', 'INTEGER NOT NULL DEFAULT 1');
/**
 * When the recipient marked their wishlist as complete (NULL = not yet); wishes added later show up as new.
 * Separate from `finalized`, which only givers see.
 */
addColumn('recipient_status', 'list_done_at', 'INTEGER');
// Replaced by the paid price
dropColumn('wishes', 'agreed_price_cents');
// Replaced by list_done_at
dropColumn('recipient_status', 'list_done');
