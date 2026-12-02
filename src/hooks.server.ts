import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { SESSION_COOKIE, userCount, userFromSession } from '#lib/server/auth.js';

const PUBLIC_PATHS = ['/login', '/einladung/', '/einrichtung'];

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.user = userFromSession(event.cookies.get(SESSION_COOKIE));

	const path = event.url.pathname;
	const isPublic = PUBLIC_PATHS.some((p) => path.startsWith(p));

	if (userCount() === 0 && path !== '/einrichtung') redirect(303, '/einrichtung');
	if (!event.locals.user && !isPublic) redirect(303, '/login');

	return resolve(event);
};
