import { error } from '@sveltejs/kit';
import { currentEvent, settlement } from '#lib/server/gifts.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const event = currentEvent();
	if (!event.settle_up) error(404, 'Die Abrechnung ist ausgeschaltet');
	return settlement(event.id, locals.user!.id);
};
