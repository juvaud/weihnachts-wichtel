import { error, fail } from '@sveltejs/kit';
import {
	addWish,
	currentEvent,
	deleteWish,
	listDoneAt,
	ownWishes,
	setListDone,
	updateWish,
	wishesDeletable
} from '#lib/server/gifts.js';
import { parseImage } from '#lib/server/images.js';
import { parseWish } from '#lib/server/wish-form.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const event = currentEvent();
	return {
		wishes: ownWishes(event.id, locals.user!.id),
		deletable: wishesDeletable(event),
		listDone: listDoneAt(event.id, locals.user!.id) !== null
	};
};

export const actions: Actions = {
	add: async ({ request, locals }) => {
		const event = currentEvent();
		const form = await request.formData();
		const wish = parseWish(form);
		if (typeof wish === 'string') return fail(400, { message: wish });
		const image = await parseImage(form);
		if (typeof image === 'string') return fail(400, { message: image });
		addWish(event.id, locals.user!.id, wish, image);
	},
	update: async ({ request, locals }) => {
		const event = currentEvent();
		const form = await request.formData();
		const wish = parseWish(form);
		if (typeof wish === 'string') return fail(400, { message: wish, id: Number(form.get('id')) });
		const image = await parseImage(form);
		if (typeof image === 'string') return fail(400, { message: image, id: Number(form.get('id')) });
		updateWish(event.id, locals.user!.id, Number(form.get('id')), wish, image);
	},
	done: async ({ request, locals }) => {
		const form = await request.formData();
		setListDone(currentEvent().id, locals.user!.id, form.get('value') === '1');
	},
	delete: async ({ request, locals }) => {
		const event = currentEvent();
		if (!wishesDeletable(event)) error(409, 'Nach dem Stichtag können Wünsche nicht mehr gelöscht werden.');
		const form = await request.formData();
		deleteWish(event.id, locals.user!.id, Number(form.get('id')));
	}
};
