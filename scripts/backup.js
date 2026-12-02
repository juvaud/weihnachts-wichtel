// Consistent SQLite backup next to the database, keeps 30 days.
// In the container: docker exec wichtel node scripts/backup.js [label]
import Database from 'better-sqlite3';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

const KEEP_DAYS = 30;
const db = process.env.DATABASE_PATH ?? 'data/wichtel.db';
const dir = process.env.BACKUP_DIR ?? join(dirname(db), 'backups');
const label = process.argv[2] ? `-${process.argv[2]}` : '';

if (!existsSync(db)) {
	console.log(`No database at ${db} yet, nothing to back up`);
	process.exit(0);
}

mkdirSync(dir, { recursive: true });
const target = join(dir, `wichtel-${new Date().toISOString().slice(0, 10)}${label}.db`);
await new Database(db, { readonly: true }).backup(target);

for (const file of readdirSync(dir)) {
	const path = join(dir, file);
	if (file.startsWith('wichtel-') && Date.now() - statSync(path).mtimeMs > KEEP_DAYS * 86400_000) {
		rmSync(path);
	}
}
console.log(`Backup written to ${target}`);
