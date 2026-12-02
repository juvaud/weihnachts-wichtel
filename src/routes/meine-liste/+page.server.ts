import { error, fail } from '@sveltejs/kit';
import { parseEuro } from '#lib/money.js';
import {
	addWish,
	currentEvent,
	deleteWish,
	ownWishes,
	updateWish,
	wishlistOpen,
	type WishInput
} from '#lib/server/gifts.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const event = currentEvent();
	return { wishes: ownWishes(event.id, locals.user!.id), open: wishlistOpen(event) };
};

function parseWish(form: FormData): WishInput | string {
	const title = String(form.get('title') ?? '').trim();
	const url = String(form.get('url') ?? '').trim() || null;
	const price_cents = parseEuro(String(form.get('price') ?? ''));
	const priority = Number(form.get('priority'));
	const note = String(form.get('note') ?? '').trim() || null;

	if (!title) return 'Bitte gib dem Wunsch einen Titel.';
	if (url && !/^https?:\/\//i.test(url)) return 'Der Link muss mit http:// oder https:// beginnen.';
	if (Number.isNaN(price_cents)) return 'Den Preis bitte als Zahl angeben, z. B. 24,99.';
	if (![1, 2, 3].includes(priority)) return 'Ungültige Priorität.';
	return { title, url, price_cents, priority, note };
}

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
