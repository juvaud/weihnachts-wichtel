import { error, fail } from '@sveltejs/kit';
import {
	addWish,
	currentEvent,
	deleteWish,
	ownWishes,
	updateWish,
	wishlistOpen
} from '#lib/server/gifts.js';
import { parseWish } from '#lib/server/wish-form.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const event = currentEvent();
	return { wishes: ownWishes(event.id, locals.user!.id), open: wishlistOpen(event) };
};

function editableEvent() {
	const event = currentEvent();
	if (!wishlistOpen(event)) error(409, 'Der Stichtag für Wunschlisten ist vorbei.');
	return event;
}

export const actions: Actions = {
	add: async ({ request, locals }) => {
		const event = editableEvent();
		const wish = parseWish(await request.formData());
		if (typeof wish === 'string') return fail(400, { message: wish });
		addWish(event.id, locals.user!.id, wish);
	},
	update: async ({ request, locals }) => {
		const event = editableEvent();
		const form = await request.formData();
		const wish = parseWish(form);
		if (typeof wish === 'string') return fail(400, { message: wish, id: Number(form.get('id')) });
		updateWish(event.id, locals.user!.id, Number(form.get('id')), wish);
	},
	delete: async ({ request, locals }) => {
		const event = editableEvent();
		const form = await request.formData();
		deleteWish(event.id, locals.user!.id, Number(form.get('id')));
	}
};
