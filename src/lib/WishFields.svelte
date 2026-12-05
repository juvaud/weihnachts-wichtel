<script lang="ts">
	import { euroInput } from '#lib/money.js';

	type Props = {
		wish?: {
			title: string;
			url: string | null;
			price_cents: number | null;
			priority: number;
			note: string | null;
		};
		/** Gift idea from the givers: no priority, wording for someone else's gift */
		idea?: boolean;
	};

	let { wish, idea = false }: Props = $props();

	let titleInput = $state<HTMLInputElement>();
	let priceInput = $state<HTMLInputElement>();
	let loading = $state(false);

	// Fills in name and price from the shop page, but never overwrites what was typed in.
	async function preview(event: Event) {
		const url = (event.currentTarget as HTMLInputElement).value.trim();
		if (!/^https?:\/\//i.test(url) || !titleInput || !priceInput) return;
		if (titleInput.value.trim() && priceInput.value.trim()) return;
		loading = true;
		try {
			const res = await fetch(`/link-vorschau?url=${encodeURIComponent(url)}`);
			if (!res.ok || !res.headers.get('content-type')?.includes('json')) return;
			const found: { title: string | null; price_cents: number | null } = await res.json();
			if (found.title && !titleInput.value.trim()) titleInput.value = found.title;
			if (found.price_cents && !priceInput.value.trim()) priceInput.value = euroInput(found.price_cents);
		} catch {
			// No preview, no problem: the fields stay as they are
		} finally {
			loading = false;
		}
	}
</script>

<label>
	Link (optional)
	<input name="url" type="url" value={wish?.url ?? ''} placeholder="https://…" onchange={preview} />
	{#if loading}<span class="muted">Hole Name und Preis aus dem Link …</span>{/if}
</label>
<label>
	{idea ? 'Was?' : 'Was wünschst du dir?'}
	<input
		name="title"
		bind:this={titleInput}
		value={wish?.title ?? ''}
		required
		maxlength="200"
		placeholder={idea ? 'z. B. Gutschein Buchhandlung' : undefined}
	/>
</label>
<div class="row">
	<label>
		{idea ? 'Preis (€)' : 'Preis (ca., €)'}
		<input name="price" bind:this={priceInput} inputmode="decimal" value={euroInput(wish?.price_cents)} placeholder={idea ? 'z. B. 25' : 'z. B. 24,99'} />
	</label>
	{#if idea}
		<input type="hidden" name="priority" value="2" />
	{:else}
		<label>
			Priorität
			<select name="priority" value={String(wish?.priority ?? 2)}>
				<option value="1">⭐⭐⭐ Großer Wunsch</option>
				<option value="2">⭐⭐ Würde mich freuen</option>
				<option value="3">⭐ Nur eine Idee</option>
			</select>
		</label>
	{/if}
</div>
<label>{idea ? 'Notiz (optional)' : 'Notiz (Größe, Farbe, Alternativen …)'} <textarea name="note" rows="2" maxlength="1000">{wish?.note ?? ''}</textarea></label>

<style>
	.row {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.75rem;
	}
	@media (max-width: 480px) {
		.row {
			grid-template-columns: 1fr;
		}
	}
</style>
