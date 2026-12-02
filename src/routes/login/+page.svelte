<script lang="ts">
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<h1>🎄 Anmelden</h1>

<form method="post" class="card">
	{#if form?.message}<p class="error">{form.message}</p>{/if}
	<label>E-Mail <input name="email" type="email" value={form?.email ?? ''} autocomplete="email" required /></label>
	<label>Passwort <input name="password" type="password" autocomplete="current-password" required /></label>
	<button>Anmelden</button>
</form>
<p class="muted">Passwort vergessen? Frag nach einem neuen Einladungslink.</p>
