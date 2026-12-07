import { error } from '@sveltejs/kit';
import { db } from './db';
import { deleteImage, saveImage, type ImageChange } from './images';

export type Event = {
	id: number;
	year: number;
	wishlist_deadline: string;
	vote_deadline: string;
	budget_cents: number;
	settle_up: number;
};

export type Phase = 'wishes' | 'vote' | 'buy';

export type Wish = {
	id: number;
	title: string;
	url: string | null;
	price_cents: number | null;
	priority: number;
	note: string | null;
	image: string | null;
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

/** Until the wishlist deadline wishes can be deleted; afterwards the others may already be planning with them. */
export function wishesDeletable(event: Event): boolean {
	return phase(event) === 'wishes';
}

export function otherUsers(viewerId: number) {
	return db
		.prepare('SELECT id, name FROM users WHERE id != ? ORDER BY name')
		.all(viewerId) as { id: number; name: string }[];
}

// --- Own wishlist: only the plain wish fields, never votes, selection, comments or the givers' ideas ---

export function ownWishes(eventId: number, ownerId: number): Wish[] {
	return db
		.prepare(
			`SELECT id, title, url, price_cents, priority, note, image FROM wishes
			 WHERE event_id = ? AND owner_id = ? AND added_by IS NULL ORDER BY priority, id`
		)
		.all(eventId, ownerId) as Wish[];
}

/** When the recipient marked their own wishlist as complete, or null. Safe to show to everyone. */
export function listDoneAt(eventId: number, ownerId: number): number | null {
	const row = db
		.prepare('SELECT list_done_at FROM recipient_status WHERE event_id = ? AND recipient_id = ?')
		.get(eventId, ownerId) as { list_done_at: number | null } | undefined;
	return row?.list_done_at ?? null;
}

/** Marking it again moves the timestamp, so wishes added in between no longer count as new. */
export function setListDone(eventId: number, ownerId: number, done: boolean) {
	db.prepare(
		`INSERT INTO recipient_status (event_id, recipient_id, list_done_at) VALUES (?, ?, ?)
		 ON CONFLICT (event_id, recipient_id) DO UPDATE SET list_done_at = excluded.list_done_at`
	).run(eventId, ownerId, done ? Math.floor(Date.now() / 1000) : null);
}

export type WishInput = Omit<Wish, 'id' | 'image'>;

/** Stores, replaces or removes a wish's image. Call only after the wish itself was allowed to change. */
function applyImage(wishId: number | bigint, change: ImageChange) {
	if (!change) return;
	const old = db.prepare('SELECT image FROM wishes WHERE id = ?').get(wishId) as { image: string | null };
	const image = 'remove' in change ? null : saveImage(change);
	db.prepare('UPDATE wishes SET image = ? WHERE id = ?').run(image, wishId);
	deleteImage(old.image);
}

function deleteWishRow(wishId: number) {
	const row = db.prepare('DELETE FROM wishes WHERE id = ? RETURNING image').get(wishId) as
		| { image: string | null }
		| undefined;
	deleteImage(row?.image);
}

export function addWish(eventId: number, ownerId: number, wish: WishInput, image: ImageChange) {
	const { lastInsertRowid } = db
		.prepare(
			`INSERT INTO wishes (event_id, owner_id, title, url, price_cents, priority, note)
			 VALUES (?, ?, ?, ?, ?, ?, ?)`
		)
		.run(eventId, ownerId, wish.title, wish.url, wish.price_cents, wish.priority, wish.note);
	applyImage(lastInsertRowid, image);
}

export function updateWish(
	eventId: number,
	ownerId: number,
	wishId: number,
	wish: WishInput,
	image: ImageChange
) {
	const { changes } = db
		.prepare(
			`UPDATE wishes SET title = ?, url = ?, price_cents = ?, priority = ?, note = ?
			 WHERE id = ? AND event_id = ? AND owner_id = ? AND added_by IS NULL`
		)
		.run(wish.title, wish.url, wish.price_cents, wish.priority, wish.note, wishId, eventId, ownerId);
	if (changes) applyImage(wishId, image);
}

export function deleteWish(eventId: number, ownerId: number, wishId: number) {
	const own = db
		.prepare('SELECT 1 FROM wishes WHERE id = ? AND event_id = ? AND owner_id = ? AND added_by IS NULL')
		.get(wishId, eventId, ownerId);
	if (own) deleteWishRow(wishId);
}

/**
 * Starts the current round over: wishes, ideas, votes, comments and decisions go; people and settings stay.
 * Image files stay on disk, so restoring the backup taken before the reset brings them back too.
 */
export function resetEvent(eventId: number) {
	db.transaction(() => {
		for (const table of ['comments', 'comment_reads', 'recipient_status', 'wishes']) {
			db.prepare(`DELETE FROM ${table} WHERE event_id = ?`).run(eventId);
		}
	})();
}

// --- Gift planning for someone else. The recipient must never reach any of this. ---

function assertNotSelf(recipientId: number, viewerId: number) {
	if (recipientId === viewerId) error(403, 'Das ist deine eigene Liste – keine Spoiler!');
}

function plannableWish(eventId: number, wishId: number, viewerId: number) {
	const wish = db
		.prepare(
			'SELECT id, owner_id, selected, buyer_id, added_by FROM wishes WHERE id = ? AND event_id = ?'
		)
		.get(wishId, eventId) as
		| {
				id: number;
				owner_id: number;
				selected: number;
				buyer_id: number | null;
				added_by: number | null;
		  }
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
			`SELECT w.id, w.title, w.url, w.price_cents, w.paid_cents, w.priority, w.note, w.image,
			        w.created_at, w.selected, w.bought, w.buyer_id, b.name AS buyer, w.added_by, a.name AS added_by_name
			 FROM wishes w LEFT JOIN users b ON b.id = w.buyer_id LEFT JOIN users a ON a.id = w.added_by
			 WHERE w.event_id = ? AND w.owner_id = ?`
		)
		.all(eventId, recipientId) as (Wish & {
		created_at: number;
		paid_cents: number | null;
		selected: number;
		bought: number;
		buyer_id: number | null;
		buyer: string | null;
		added_by: number | null;
		added_by_name: string | null;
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
			price: w.paid_cents ?? w.price_cents,
			up: voters(w.id, 1),
			down: voters(w.id, -1),
			comments: comments.filter((c) => c.wish_id === w.id)
		}))
		.sort(
			(a, b) =>
				// The recipient's own wishes first, the givers' ideas below
				Number(a.added_by !== null) - Number(b.added_by !== null) ||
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
		finalized: isFinalized(eventId, recipientId),
		listDoneAt: listDoneAt(eventId, recipientId)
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

export function toggleSelected(eventId: number, wishId: number, viewerId: number) {
	const wish = plannableWish(eventId, wishId, viewerId);
	if (isFinalized(eventId, wish.owner_id)) error(409, 'Die Auswahl ist bereits beschlossen');
	if (wish.selected) {
		db.prepare(
			'UPDATE wishes SET selected = 0, buyer_id = NULL, bought = 0, paid_cents = NULL WHERE id = ?'
		).run(wishId);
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
		db.prepare('UPDATE wishes SET buyer_id = NULL, bought = 0, paid_cents = NULL WHERE id = ?').run(
			wishId
		);
	}
}

/** Marks a purchase as done with the amount paid (or corrects it), or as not bought after all. */
export function setBought(
	eventId: number,
	wishId: number,
	viewerId: number,
	bought: boolean,
	paidCents: number | null
) {
	const wish = plannableWish(eventId, wishId, viewerId);
	if (wish.buyer_id !== viewerId) error(403, 'Nur wer einkauft, kann das abhaken');
	db.prepare('UPDATE wishes SET bought = ?, paid_cents = ? WHERE id = ?').run(
		bought ? 1 : 0,
		bought ? paidCents : null,
		wishId
	);
}

/** A gift idea from the givers, e.g. a voucher to fill up the budget. Never shown to the recipient. */
export function addIdea(
	eventId: number,
	recipientId: number,
	viewerId: number,
	idea: WishInput,
	image: ImageChange
) {
	assertNotSelf(recipientId, viewerId);
	const { lastInsertRowid } = db
		.prepare(
			`INSERT INTO wishes (event_id, owner_id, added_by, title, url, price_cents, priority, note)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
		)
		.run(eventId, recipientId, viewerId, idea.title, idea.url, idea.price_cents, idea.priority, idea.note);
	applyImage(lastInsertRowid, image);
}

/** Only whoever had the idea can change it; the priority stays as it is. */
export function updateIdea(
	eventId: number,
	wishId: number,
	viewerId: number,
	idea: WishInput,
	image: ImageChange
) {
	const wish = plannableWish(eventId, wishId, viewerId);
	if (wish.added_by !== viewerId) error(403, 'Nur wer die Idee hatte, kann sie bearbeiten');
	db.prepare('UPDATE wishes SET title = ?, url = ?, price_cents = ?, note = ? WHERE id = ?').run(
		idea.title,
		idea.url,
		idea.price_cents,
		idea.note,
		wishId
	);
	applyImage(wishId, image);
}

export function deleteIdea(eventId: number, wishId: number, viewerId: number) {
	const wish = plannableWish(eventId, wishId, viewerId);
	if (!wish.added_by) error(403, 'Wünsche von der Liste können nur von der Person selbst gelöscht werden');
	if (wish.selected) error(409, 'Ausgewählte Ideen erst abwählen');
	deleteWishRow(wishId);
}

/** Who may see an image: the owner of the wish (never for ideas, that would spoil them) and all givers. */
export function canSeeImage(name: string, viewerId: number): boolean {
	const wish = db.prepare('SELECT owner_id, added_by FROM wishes WHERE image = ?').get(name) as
		| { owner_id: number; added_by: number | null }
		| undefined;
	return !!wish && (wish.owner_id !== viewerId || wish.added_by === null);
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
			   (SELECT COALESCE(SUM(COALESCE(paid_cents, price_cents)), 0) FROM wishes w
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
			      WHERE r.event_id = @event AND r.recipient_id = u.id), 0) AS finalized,
			   (SELECT list_done_at IS NOT NULL FROM recipient_status r
			      WHERE r.event_id = @event AND r.recipient_id = u.id) AS list_done,
			   (SELECT COUNT(*) FROM wishes w JOIN recipient_status r
			      ON r.event_id = w.event_id AND r.recipient_id = w.owner_id
			      WHERE w.event_id = @event AND w.owner_id = u.id AND w.added_by IS NULL
			        AND w.created_at > r.list_done_at) AS new_since_done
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
		list_done: number | null;
		new_since_done: number;
	}[];
}

/** Everything the viewer has promised to buy, across all recipients. */
export function myPurchases(eventId: number, viewerId: number) {
	return db
		.prepare(
			`SELECT w.id, w.title, w.url, COALESCE(w.paid_cents, w.price_cents) AS price_cents,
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

// --- Settlement: every purchase is shared equally by everyone except its recipient ---

export type Transfer = { from: string; fromId: number; to: string; toId: number; cents: number };

/**
 * Balances and transfers for the viewer. Only transfers involving the viewer are returned:
 * the full list would let a recipient work out what was spent on them.
 */
export function settlement(eventId: number, viewerId: number) {
	const users = db.prepare('SELECT id, name FROM users ORDER BY id').all() as {
		id: number;
		name: string;
	}[];
	const purchases = db
		.prepare(
			`SELECT owner_id, buyer_id, paid_cents FROM wishes
			 WHERE event_id = ? AND bought AND buyer_id IS NOT NULL AND paid_cents IS NOT NULL`
		)
		.all(eventId) as { owner_id: number; buyer_id: number; paid_cents: number }[];

	const balance = new Map(users.map((u) => [u.id, 0]));
	const add = (id: number, cents: number) => balance.set(id, (balance.get(id) ?? 0) + cents);
	let paidByViewer = 0;
	const viewerShares = new Map<number, number>();

	for (const p of purchases) {
		const givers = users.filter((u) => u.id !== p.owner_id);
		add(p.buyer_id, p.paid_cents);
		if (p.buyer_id === viewerId) paidByViewer += p.paid_cents;
		// Split in whole cents; the leftover cents go to the first givers.
		const base = Math.floor(p.paid_cents / givers.length);
		const rest = p.paid_cents - base * givers.length;
		givers.forEach((g, i) => {
			const share = base + (i < rest ? 1 : 0);
			add(g.id, -share);
			if (g.id === viewerId) viewerShares.set(p.owner_id, (viewerShares.get(p.owner_id) ?? 0) + share);
		});
	}

	// Greedy: the biggest debtor pays the biggest creditor until everything is settled.
	const name = new Map(users.map((u) => [u.id, u.name]));
	const debtors = [...balance].filter(([, c]) => c < 0).map(([id, c]) => ({ id, cents: -c }));
	const creditors = [...balance].filter(([, c]) => c > 0).map(([id, c]) => ({ id, cents: c }));
	debtors.sort((a, b) => b.cents - a.cents);
	creditors.sort((a, b) => b.cents - a.cents);
	const transfers: Transfer[] = [];
	for (let d = 0, c = 0; d < debtors.length && c < creditors.length; ) {
		const cents = Math.min(debtors[d].cents, creditors[c].cents);
		const from = debtors[d].id;
		const to = creditors[c].id;
		transfers.push({ from: name.get(from)!, fromId: from, to: name.get(to)!, toId: to, cents });
		debtors[d].cents -= cents;
		creditors[c].cents -= cents;
		if (debtors[d].cents === 0) d++;
		if (creditors[c].cents === 0) c++;
	}

	const openPurchases = db
		.prepare(
			`SELECT COUNT(*) AS n FROM wishes
			 WHERE event_id = ? AND selected AND NOT bought AND owner_id != ?`
		)
		.get(eventId, viewerId) as { n: number };

	return {
		/** Every purchase is split between everyone except its recipient */
		givers: users.length - 1,
		paid: paidByViewer,
		shares: users
			.filter((u) => viewerShares.has(u.id))
			.map((u) => ({ recipient: u.name, cents: viewerShares.get(u.id)! })),
		balance: balance.get(viewerId) ?? 0,
		transfers: transfers.filter((t) => t.fromId === viewerId || t.toId === viewerId),
		openPurchases: openPurchases.n
	};
}

