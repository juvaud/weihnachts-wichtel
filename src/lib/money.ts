/** Parses "24,99", "24.99" or "24" into cents. Returns null for empty input, NaN for garbage. */
export function parseEuro(input: string | null | undefined): number | null {
	const value = (input ?? '').trim().replace('€', '').trim();
	if (!value) return null;
	if (!/^\d+([.,]\d{1,2})?$/.test(value)) return NaN;
	return Math.round(Number(value.replace(',', '.')) * 100);
}

export function formatEuro(cents: number | null | undefined): string {
	if (cents == null) return '–';
	return (cents / 100).toLocaleString('de-DE', {
		style: 'currency',
		currency: 'EUR',
		minimumFractionDigits: cents % 100 === 0 ? 0 : 2
	});
}

export function euroInput(cents: number | null | undefined): string {
	if (cents == null) return '';
	return (cents / 100).toFixed(2).replace('.', ',').replace(/,00$/, '');
}
