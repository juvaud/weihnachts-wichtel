<script lang="ts">
	import { enhance } from '$app/forms';
	import Linkify from '#lib/Linkify.svelte';
	import WishFields from '#lib/WishFields.svelte';
	import WishImage from '#lib/WishImage.svelte';
	import { formatDate, priorityStars } from '#lib/date.js';
	import { formatEuro } from '#lib/money.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let editing = $state<number | null>(null);
	const total = $derived(data.wishes.reduce((sum, w) => sum + (w.price_cents ?? 0), 0));
</script>

<h1>Meine Wunschliste</h1>

<p class="muted">
	Trag deine Wünsche bis zum <strong>{formatDate(data.event.wishlist_deadline)}</strong> ein. Die
	anderen suchen sich daraus gemeinsam Geschenke für ca. {formatEuro(data.event.budget_cents)} aus.
	Mehr Auswahl hilft ihnen dabei.
	{#if !data.deletable}
		Der Stichtag ist vorbei: Du kannst noch Wünsche ergänzen und ändern, aber nichts mehr löschen.
	{/if}
</p>

<p class="muted">
	{data.wishes.length} Wünsche · zusammen {formatEuro(total)}
	{#if total < data.event.budget_cents}
		<span class="badge warn">noch unter {formatEuro(data.event.budget_cents)}</span>
	{/if}
</p>

{#each data.wishes as wish (wish.id)}
	<div class="card">
		{#if editing === wish.id}
			<form
				method="post"
				action="?/update"
				enctype="multipart/form-data"
				use:enhance={() =>
					async ({ result, update }) => {
						await update({ reset: false });
						if (result.type === 'success') editing = null;
					}}
			>
				{#if form?.message && form.id === wish.id}<p class="error">{form.message}</p>{/if}
				<input type="hidden" name="id" value={wish.id} />
				<WishFields {wish} />
				<div class="actions">
					<button>Speichern</button>
					<button type="button" class="secondary" onclick={() => (editing = null)}>Abbrechen</button>
				</div>
			</form>
		{:else}
			<div class="wish">
				<div>
					<strong>{wish.title}</strong>
					<span class="muted">{priorityStars(wish.priority)}</span>
					<div class="muted">
						{formatEuro(wish.price_cents)}
						{#if wish.url}· <a href={wish.url} target="_blank" rel="noopener noreferrer">Link</a>{/if}
					</div>
					{#if wish.note}<p class="note"><Linkify text={wish.note} /></p>{/if}
					{#if wish.image}<WishImage image={wish.image} title={wish.title} />{/if}
				</div>
				<div class="actions">
					<button class="secondary" onclick={() => (editing = wish.id)}>Bearbeiten</button>
					{#if data.deletable}
						<form method="post" action="?/delete" use:enhance>
							<input type="hidden" name="id" value={wish.id} />
							<button class="link">Löschen</button>
						</form>
					{/if}
				</div>
			</div>
		{/if}
	</div>
{:else}
	<p class="card muted">Noch keine Wünsche eingetragen.</p>
{/each}

<form method="post" action="?/done" class="card done" class:is-done={data.listDone} use:enhance>
	<input type="hidden" name="value" value={data.listDone ? '0' : '1'} />
	{#if data.listDone}
		<span><span class="badge green">✓ fertig</span> Die anderen sehen, dass deine Liste vollständig ist. Was du jetzt noch ergänzt, wird ihnen als neu angezeigt.</span>
		<button class="link">Doch noch nicht fertig</button>
	{:else}
		<span class="muted">Alles eingetragen? Dann gib den anderen Bescheid, dass sie loslegen können.</span>
		<button disabled={data.wishes.length === 0}>Liste ist fertig</button>
	{/if}
</form>

<h2>Neuer Wunsch</h2>
<form method="post" action="?/add" enctype="multipart/form-data" class="card" use:enhance>
	{#if form?.message && !form.id}<p class="error">{form.message}</p>{/if}
	<WishFields />
	<button>Hinzufügen</button>
</form>

<p class="muted">🤫 Du siehst hier nie, was die anderen auswählen oder kommentieren.</p>

<style>
	.wish {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	.actions {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		flex-shrink: 0;
	}
	.actions form {
		margin: 0;
	}
	.done {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
		flex-wrap: wrap;
	}
	.done.is-done {
		border-color: var(--green);
	}
	.note {
		margin: 0.4rem 0 0;
		white-space: pre-line;
		overflow-wrap: anywhere;
	}
	@media (max-width: 480px) {
		.wish {
			flex-direction: column;
		}
	}
</style>
