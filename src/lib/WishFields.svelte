<script lang="ts">
	import { euroInput } from '#lib/money.js';

	type Props = {
		wish?: {
			title: string;
			url: string | null;
			price_cents: number | null;
			priority: number;
			note: string | null;
			image?: string | null;
		};
		/** Gift idea from the givers: no priority, wording for someone else's gift */
		idea?: boolean;
	};

	let { wish, idea = false }: Props = $props();

	let titleInput = $state<HTMLInputElement>();
	let priceInput = $state<HTMLInputElement>();
	let loading = $state(false);
	let imageInput = $state<HTMLInputElement>();
	let chosen = $state<string | null>(null);
	let removeImage = $state(false);
	const MAX_SIDE = 1600;

	// After "Hinzufügen" the form is reset; the preview of the chosen image has to go too
	$effect(() => {
		const form = imageInput?.form;
		if (!form) return;
		const clear = () => {
			if (chosen) URL.revokeObjectURL(chosen);
			chosen = null;
			removeImage = false;
		};
		form.addEventListener('reset', clear);
		return () => form.removeEventListener('reset', clear);
	});

	// Phone photos are several MB. Shrinking them here keeps uploads fast and drops the location in the photo.
	async function shrink(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (chosen) URL.revokeObjectURL(chosen);
		chosen = file ? URL.createObjectURL(file) : null;
		if (!file) return;
		try {
			const bitmap = await createImageBitmap(file);
			const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
			const canvas = document.createElement('canvas');
			canvas.width = Math.round(bitmap.width * scale);
			canvas.height = Math.round(bitmap.height * scale);
			const context = canvas.getContext('2d')!;
			context.fillStyle = '#fff'; // transparent PNGs would turn black as JPEG
			context.fillRect(0, 0, canvas.width, canvas.height);
			context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
			const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
			if (!blob || input.files?.[0] !== file) return;
			const files = new DataTransfer();
			files.items.add(new File([blob], 'bild.jpg', { type: 'image/jpeg' }));
			input.files = files.files;
		} catch {
			// Upload it as it is; the server checks it
		}
	}

	// defaultValue below: the planning page refreshes every few seconds and must not overwrite typing.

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
	<input name="url" type="url" defaultValue={wish?.url ?? ''} placeholder="https://…" onchange={preview} />
	{#if loading}<span class="muted">Hole Name und Preis aus dem Link …</span>{/if}
</label>
<label>
	{idea ? 'Was?' : 'Was wünschst du dir?'}
	<input
		name="title"
		bind:this={titleInput}
		defaultValue={wish?.title ?? ''}
		required
		maxlength="200"
		placeholder={idea ? 'z. B. Gutschein Buchhandlung' : undefined}
	/>
</label>
<div class="row">
	<label>
		{idea ? 'Preis (€)' : 'Preis (ca., €)'}
		<input name="price" bind:this={priceInput} inputmode="decimal" defaultValue={euroInput(wish?.price_cents)} placeholder={idea ? 'z. B. 25' : 'z. B. 24,99'} />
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
<label>{idea ? 'Notiz (optional)' : 'Notiz (Größe, Farbe, Alternativen …)'} <textarea name="note" rows="2" maxlength="1000" defaultValue={wish?.note ?? ''}></textarea></label>
<div class="image">
	{#if chosen}
		<img src={chosen} alt="Ausgewähltes Bild" />
	{:else if wish?.image && !removeImage}
		<img src="/bild/{wish.image}" alt="Aktuelles Bild" />
	{/if}
	<div>
		<label>
			{wish?.image ? 'Bild ersetzen (optional)' : 'Bild (optional)'}
			<input name="image" type="file" accept="image/*" bind:this={imageInput} onchange={shrink} />
		</label>
		{#if wish?.image && !chosen}
			<label class="remove"><input type="checkbox" name="remove_image" bind:checked={removeImage} /> Bild entfernen</label>
		{/if}
	</div>
</div>

<style>
	.row {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.75rem;
	}
	.image {
		display: flex;
		gap: 0.75rem;
		align-items: flex-start;
	}
	.image img {
		width: 5rem;
		height: 5rem;
		object-fit: cover;
		border-radius: 8px;
		flex-shrink: 0;
	}
	.image > div {
		flex: 1;
		min-width: 0;
	}
	.remove {
		display: flex;
		gap: 0.4rem;
		align-items: center;
	}
	@media (max-width: 480px) {
		.row {
			grid-template-columns: 1fr;
		}
	}
</style>
