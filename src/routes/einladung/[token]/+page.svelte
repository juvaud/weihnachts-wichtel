<script lang="ts">
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<h1>🎄 Hallo {data.name}!</h1>
<p>Wähle ein Passwort, dann kannst du deine Wunschliste anlegen. Anmelden kannst du dich später mit <strong>{data.email}</strong>.</p>

<form method="post" class="card">
	{#if form?.message}<p class="error">{form.message}</p>{/if}
	<label>Passwort <input name="password" type="password" minlength="8" autocomplete="new-password" required /></label>
	<label>Passwort wiederholen <input name="confirm" type="password" minlength="8" autocomplete="new-password" required /></label>
	<button>Los geht's</button>
</form>
