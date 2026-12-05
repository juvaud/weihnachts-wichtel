import { json } from '@sveltejs/kit';
import { linkPreview } from '#lib/server/link-preview.js';
import type { RequestHandler } from './$types';

// Logged-in users only (hooks.server.ts): fills in title and price when a link is pasted into a wish.
export const GET: RequestHandler = async ({ url }) => {
	return json(await linkPreview(url.searchParams.get('url') ?? ''));
};
