/** Formats YYYY-MM-DD as "10. Dezember". */
export function formatDate(isoDate: string): string {
	return new Date(`${isoDate}T12:00:00`).toLocaleDateString('de-DE', {
		day: 'numeric',
		month: 'long'
	});
}

export function formatTimestamp(unixSeconds: number): string {
	return new Date(unixSeconds * 1000).toLocaleString('de-DE', {
		day: 'numeric',
		month: 'short',
		hour: '2-digit',
		minute: '2-digit'
	});
}

export const priorityStars = (priority: number) => '⭐'.repeat(4 - priority);
