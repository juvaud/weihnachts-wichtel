<script lang="ts">
	import { enhance } from '$app/forms';
	import { euroInput } from '#lib/money.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let copied = $state(false);

	async function copy(text: string) {
		await navigator.clipboard.writeText(text);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
</script>

<h1>Admin</h1>

<h2>Wichteln {data.event.year}</h2>
<form method="post" action="?/event" class="card" use:enhance={() => ({ update }) => update({ reset: false })}>
	{#if form?.eventMessage}<p class="muted">{form.eventMessage}</p>{/if}
	<div class="row">
		<label>Wunschlisten bis <input name="wishlist_deadline" type="date" value={data.event.wishlist_deadline} required /></label>
		<label>Abstimmen bis <input name="vote_deadline" type="date" value={data.event.vote_deadline} required /></label>
		<label>Budget pro Person (€) <input name="budget" inputmode="decimal" value={euroInput(data.event.budget_cents)} required /></label>
	</div>
	<label class="check">
		<input type="checkbox" name="settle_up" checked={!!data.event.settle_up} />
		Abrechnung „Wer schuldet wem?“ – beim Kauf wird der bezahlte Betrag abgefragt
	</label>
	<button>Speichern</button>
</form>

<h2>Familie</h2>

{#if form?.invite}
	<div class="card invite">
		<p>Einladungslink für <strong>{form.invite.name}</strong> (14 Tage gültig). Schick ihn per WhatsApp oder Mail:</p>
		<div class="copy">
			<input readonly value={form.invite.link} onfocus={(e) => e.currentTarget.select()} />
			<button type="button" onclick={() => copy(form.invite.link)}>{copied ? '✓ Kopiert' : 'Kopieren'}</button>
		</div>
	</div>
{/if}
{#if form?.userMessage}<p class="error">{form.userMessage}</p>{/if}

<div class="card">
	<ul class="users">
		{#each data.users as user (user.id)}
			<li>
				<div>
					<strong>{user.name}</strong>
					{#if user.is_admin}<span class="badge">Admin</span>{/if}
					<div class="muted">{user.email}</div>
				</div>
				<div class="status">
					{#if user.active}
						<span class="badge green">aktiv</span>
					{:else if user.invited}
						<span class="badge warn">eingeladen</span>
					{:else}
						<span class="badge">Link abgelaufen</span>
					{/if}
					<form method="post" action="?/invite" use:enhance>
						<input type="hidden" name="id" value={user.id} />
						<button class="link">{user.active ? 'Passwort-Reset-Link' : 'Neuer Link'}</button>
					</form>
				</div>
			</li>
		{/each}
	</ul>
</div>

<form method="post" action="?/addUser" class="card" use:enhance>
	<div class="row">
		<label>Name <input name="name" required /></label>
		<label>E-Mail <input name="email" type="email" required /></label>
	</div>
	<button>Person einladen</button>
</form>

<h2>Neu starten</h2>
<form method="post" action="?/reset" class="card danger" use:enhance>
	{#if form?.resetMessage}<p class="muted">{form.resetMessage}</p>{/if}
	<p class="muted">
		Löscht für {data.event.year} alle Wünsche, Ideen, Stimmen, Kommentare, Käufe und Beschlüsse,
		z. B. nach einer Testrunde. Personen, Logins, Stichtage und Budget bleiben. Vorher wird
		automatisch ein Backup angelegt.
	</p>
	<label class="check">
		<input type="checkbox" name="confirm" required />
		Ja, alles löschen und neu starten
	</label>
	<button class="secondary">Runde neu starten</button>
</form>

<h2>Nächstes Jahr</h2>
<form method="post" action="?/newYear" class="card" use:enhance>
	<p class="muted">
		Legt ein neues Wichteln für {data.event.year + 1} an. Alle starten mit einer leeren Wunschliste,
		das alte Jahr bleibt in der Datenbank erhalten.
	</p>
	<button class="secondary">Wichteln {data.event.year + 1} starten</button>
</form>

<style>
	.row {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
		gap: 0.75rem;
	}
	.users {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.users li {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
		padding: 0.5rem 0;
		border-bottom: 1px solid var(--border);
	}
	.users li:last-child {
		border-bottom: none;
	}
	.status {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 0.25rem;
	}
	.status form {
		margin: 0;
	}
	.invite {
		border-color: var(--green);
	}
	.copy {
		display: flex;
		gap: 0.5rem;
	}
	.copy input {
		margin-top: 0;
	}
	.check {
		display: flex;
		gap: 0.5rem;
		align-items: flex-start;
		margin-bottom: 0.75rem;
	}
	.check input {
		width: auto;
		margin: 0.2rem 0 0;
	}
	.danger {
		border-color: var(--warn);
	}
</style>
