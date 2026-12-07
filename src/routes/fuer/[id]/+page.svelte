<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidate } from '$app/navigation';
	import Comments from '#lib/Comments.svelte';
	import Linkify from '#lib/Linkify.svelte';
	import PaidDialog from '#lib/PaidDialog.svelte';
	import WishFields from '#lib/WishFields.svelte';
	import WishImage from '#lib/WishImage.svelte';
	import { priorityStars } from '#lib/date.js';
	import { formatEuro } from '#lib/money.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// Pick up comments and votes from the others without a manual reload.
	onMount(() => {
		const refresh = () => {
			if (!document.hidden) invalidate('app:plan');
		};
		const timer = setInterval(refresh, 10_000);
		document.addEventListener('visibilitychange', refresh);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', refresh);
		};
	});

	const viewerId = $derived(data.user!.id);
	const budget = $derived(data.event.budget_cents);
	const percent = $derived(Math.min(100, Math.round((data.selectedCents / budget) * 100)));
	const over = $derived(data.selectedCents > budget);

	// Every vote or comment reloads the data and the server then reports "just seen".
	// Keep the value from when the page was opened so the markers stay until you leave.
	let baseline = { recipient: -1, since: 0 };
	const since = $derived.by(() => {
		if (baseline.recipient !== data.recipient.id) {
			baseline = { recipient: data.recipient.id, since: data.lastSeen };
		}
		return baseline.since;
	});
	const countNew = (comments: { author_id: number; created_at: number }[]) =>
		comments.filter((c) => c.author_id !== viewerId && c.created_at > since).length;
	// Open/closed state of the comment sections, owned here so a refresh never collapses them.
	// Sections with new comments start open.
	let openComments = $state<Record<number, boolean>>({});
	let editingIdea = $state<number | null>(null);
	const commentsOpen = (wish: { id: number; comments: { author_id: number; created_at: number }[] }) =>
		openComments[wish.id] ?? countNew(wish.comments) > 0;

	const newTotal = $derived(
		countNew(data.generalComments) + data.wishes.reduce((n, w) => n + countNew(w.comments), 0)
	);

	const isNewSinceDone = (w: { added_by: number | null; created_at: number }) =>
		data.listDoneAt !== null && w.added_by === null && w.created_at > data.listDoneAt;
	const newSinceDone = $derived(data.wishes.filter(isNewSinceDone).length);
</script>

<p><a href="/">← Übersicht</a></p>
<h1>Geschenke für {data.recipient.name}</h1>
{#if data.listDoneAt !== null}
	<p>
		<span class="badge green">✓ Liste fertig</span> {data.recipient.name} hat alle Wünsche eingetragen.
		{#if newSinceDone}
			<span class="badge warn">{newSinceDone} {newSinceDone === 1 ? 'Wunsch' : 'Wünsche'} danach ergänzt</span>
		{/if}
	</p>
{:else if data.wishes.some((w) => w.added_by === null)}
	<p class="muted">{data.recipient.name} ergänzt die Wunschliste vielleicht noch.</p>
{/if}
{#if newTotal}
	<p class="new-hint">
		<span class="badge new">{newTotal} neu</span>
		{newTotal === 1 ? 'Neuer Kommentar' : 'Neue Kommentare'} seit deinem letzten Besuch
	</p>
{/if}

<div class="card summary" class:done={data.finalized}>
	<div class="totals">
		<strong>Auswahl: {formatEuro(data.selectedCents)} von {formatEuro(budget)}</strong>
		{#if data.finalized}
			<span class="badge green">✓ beschlossen</span>
		{:else if over}
			<span class="badge warn">{formatEuro(data.selectedCents - budget)} drüber</span>
		{:else}
			<span class="muted">{formatEuro(budget - data.selectedCents)} frei</span>
		{/if}
	</div>
	<div class="bar" class:over><div style:width="{percent}%"></div></div>
</div>

<form method="post" action="?/finalize" class="finalize" use:enhance>
		<input type="hidden" name="value" value={data.finalized ? '0' : '1'} />
		{#if data.finalized}
			<button class="link">Beschluss wieder aufheben</button>
		{:else}
			<button disabled={data.selectedCents === 0}>Auswahl beschließen</button>
		{/if}
</form>

{#if form && 'message' in form && !('id' in form)}<p class="error">{form.message}</p>{/if}

{#each data.wishes as wish (wish.id)}
	{@const up = wish.up.some((v) => v.id === viewerId)}
	{@const down = wish.down.some((v) => v.id === viewerId)}
	{@const newComments = countNew(wish.comments)}
	<article class="card" class:selected={wish.selected}>
		<div class="head">
			<div>
				<strong>{wish.title}</strong>
				{#if wish.added_by}
					<span class="badge" title="{data.recipient.name} sieht diese Idee nicht">
						💡 Idee von {wish.added_by === viewerId ? 'dir' : wish.added_by_name}
					</span>
				{:else}
					<span class="muted" title="Priorität">{priorityStars(wish.priority)}</span>
					{#if isNewSinceDone(wish)}<span class="badge warn">neu seit „fertig“</span>{/if}
				{/if}
				<div class="muted">
					{formatEuro(wish.price)}
					{#if wish.paid_cents !== null && wish.paid_cents !== wish.price_cents}
						<s title="Preis laut Wunschliste">{formatEuro(wish.price_cents)}</s>
					{/if}
					{#if wish.url}· <a href={wish.url} target="_blank" rel="noopener noreferrer">Link</a>{/if}
					{#if wish.added_by === viewerId && editingIdea !== wish.id}
						·
						<button class="link muted" onclick={() => (editingIdea = wish.id)}>bearbeiten</button>
					{/if}
					{#if wish.added_by && !wish.selected}
						·
						<form method="post" action="?/deleteIdea" class="inline" use:enhance>
							<input type="hidden" name="wish" value={wish.id} />
							<button class="link muted">entfernen</button>
						</form>
					{/if}
				</div>
			</div>
			<form method="post" action="?/select" use:enhance>
				<input type="hidden" name="wish" value={wish.id} />
				<button class:secondary={!wish.selected} disabled={data.finalized}>
					{wish.selected ? '✓ Wird geschenkt' : '🎁 Schenken'}
				</button>
			</form>
		</div>

		{#if editingIdea === wish.id}
			<form
				method="post"
				action="?/updateIdea"
				enctype="multipart/form-data"
				class="edit-idea"
				use:enhance={() =>
					async ({ result, update }) => {
						await update({ reset: false });
						if (result.type === 'success') editingIdea = null;
					}}
			>
				{#if form && 'id' in form && 'message' in form && form.id === wish.id}<p class="error">{form.message}</p>{/if}
				<input type="hidden" name="wish" value={wish.id} />
				<WishFields idea {wish} />
				<div class="edit-actions">
					<button>Speichern</button>
					<button type="button" class="secondary" onclick={() => (editingIdea = null)}>Abbrechen</button>
				</div>
			</form>
		{:else}
			{#if wish.note}<p class="note"><Linkify text={wish.note} /></p>{/if}
			{#if wish.image}<WishImage image={wish.image} title={wish.title} />{/if}
		{/if}

		<div class="votes">
			<form method="post" action="?/vote" use:enhance>
				<input type="hidden" name="wish" value={wish.id} />
				<button name="value" value="1" class="vote" class:active={up} aria-pressed={up}>
					👍 {wish.up.length}
				</button>
				<button name="value" value="-1" class="vote down" class:active={down} aria-pressed={down}>
					👎 {wish.down.length}
				</button>
			</form>
			<span class="muted">
				{#if wish.up.length}👍 {wish.up.map((v) => v.name).join(', ')}{/if}
				{#if wish.up.length && wish.down.length}·{/if}
				{#if wish.down.length}👎 {wish.down.map((v) => v.name).join(', ')}{/if}
			</span>
		</div>

		{#if wish.selected}
			<div class="buyer">
				{#if !wish.buyer_id}
					<span class="muted">Noch niemand kauft das.</span>
					<form method="post" action="?/buy" use:enhance>
						<input type="hidden" name="wish" value={wish.id} />
						<button class="secondary">🛒 Ich kaufe es</button>
					</form>
				{:else if wish.buyer_id === viewerId}
					<span>🛒 <strong>Du</strong> kaufst das.</span>
					{#if wish.bought}
						<span class="badge green">
							✓ gekauft{wish.paid_cents !== null ? ` für ${formatEuro(wish.paid_cents)}` : ''}
						</span>
					{/if}
					<PaidDialog
						wishId={wish.id}
						title={wish.title}
						cents={wish.paid_cents ?? wish.price_cents}
						bought={!!wish.bought}
						required={!!data.event.settle_up}
					/>
					<form method="post" action={wish.bought ? '?/unbought' : '?/unbuy'} use:enhance>
						<input type="hidden" name="wish" value={wish.id} />
						<button class="link">{wish.bought ? 'doch nicht gekauft' : 'doch nicht'}</button>
					</form>
				{:else}
					<span>🛒 {wish.buyer} kauft das.</span>
					{#if wish.bought}<span class="badge green">✓ gekauft</span>{/if}
				{/if}
			</div>
		{/if}

		<details
			bind:open={() => commentsOpen(wish), (open) => (openComments[wish.id] = open)}
		>
			<summary class="muted">
				💬 {wish.comments.length} {wish.comments.length === 1 ? 'Kommentar' : 'Kommentare'}
				{#if newComments}<span class="badge new">{newComments} neu</span>{/if}
			</summary>
			<Comments comments={wish.comments} wishId={wish.id} {viewerId} {since} />
		</details>
	</article>
{:else}
	<p class="card muted">{data.recipient.name} hat noch keine Wünsche eingetragen.</p>
{/each}

<details class="card add-idea">
	<summary>
		<strong>➕ Eigene Idee hinzufügen</strong>
		<span class="muted">z. B. einen Gutschein, um das Budget aufzufüllen</span>
	</summary>
	<form method="post" action="?/idea" enctype="multipart/form-data" use:enhance>
		<WishFields idea />
		<button>Hinzufügen</button>
		<span class="muted">{data.recipient.name} sieht diese Idee nicht.</span>
	</form>
</details>

<h2>Allgemeine Absprachen</h2>
<div class="card">
	<Comments
		comments={data.generalComments}
		{viewerId}
		{since}
		placeholder="Ideen, Fragen, Absprachen zu {data.recipient.name} …"
	/>
</div>

<p class="muted">🤫 {data.recipient.name} sieht nichts von dieser Seite.</p>

<style>
	.new-hint {
		margin: -0.5rem 0 1rem;
	}
	.summary {
		position: sticky;
		top: 0.5rem;
		z-index: 1;
		padding: 0.75rem 1rem;
		margin-bottom: 0.5rem;
		box-shadow: 0 4px 12px rgb(0 0 0 / 0.06);
	}
	.finalize {
		margin: 0 0 1rem;
	}
	.summary.done {
		border-color: var(--green);
	}
	.totals {
		display: flex;
		justify-content: space-between;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	.bar {
		height: 8px;
		margin-top: 0.5rem;
		border-radius: 999px;
		background: var(--border);
		overflow: hidden;
	}
	.bar div {
		height: 100%;
		background: var(--green);
		transition: width 0.3s;
	}
	.bar.over div {
		background: var(--warn);
	}
	article.selected {
		border-color: var(--accent);
		border-width: 2px;
	}
	.head {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		align-items: flex-start;
	}
	.head button {
		white-space: nowrap;
	}
	.head form,
	.votes form,
	.buyer form {
		margin: 0;
	}
	.votes form {
		display: flex;
		gap: 0.4rem;
	}
	.note {
		margin: 0.5rem 0 0;
		white-space: pre-line;
		overflow-wrap: anywhere;
	}
	.votes,
	.buyer {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		flex-wrap: wrap;
		margin-top: 0.75rem;
	}
	.vote {
		background: transparent;
		color: var(--text);
		border-color: var(--border);
		padding: 0.3rem 0.8rem;
	}
	.vote.active {
		background: var(--green-bg);
		border-color: var(--green);
		color: var(--green);
	}
	.vote.down.active {
		background: var(--warn-bg);
		border-color: var(--warn);
		color: var(--warn);
	}
	.inline {
		display: inline;
		margin: 0;
	}
	details {
		margin-top: 0.75rem;
	}
	summary {
		cursor: pointer;
		margin-bottom: 0.4rem;
	}
	.add-idea summary {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.5rem;
		margin: 0;
	}
	.add-idea[open] summary {
		margin-bottom: 0.75rem;
	}
	.add-idea form {
		margin: 0;
	}
	.edit-idea {
		margin: 0.75rem 0 0;
	}
	.edit-actions {
		display: flex;
		gap: 0.75rem;
	}
</style>
