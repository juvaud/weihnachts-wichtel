import { fail, redirect } from '@sveltejs/kit';
import { createSession, login } from '#lib/server/auth.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	if (locals.user) redirect(303, '/');
};

export const actions: Actions = {
	default: async ({ request, cookies }) => {
		const form = await request.formData();
		const email = String(form.get('email') ?? '').trim();
		const user = login(email, String(form.get('password') ?? ''));
		if (!user) return fail(400, { email, message: 'E-Mail oder Passwort stimmt nicht.' });
		createSession(user.id, cookies);
		redirect(303, '/');
	}
};
