<script lang="ts">
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<h1>🎄 Einrichtung</h1>
<p class="muted">Lege dein Admin-Konto an. Die anderen lädst du danach über die Admin-Seite ein.</p>

<form method="post" class="card">
	{#if form?.message}<p class="error">{form.message}</p>{/if}
	<label>Name <input name="name" value={form?.name ?? ''} required /></label>
	<label>E-Mail <input name="email" type="email" value={form?.email ?? ''} required /></label>
	<label>Passwort <input name="password" type="password" minlength="8" required /></label>
	<button>Konto anlegen</button>
</form>
