import { currentEvent, phase } from '#lib/server/gifts.js';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => {
	const event = currentEvent();
	return { user: locals.user, event, phase: phase(event) };
};
