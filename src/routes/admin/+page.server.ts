import { error, fail } from '@sveltejs/kit';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { db, path as dbPath } from '#lib/server/db.js';
import { createInvite } from '#lib/server/auth.js';
import { currentEvent, resetEvent } from '#lib/server/gifts.js';
import { parseEuro } from '#lib/money.js';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

function requireAdmin(locals: App.Locals) {
	if (!locals.user?.is_admin) error(403, 'Nur für Admins');
}

export const load: PageServerLoad = ({ locals }) => {
	requireAdmin(locals);
	const users = db
		.prepare(
			`SELECT id, name, email, is_admin, password_hash IS NOT NULL AS active,
			        invite_expires_at > ? AS invited
			 FROM users ORDER BY name`
		)
		.all(Date.now()) as {
		id: number;
		name: string;
		email: string;
		is_admin: number;
		active: number;
		invited: number;
	}[];
	return { users };
};

const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

function inviteLink(event: RequestEvent, userId: number) {
	return `${event.url.origin}/einladung/${createInvite(userId)}`;
}

export const actions: Actions = {
	event: async ({ request, locals }) => {
		requireAdmin(locals);
		const form = await request.formData();
		const wishlist = String(form.get('wishlist_deadline'));
		const vote = String(form.get('vote_deadline'));
		const budget = parseEuro(String(form.get('budget') ?? ''));

		if (!isDate(wishlist) || !isDate(vote)) return fail(400, { eventMessage: 'Ungültiges Datum.' });
		if (vote < wishlist)
			return fail(400, { eventMessage: 'Abstimmen muss nach dem Wunschlisten-Stichtag enden.' });
		if (!budget) return fail(400, { eventMessage: 'Ungültiges Budget.' });

		db.prepare(
			`UPDATE events SET wishlist_deadline = ?, vote_deadline = ?, budget_cents = ?, settle_up = ?
			 WHERE id = ?`
		).run(wishlist, vote, budget, form.get('settle_up') ? 1 : 0, currentEvent().id);
		return { eventMessage: 'Gespeichert ✓' };
	},

	newYear: ({ locals }) => {
		requireAdmin(locals);
		const { year, budget_cents, settle_up } = currentEvent();
		const next = year + 1;
		db.prepare(
			`INSERT INTO events (year, wishlist_deadline, vote_deadline, budget_cents, settle_up)
			 VALUES (?, ?, ?, ?, ?)`
		).run(next, `${next}-12-10`, `${next}-12-18`, budget_cents, settle_up);
		return { eventMessage: `Wichteln ${next} angelegt ✓` };
	},

	reset: async ({ request, locals }) => {
		requireAdmin(locals);
		const form = await request.formData();
		if (!form.get('confirm')) return fail(400, { resetMessage: 'Bitte das Häkchen setzen.' });

		// Same place and naming as scripts/backup.js, so it is cleaned up after 30 days too.
		const dir = join(dirname(dbPath), 'backups');
		mkdirSync(dir, { recursive: true });
		const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
		await db.backup(join(dir, `wichtel-${stamp}-vor-neustart.db`));

		resetEvent(currentEvent().id);
		return { resetMessage: 'Alles gelöscht – die Runde startet neu ✓' };
	},

	addUser: async (event) => {
		requireAdmin(event.locals);
		const form = await event.request.formData();
		const name = String(form.get('name') ?? '').trim();
		const email = String(form.get('email') ?? '').trim();
		if (!name || !email) return fail(400, { userMessage: 'Bitte Name und E-Mail angeben.' });

		const exists = db.prepare('SELECT 1 FROM users WHERE email = ?').get(email);
		if (exists) return fail(400, { userMessage: 'Diese E-Mail gibt es schon.' });

		const { lastInsertRowid } = db
			.prepare('INSERT INTO users (name, email) VALUES (?, ?)')
			.run(name, email);
		return { invite: { name, link: inviteLink(event, Number(lastInsertRowid)) } };
	},

	invite: async (event) => {
		requireAdmin(event.locals);
		const form = await event.request.formData();
		const user = db.prepare('SELECT id, name FROM users WHERE id = ?').get(Number(form.get('id'))) as
			| { id: number; name: string }
			| undefined;
		if (!user) return fail(404, { userMessage: 'Person nicht gefunden.' });
		return { invite: { name: user.name, link: inviteLink(event, user.id) } };
	}
};
