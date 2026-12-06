import { randomBytes } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { path as dbPath } from './db';

/** Wish images live next to the database, so they are in the same volume. */
const dir = join(dirname(dbPath), 'bilder');
mkdirSync(dir, { recursive: true });

// The browser shrinks photos before uploading; this limit is for uploads without JavaScript.
// Keep BODY_SIZE_LIMIT (Dockerfile) above it.
const MAX_BYTES = 6_000_000;

export const IMAGE_TYPES: Record<string, string> = {
	jpg: 'image/jpeg',
	png: 'image/png',
	webp: 'image/webp',
	gif: 'image/gif'
};

/** A new image for a wish, { remove } to delete the current one, or null to keep it. */
export type ImageChange = { data: Buffer; ext: string } | { remove: true } | null;

/** Reads the image fields of a wish form. Returns an error message for the user instead. */
export async function parseImage(form: FormData): Promise<ImageChange | string> {
	const file = form.get('image');
	if (file instanceof File && file.size > 0) {
		if (file.size > MAX_BYTES) return 'Das Bild ist zu groß (höchstens 6 MB).';
		const data = Buffer.from(await file.arrayBuffer());
		const ext = sniff(data);
		if (!ext) return 'Bitte ein Foto als JPG, PNG, WebP oder GIF hochladen.';
		return { data, ext };
	}
	return form.get('remove_image') ? { remove: true } : null;
}

/** Only trusts the file's content, never its name or the type the browser claims. */
function sniff(data: Buffer): string | null {
	if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'jpg';
	if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
	if (data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP') return 'webp';
	if (data.toString('ascii', 0, 4) === 'GIF8') return 'gif';
	return null;
}

/** Stores the image under a random name, which also makes the URL unguessable and cacheable forever. */
export function saveImage(image: { data: Buffer; ext: string }): string {
	const name = `${randomBytes(16).toString('hex')}.${image.ext}`;
	writeFileSync(join(dir, name), image.data);
	return name;
}

export function deleteImage(name: string | null | undefined) {
	if (name && isImageName(name)) rmSync(join(dir, name), { force: true });
}

export function isImageName(name: string): boolean {
	return /^[0-9a-f]{32}\.(jpg|png|webp|gif)$/.test(name);
}

export function imageFile(name: string): string {
	return join(dir, name);
}
