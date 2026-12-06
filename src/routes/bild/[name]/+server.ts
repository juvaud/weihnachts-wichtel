import { error } from '@sveltejs/kit';
import { readFile } from 'node:fs/promises';
import { canSeeImage } from '#lib/server/gifts.js';
import { IMAGE_TYPES, imageFile, isImageName } from '#lib/server/images.js';
import type { RequestHandler } from './$types';

// Logged-in users only (hooks.server.ts). Ideas' images stay hidden from the recipient like the ideas themselves.
export const GET: RequestHandler = async ({ params, locals }) => {
	const name = params.name;
	if (!isImageName(name) || !canSeeImage(name, locals.user!.id)) error(404, 'Bild nicht gefunden');
	const data = await readFile(imageFile(name)).catch(() => error(404, 'Bild nicht gefunden'));
	return new Response(new Uint8Array(data), {
		headers: {
			'Content-Type': IMAGE_TYPES[name.split('.')[1]],
			// A changed image gets a new name, so the old one never changes
			'Cache-Control': 'private, max-age=31536000, immutable',
			'X-Content-Type-Options': 'nosniff'
		}
	});
};
