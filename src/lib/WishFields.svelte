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
	};

	let { wish }: Props = $props();
</script>

<label>Was wünschst du dir? <input name="title" value={wish?.title ?? ''} required maxlength="200" /></label>
<div class="row">
	<label>Preis (ca., €) <input name="price" inputmode="decimal" value={euroInput(wish?.price_cents)} placeholder="z. B. 24,99" /></label>
	<label>
		Priorität
		<select name="priority" value={String(wish?.priority ?? 2)}>
			<option value="1">⭐⭐⭐ Großer Wunsch</option>
			<option value="2">⭐⭐ Würde mich freuen</option>
			<option value="3">⭐ Nur eine Idee</option>
		</select>
	</label>
</div>
<label>Link (optional) <input name="url" type="url" value={wish?.url ?? ''} placeholder="https://…" /></label>
<label>Notiz (Größe, Farbe, Alternativen …) <textarea name="note" rows="2" maxlength="1000">{wish?.note ?? ''}</textarea></label>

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
