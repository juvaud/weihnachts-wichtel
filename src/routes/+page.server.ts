import { currentEvent, myPurchases, overview, ownWishes } from '#lib/server/gifts.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const event = currentEvent();
	const viewerId = locals.user!.id;
	return {
		people: overview(event.id, viewerId),
		purchases: myPurchases(event.id, viewerId),
		ownWishCount: ownWishes(event.id, viewerId).length
	};
};
