import { fail, redirect } from '@sveltejs/kit';
import {
	addComment,
	currentEvent,
	deleteComment,
	markCommentsSeen,
	recipientView,
	setAgreedPrice,
	setBuyer,
	setFinalized,
	toggleBought,
	toggleSelected,
	toggleVote
} from '#lib/server/gifts.js';
import { parseEuro } from '#lib/money.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals, depends }) => {
	depends('app:plan');
	const recipientId = Number(params.id);
	if (recipientId === locals.user!.id) redirect(303, '/meine-liste');
	const eventId = currentEvent().id;
	const view = recipientView(eventId, recipientId, locals.user!.id);
	return { ...view, lastSeen: markCommentsSeen(eventId, recipientId, locals.user!.id) };
};

/** Wraps an action that only needs the current event, the viewer and the posted form. */
function action(fn: (eventId: number, viewerId: number, form: FormData, recipientId: number) => unknown) {
	return async ({ request, locals, params }: Parameters<Actions[string]>[0]) => {
		return fn(currentEvent().id, locals.user!.id, await request.formData(), Number(params.id));
	};
}

const wishId = (form: FormData) => Number(form.get('wish'));

export const actions: Actions = {
	vote: action((event, viewer, form) =>
		toggleVote(event, wishId(form), viewer, form.get('value') === '-1' ? -1 : 1)
	),
	price: action((event, viewer, form) => {
		const cents = parseEuro(String(form.get('price') ?? ''));
		if (Number.isNaN(cents)) return fail(400, { message: 'Preis bitte als Zahl, z. B. 24,99.' });
		setAgreedPrice(event, wishId(form), viewer, cents);
	}),
	select: action((event, viewer, form) => toggleSelected(event, wishId(form), viewer)),
	buy: action((event, viewer, form) => setBuyer(event, wishId(form), viewer, true)),
	unbuy: action((event, viewer, form) => setBuyer(event, wishId(form), viewer, false)),
	bought: action((event, viewer, form) => toggleBought(event, wishId(form), viewer)),
	finalize: action((event, viewer, form, recipient) =>
		setFinalized(event, recipient, viewer, form.get('value') === '1')
	),
	comment: action((event, viewer, form, recipient) => {
		const body = String(form.get('body') ?? '').trim();
		if (!body) return fail(400, { message: 'Leerer Kommentar.' });
		if (body.length > 2000) return fail(400, { message: 'Kommentar ist zu lang.' });
		addComment(event, recipient, form.get('wish') ? wishId(form) : null, viewer, body);
	}),
	deleteComment: action((_event, viewer, form) => deleteComment(Number(form.get('comment')), viewer))
};
