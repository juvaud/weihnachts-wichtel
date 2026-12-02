import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { MIN_PASSWORD_LENGTH, createSession, hashPassword, userCount } from '#lib/server/auth.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	if (userCount() > 0) redirect(303, '/login');
};

export const actions: Actions = {
	default: async ({ request, cookies }) => {
		if (userCount() > 0) redirect(303, '/login');
		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim();
		const email = String(form.get('email') ?? '').trim();
		const password = String(form.get('password') ?? '');

		if (!name || !email) return fail(400, { name, email, message: 'Bitte Name und E-Mail angeben.' });
		if (password.length < MIN_PASSWORD_LENGTH)
			return fail(400, { name, email, message: `Passwort braucht mindestens ${MIN_PASSWORD_LENGTH} Zeichen.` });

		const { lastInsertRowid } = db
			.prepare('INSERT INTO users (name, email, password_hash, is_admin) VALUES (?, ?, ?, 1)')
			.run(name, email, hashPassword(password));
		createSession(Number(lastInsertRowid), cookies);
		redirect(303, '/admin');
	}
};
