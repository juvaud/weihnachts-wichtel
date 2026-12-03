import { parseEuro } from '../money';
import type { WishInput } from './gifts';

/** Validates the wish form fields. Returns an error message for the user instead of the wish. */
export function parseWish(form: FormData): WishInput | string {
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
