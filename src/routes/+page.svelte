<script lang="ts">
	import { formatDate } from '#lib/date.js';
	import { formatEuro } from '#lib/money.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const steps = $derived([
		{ key: 'wishes', label: 'Wünsche eintragen', until: data.event.wishlist_deadline },
		{ key: 'vote', label: 'Abstimmen & auswählen', until: data.event.vote_deadline },
		{ key: 'buy', label: 'Einkaufen', until: null }
	]);
	const current = $derived(steps.findIndex((s) => s.key === data.phase));
</script>

<h1>Hallo {data.user!.name} 👋</h1>

<ol class="phases">
	{#each steps as step, i (step.key)}
		<li class:active={i === current} class:past={i < current}>
			<strong>{step.label}</strong>
			<span class="muted">{step.until ? `bis ${formatDate(step.until)}` : 'bis Weihnachten'}</span>
		</li>
	{/each}
</ol>

{#if data.phase === 'wishes'}
	<a class="card cta" href="/meine-liste">
		<strong>Deine Wunschliste: {data.ownWishCount} {data.ownWishCount === 1 ? 'Wunsch' : 'Wünsche'}</strong>
		<span class="muted">Bis {formatDate(data.event.wishlist_deadline)} bearbeiten →</span>
	</a>
{/if}

<h2>Wem schenken wir was?</h2>
<p class="muted">Pro Person sucht ihr gemeinsam Geschenke für {formatEuro(data.event.budget_cents)} aus.</p>

{#each data.people as person (person.id)}
	<a class="card person" href="/fuer/{person.id}">
		<div>
			<strong>{person.name}</strong>
			{#if person.new_comments}<span class="badge new">💬 {person.new_comments} neu</span>{/if}
			<div class="muted">
				{person.wish_count} Wünsche{#if person.list_done}
					<span class="badge green">✓ Liste fertig</span>
					{#if person.new_since_done}<span class="badge warn">+{person.new_since_done} seit fertig</span>{/if}
				{/if} · 💬 {person.comment_count}
				{#if person.my_votes === 0 && person.wish_count > 0}· <span class="badge warn">du hast noch nicht abgestimmt</span>{/if}
			</div>
		</div>
		<div class="status">
			{#if person.finalized}
				<span class="badge green">✓ beschlossen</span>
			{:else if person.wish_count === 0}
				<span class="badge">noch keine Wünsche</span>
			{:else}
				<span class="badge">{formatEuro(person.selected_cents)} / {formatEuro(data.event.budget_cents)}</span>
			{/if}
		</div>
	</a>
{/each}

{#if data.purchases.length}
	<h2>🛒 Deine Einkaufsliste</h2>
	<div class="card">
		<ul class="purchases">
			{#each data.purchases as item (item.id)}
				<li class:bought={item.bought}>
					<span>{item.bought ? '✓' : '○'}</span>
					<span>
						<a href="/fuer/{item.recipient_id}">{item.title}</a>
						<span class="muted">für {item.recipient} · {formatEuro(item.price_cents)}</span>
					</span>
				</li>
			{/each}
		</ul>
	</div>
{/if}

<style>
	.phases {
		list-style: none;
		padding: 0;
		margin: 0 0 1rem;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.5rem;
	}
	.phases li {
		padding: 0.6rem 0.75rem;
		border-radius: var(--radius);
		border: 1px solid var(--border);
		background: var(--surface);
		display: flex;
		flex-direction: column;
		font-size: 0.9rem;
	}
	.phases li.active {
		border: 2px solid var(--accent);
	}
	.phases li.past {
		opacity: 0.55;
	}
	@media (max-width: 520px) {
		.phases li {
			padding: 0.4rem 0.5rem;
			font-size: 0.75rem;
			line-height: 1.3;
		}
		a.person {
			flex-direction: column;
			align-items: flex-start;
			gap: 0.4rem;
		}
	}
	a.card {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
		text-decoration: none;
		color: inherit;
	}
	a.card:hover {
		border-color: var(--accent);
	}
	.cta {
		flex-wrap: wrap;
	}
	.status {
		flex-shrink: 0;
	}
	.purchases {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.purchases li {
		display: flex;
		gap: 0.6rem;
		padding: 0.3rem 0;
	}
	.purchases li.bought a {
		text-decoration: line-through;
	}
</style>
