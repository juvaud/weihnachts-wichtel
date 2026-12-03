import { error } from '@sveltejs/kit';
import { formatEuro } from '../money';
import { db } from './db';

export type Event = {
	id: number;
	year: number;
	wishlist_deadline: string;
	vote_deadline: string;
	budget_cents: number;
};

export type Phase = 'wishes' | 'vote' | 'buy';

export type Wish = {
	id: number;
	title: string;
	url: string | null;
	price_cents: number | null;
	priority: number;
	note: string | null;
};

export type Comment = {
	id: number;
	wish_id: number | null;
	author_id: number;
	author: string;
	body: string;
	created_at: number;
};

/** Today's date as YYYY-MM-DD in German time, so deadlines end at local midnight. */
export function today(): string {
	return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
}

export function currentEvent(): Event {
	const event = db.prepare('SELECT * FROM events ORDER BY year DESC LIMIT 1').get() as
		| Event
		| undefined;
	if (event) return event;
	const year = Number(today().slice(0, 4));
	db.prepare(
		'INSERT INTO events (year, wishlist_deadline, vote_deadline) VALUES (?, ?, ?)'
	).run(year, `${year}-12-10`, `${year}-12-18`);
	return currentEvent();
}

export function phase(event: Event): Phase {
	const t = today();
	if (t <= event.wishlist_deadline) return 'wishes';
	if (t <= event.vote_deadline) return 'vote';
	return 'buy';
}

export function wishlistOpen(event: Event): boolean {
	return phase(event) === 'wishes';
}

export function otherUsers(viewerId: number) {
	return db
		.prepare('SELECT id, name FROM users WHERE id != ? ORDER BY name')
		.all(viewerId) as { id: number; name: string }[];
}

// --- Own wishlist: only the plain wish fields, never votes, selection or comments ---

export function ownWishes(eventId: number, ownerId: number): Wish[] {
	return db
		.prepare(
			`SELECT id, title, url, price_cents, priority, note FROM wishes
			 WHERE event_id = ? AND owner_id = ? ORDER BY priority, id`
		)
		.all(eventId, ownerId) as Wish[];
}

export type WishInput = Omit<Wish, 'id'>;

export function addWish(eventId: number, ownerId: number, wish: WishInput) {
	db.prepare(
		`INSERT INTO wishes (event_id, owner_id, title, url, price_cents, priority, note)
		 VALUES (?, ?, ?, ?, ?, ?, ?)`
	).run(eventId, ownerId, wish.title, wish.url, wish.price_cents, wish.priority, wish.note);
}

export function updateWish(eventId: number, ownerId: number, wishId: number, wish: WishInput) {
	db.prepare(
		`UPDATE wishes SET title = ?, url = ?, price_cents = ?, priority = ?, note = ?
		 WHERE id = ? AND event_id = ? AND owner_id = ?`
	).run(wish.title, wish.url, wish.price_cents, wish.priority, wish.note, wishId, eventId, ownerId);
}

export function deleteWish(eventId: number, ownerId: number, wishId: number) {
	db.prepare('DELETE FROM wishes WHERE id = ? AND event_id = ? AND owner_id = ?').run(
		wishId,
		eventId,
		ownerId
	);
}

// --- Gift planning for someone else. The recipient must never reach any of this. ---

function assertNotSelf(recipientId: number, viewerId: number) {
	if (recipientId === viewerId) error(403, 'Das ist deine eigene Liste – keine Spoiler!');
}

function plannableWish(eventId: number, wishId: number, viewerId: number) {
	const wish = db
		.prepare('SELECT id, owner_id, selected, buyer_id FROM wishes WHERE id = ? AND event_id = ?')
		.get(wishId, eventId) as
		| { id: number; owner_id: number; selected: number; buyer_id: number | null }
		| undefined;
	if (!wish) error(404, 'Wunsch nicht gefunden');
	assertNotSelf(wish.owner_id, viewerId);
	return wish;
}

export function isFinalized(eventId: number, recipientId: number): boolean {
	const row = db
		.prepare('SELECT finalized FROM recipient_status WHERE event_id = ? AND recipient_id = ?')
		.get(eventId, recipientId) as { finalized: number } | undefined;
	return !!row?.finalized;
}

export function recipientView(eventId: number, recipientId: number, viewerId: number) {
	assertNotSelf(recipientId, viewerId);
	const recipient = db.prepare('SELECT id, name FROM users WHERE id = ?').get(recipientId) as
		| { id: number; name: string }
		| undefined;
	if (!recipient) error(404, 'Person nicht gefunden');

	const wishes = db
		.prepare(
			`SELECT w.id, w.title, w.url, w.price_cents, w.agreed_price_cents, w.priority, w.note,
			        w.selected, w.bought, w.buyer_id, b.name AS buyer
			 FROM wishes w LEFT JOIN users b ON b.id = w.buyer_id
			 WHERE w.event_id = ? AND w.owner_id = ?`
		)
		.all(eventId, recipientId) as (Wish & {
		agreed_price_cents: number | null;
		selected: number;
		bought: number;
		buyer_id: number | null;
		buyer: string | null;
	})[];

	const votes = db
		.prepare(
			`SELECT v.wish_id, v.value, u.id, u.name FROM votes v
			 JOIN users u ON u.id = v.voter_id
			 JOIN wishes w ON w.id = v.wish_id
			 WHERE w.event_id = ? AND w.owner_id = ? ORDER BY u.name`
		)
		.all(eventId, recipientId) as { wish_id: number; value: number; id: number; name: string }[];

	const comments = db
		.prepare(
			`SELECT c.id, c.wish_id, c.author_id, u.name AS author, c.body, c.created_at
			 FROM comments c JOIN users u ON u.id = c.author_id
			 WHERE c.event_id = ? AND c.recipient_id = ? ORDER BY c.created_at DESC, c.id DESC`
		)
		.all(eventId, recipientId) as Comment[];

	const voters = (wishId: number, value: number) =>
		votes
			.filter((v) => v.wish_id === wishId && v.value === value)
			.map(({ id, name }) => ({ id, name }));

	const result = wishes
		.map((w) => ({
			...w,
			price: w.agreed_price_cents ?? w.price_cents,
			up: voters(w.id, 1),
			down: voters(w.id, -1),
			comments: comments.filter((c) => c.wish_id === w.id)
		}))
		.sort(
			(a, b) =>
				b.selected - a.selected ||
				b.up.length - b.down.length - (a.up.length - a.down.length) ||
				a.priority - b.priority
		);

	return {
		recipient,
		wishes: result,
		generalComments: comments.filter((c) => c.wish_id === null),
		selectedCents: result
			.filter((w) => w.selected)
			.reduce((sum, w) => sum + (w.price ?? 0), 0),
		finalized: isFinalized(eventId, recipientId)
	};
}

/** Records that the viewer just looked at the planning page. Returns when they last saw it (0 = never). */
export function markCommentsSeen(eventId: number, recipientId: number, viewerId: number): number {
	assertNotSelf(recipientId, viewerId);
	const row = db
		.prepare(
			'SELECT seen_at FROM comment_reads WHERE event_id = ? AND recipient_id = ? AND reader_id = ?'
		)
		.get(eventId, recipientId, viewerId) as { seen_at: number } | undefined;
	db.prepare(
		`INSERT INTO comment_reads (event_id, recipient_id, reader_id, seen_at) VALUES (?, ?, ?, unixepoch())
		 ON CONFLICT (event_id, recipient_id, reader_id) DO UPDATE SET seen_at = excluded.seen_at`
	).run(eventId, recipientId, viewerId);
	return row?.seen_at ?? 0;
}

/** Clicking the same thumb again takes the vote back; the other thumb switches it. */
export function toggleVote(eventId: number, wishId: number, viewerId: number, value: 1 | -1) {
	plannableWish(eventId, wishId, viewerId);
	const removed = db
		.prepare('DELETE FROM votes WHERE wish_id = ? AND voter_id = ? AND value = ?')
		.run(wishId, viewerId, value);
	if (removed.changes === 0) {
		db.prepare(
			`INSERT INTO votes (wish_id, voter_id, value) VALUES (?, ?, ?)
			 ON CONFLICT (wish_id, voter_id) DO UPDATE SET value = excluded.value`
		).run(wishId, viewerId, value);
	}
}

/** Overrides the wishlist price for planning (null = back to the wishlist price) and notes it in the wish's comments. */
export function setAgreedPrice(
	eventId: number,
	wishId: number,
	viewerId: number,
	cents: number | null
) {
	const wish = plannableWish(eventId, wishId, viewerId);
	if (isFinalized(eventId, wish.owner_id)) error(409, 'Die Auswahl ist bereits beschlossen');
	const { price_cents, agreed_price_cents } = db
		.prepare('SELECT price_cents, agreed_price_cents FROM wishes WHERE id = ?')
		.get(wishId) as { price_cents: number | null; agreed_price_cents: number | null };
	const agreed = cents === price_cents ? null : cents;
	if (agreed === agreed_price_cents) return;
	db.prepare('UPDATE wishes SET agreed_price_cents = ? WHERE id = ?').run(agreed, wishId);
	const body =
		agreed === null
			? `💶 Preis zurückgesetzt auf ${formatEuro(price_cents)} (laut Wunschliste)`
			: `💶 Preis geändert auf ${formatEuro(agreed)} (Wunschliste: ${formatEuro(price_cents)})`;
	addComment(eventId, wish.owner_id, wishId, viewerId, body);
}

export function toggleSelected(eventId: number, wishId: number, viewerId: number) {
	const wish = plannableWish(eventId, wishId, viewerId);
	if (isFinalized(eventId, wish.owner_id)) error(409, 'Die Auswahl ist bereits beschlossen');
	if (wish.selected) {
		db.prepare('UPDATE wishes SET selected = 0, buyer_id = NULL, bought = 0 WHERE id = ?').run(
			wishId
		);
	} else {
		db.prepare('UPDATE wishes SET selected = 1 WHERE id = ?').run(wishId);
	}
}

export function setBuyer(eventId: number, wishId: number, viewerId: number, claim: boolean) {
	const wish = plannableWish(eventId, wishId, viewerId);
	if (!wish.selected) error(409, 'Nur ausgewählte Wünsche können gekauft werden');
	if (claim) {
		if (wish.buyer_id && wish.buyer_id !== viewerId) error(409, 'Jemand anderes kauft das schon');
		db.prepare('UPDATE wishes SET buyer_id = ? WHERE id = ?').run(viewerId, wishId);
	} else if (wish.buyer_id === viewerId) {
		db.prepare('UPDATE wishes SET buyer_id = NULL, bought = 0 WHERE id = ?').run(wishId);
	}
}

export function toggleBought(eventId: number, wishId: number, viewerId: number) {
	const wish = plannableWish(eventId, wishId, viewerId);
	if (wish.buyer_id !== viewerId) error(403, 'Nur wer einkauft, kann das abhaken');
	db.prepare('UPDATE wishes SET bought = 1 - bought WHERE id = ?').run(wishId);
}

export function addComment(
	eventId: number,
	recipientId: number,
	wishId: number | null,
	viewerId: number,
	body: string
) {
	assertNotSelf(recipientId, viewerId);
	if (wishId !== null) {
		const wish = plannableWish(eventId, wishId, viewerId);
		if (wish.owner_id !== recipientId) error(400, 'Wunsch gehört nicht zu dieser Person');
	}
	db.prepare(
		'INSERT INTO comments (event_id, recipient_id, wish_id, author_id, body) VALUES (?, ?, ?, ?, ?)'
	).run(eventId, recipientId, wishId, viewerId, body);
}

export function deleteComment(commentId: number, viewerId: number) {
	db.prepare('DELETE FROM comments WHERE id = ? AND author_id = ?').run(commentId, viewerId);
}

export function setFinalized(eventId: number, recipientId: number, viewerId: number, value: boolean) {
	assertNotSelf(recipientId, viewerId);
	db.prepare(
		`INSERT INTO recipient_status (event_id, recipient_id, finalized) VALUES (?, ?, ?)
		 ON CONFLICT (event_id, recipient_id) DO UPDATE SET finalized = excluded.finalized`
	).run(eventId, recipientId, value ? 1 : 0);
}

/** Dashboard rows for everyone except the viewer. */
export function overview(eventId: number, viewerId: number) {
	return db
		.prepare(
			`SELECT u.id, u.name,
			   (SELECT COUNT(*) FROM wishes w WHERE w.event_id = @event AND w.owner_id = u.id) AS wish_count,
			   (SELECT COALESCE(SUM(COALESCE(agreed_price_cents, price_cents)), 0) FROM wishes w
			      WHERE w.event_id = @event AND w.owner_id = u.id AND w.selected) AS selected_cents,
			   (SELECT COUNT(*) FROM votes v JOIN wishes w ON w.id = v.wish_id
			      WHERE w.event_id = @event AND w.owner_id = u.id AND v.voter_id = @viewer) AS my_votes,
			   (SELECT COUNT(*) FROM comments c
			      WHERE c.event_id = @event AND c.recipient_id = u.id) AS comment_count,
			   (SELECT COUNT(*) FROM comments c
			      WHERE c.event_id = @event AND c.recipient_id = u.id AND c.author_id != @viewer
			        AND c.created_at > COALESCE((SELECT seen_at FROM comment_reads r
			          WHERE r.event_id = @event AND r.recipient_id = u.id AND r.reader_id = @viewer), 0)
			   ) AS new_comments,
			   (SELECT COUNT(*) FROM wishes w
			      WHERE w.event_id = @event AND w.owner_id = u.id AND w.buyer_id = @viewer) AS my_purchases,
			   COALESCE((SELECT finalized FROM recipient_status r
			      WHERE r.event_id = @event AND r.recipient_id = u.id), 0) AS finalized
			 FROM users u WHERE u.id != @viewer ORDER BY u.name`
		)
		.all({ event: eventId, viewer: viewerId }) as {
		id: number;
		name: string;
		wish_count: number;
		selected_cents: number;
		my_votes: number;
		comment_count: number;
		new_comments: number;
		my_purchases: number;
		finalized: number;
	}[];
}

/** Everything the viewer has promised to buy, across all recipients. */
export function myPurchases(eventId: number, viewerId: number) {
	return db
		.prepare(
			`SELECT w.id, w.title, w.url, COALESCE(w.agreed_price_cents, w.price_cents) AS price_cents,
			        w.bought, u.id AS recipient_id, u.name AS recipient
			 FROM wishes w JOIN users u ON u.id = w.owner_id
			 WHERE w.event_id = ? AND w.buyer_id = ? AND w.owner_id != ? ORDER BY u.name`
		)
		.all(eventId, viewerId, viewerId) as {
		id: number;
		title: string;
		url: string | null;
		price_cents: number | null;
		bought: number;
		recipient_id: number;
		recipient: string;
	}[];
}
