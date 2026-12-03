<script lang="ts">
	import { formatEuro } from '#lib/money.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const shareTotal = $derived(data.shares.reduce((sum, s) => sum + s.cents, 0));
	const viewerId = $derived(data.user!.id);
</script>

<h1>Abrechnung</h1>
<p class="muted">
	Jeder Einkauf wird gleichmäßig auf alle aufgeteilt, die der Person etwas schenken. Gezählt wird,
	was als gekauft markiert ist.
</p>

{#if data.openPurchases}
	<p class="card warn-note">
		⏳ Noch {data.openPurchases}
		{data.openPurchases === 1 ? 'ausgewähltes Geschenk ist' : 'ausgewählte Geschenke sind'} nicht gekauft
		– die Beträge können sich also noch ändern.
	</p>
{/if}

<h2>Wer überweist wem?</h2>
<div class="card">
	{#if data.transfers.length}
		<ul class="transfers">
			{#each data.transfers as t (t.fromId + '-' + t.toId)}
				<li>
					{#if t.fromId === viewerId}
						<span>Du überweist <strong>{t.to}</strong></span>
					{:else}
						<span><strong>{t.from}</strong> überweist dir</span>
					{/if}
					<strong class:owe={t.fromId === viewerId}>{formatEuro(t.cents)}</strong>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="muted">Für dich ist alles ausgeglichen. 🎉</p>
	{/if}
</div>

<h2>Deine Rechnung</h2>
<div class="card">
	<ul class="lines">
		<li><span>Du hast eingekauft für</span><span>{formatEuro(data.paid)}</span></li>
		{#each data.shares as share (share.recipient)}
			<li class="muted"><span>Dein Anteil an den Geschenken für {share.recipient}</span><span>− {formatEuro(share.cents)}</span></li>
		{/each}
		<li class="total">
			<span>{data.balance >= 0 ? 'Du bekommst' : 'Du zahlst'}</span>
			<span>{formatEuro(Math.abs(data.balance))}</span>
		</li>
	</ul>
	{#if !data.shares.length && !data.paid}
		<p class="muted">Es ist noch nichts als gekauft markiert.</p>
	{/if}
	<p class="muted small">Dein Anteil insgesamt: {formatEuro(shareTotal)}</p>
</div>

<p class="muted">🤫 Was für dich gekauft wurde, ist hier nicht zu sehen.</p>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.35rem 0;
	}
	.transfers li + li {
		border-top: 1px solid var(--border);
	}
	.owe {
		color: var(--warn);
	}
	.total {
		border-top: 1px solid var(--border);
		margin-top: 0.25rem;
		padding-top: 0.5rem;
		font-weight: 600;
	}
	.small {
		margin: 0.5rem 0 0;
		font-size: 0.85rem;
	}
	.warn-note {
		background: var(--warn-bg);
		border-color: var(--warn);
	}
</style>
