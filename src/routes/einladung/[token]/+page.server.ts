import { error, fail, redirect } from '@sveltejs/kit';
import {
	MIN_PASSWORD_LENGTH,
	acceptInvite,
	createSession,
	userFromInvite
} from '#lib/server/auth.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
	const user = userFromInvite(params.token);
	if (!user) error(404, 'Dieser Einladungslink ist ungültig oder abgelaufen.');
	return { name: user.name, email: user.email };
};

export const actions: Actions = {
	default: async ({ params, request, cookies }) => {
		const user = userFromInvite(params.token);
		if (!user) error(404, 'Dieser Einladungslink ist ungültig oder abgelaufen.');

		const form = await request.formData();
		const password = String(form.get('password') ?? '');
		if (password.length < MIN_PASSWORD_LENGTH)
			return fail(400, { message: `Passwort braucht mindestens ${MIN_PASSWORD_LENGTH} Zeichen.` });
		if (password !== form.get('confirm'))
			return fail(400, { message: 'Die Passwörter stimmen nicht überein.' });

		acceptInvite(user.id, password);
		createSession(user.id, cookies);
		redirect(303, '/meine-liste');
	}
};
