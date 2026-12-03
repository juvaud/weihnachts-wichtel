<script lang="ts">
	import { enhance } from '$app/forms';
	import { euroInput } from '#lib/money.js';

	type Props = {
		wishId: number;
		title: string;
		/** Prefilled amount: what was paid, or else the wishlist price */
		cents: number | null;
		bought: boolean;
		/** With the settlement switched on, the amount is required */
		required: boolean;
	};

	let { wishId, title, cents, bought, required }: Props = $props();

	let dialog: HTMLDialogElement;
	let message = $state('');

	function open() {
		message = '';
		dialog.showModal();
	}
</script>

{#if bought}
	<button type="button" class="link" onclick={open}>Betrag ändern</button>
{:else}
	<button type="button" onclick={open}>✓ Gekauft</button>
{/if}

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={dialog} onclick={(e) => e.target === dialog && dialog.close()}>
	<form
		method="post"
		action="?/bought"
		use:enhance={() =>
			async ({ result, update }) => {
				if (result.type === 'failure') {
					message = String(result.data?.message ?? 'Das hat nicht geklappt.');
					return;
				}
				dialog.close();
				await update();
			}}
	>
		<h3>{bought ? 'Betrag ändern' : 'Gekauft!'}</h3>
		<p class="muted">{title}</p>
		<input type="hidden" name="wish" value={wishId} />
		<label>
			Was hast du insgesamt bezahlt? (€)
			<input
				name="paid"
				inputmode="decimal"
				defaultValue={euroInput(cents)}
				placeholder="z. B. 24,99"
				{required}
			/>
		</label>
		{#if required}
			<p class="muted hint">Inkl. Versand – der Betrag wird auf alle Schenkenden aufgeteilt.</p>
		{/if}
		{#if message}<p class="error">{message}</p>{/if}
		<div class="actions">
			<button type="button" class="secondary" onclick={() => dialog.close()}>Abbrechen</button>
			<button>Speichern</button>
		</div>
	</form>
</dialog>

<style>
	dialog {
		width: min(26rem, calc(100vw - 2rem));
		padding: 1.25rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text);
		box-shadow: 0 12px 40px rgb(0 0 0 / 0.25);
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 0.4);
	}
	h3 {
		margin: 0;
	}
	form > p.muted:first-of-type {
		margin: 0.25rem 0 1rem;
	}
	.hint {
		margin: -0.25rem 0 0.75rem;
		font-size: 0.85rem;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
		margin-top: 1rem;
	}
</style>
