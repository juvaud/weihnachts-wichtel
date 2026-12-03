<script lang="ts">
	import favicon from '#lib/assets/favicon.svg';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	const links = $derived([
		{ href: '/', label: 'Übersicht' },
		{ href: '/meine-liste', label: 'Meine Liste' },
		...(data.event.settle_up ? [{ href: '/abrechnung', label: 'Abrechnung' }] : []),
		...(data.user?.is_admin ? [{ href: '/admin', label: 'Admin' }] : [])
	]);
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>Wichtel {data.event.year}</title>
</svelte:head>

{#if data.user}
	<header>
		<a class="brand" href="/">🎄 Wichtel {data.event.year}</a>
		<nav>
			{#each links as link (link.href)}
				<a href={link.href} aria-current={page.url.pathname === link.href ? 'page' : undefined}>
					{link.label}
				</a>
			{/each}
			<form method="post" action="/logout">
				<button class="link">Abmelden</button>
			</form>
		</nav>
	</header>
{/if}

<main>
	{@render children()}
</main>

<style>
	:global(:root) {
		--bg: #faf6ef;
		--surface: #ffffff;
		--text: #2b2320;
		--muted: #7a6d66;
		--border: #e7ddd0;
		--accent: #b3261e;
		--accent-text: #ffffff;
		--green: #2e7d4f;
		--green-bg: #e5f3ea;
		--warn: #a15c00;
		--warn-bg: #fdf0dc;
		--radius: 12px;
		color-scheme: light;
	}
	@media (prefers-color-scheme: dark) {
		:global(:root) {
			--bg: #1c1816;
			--surface: #27211e;
			--text: #f1e9e1;
			--muted: #ad9f96;
			--border: #3d3430;
			--accent: #e0574d;
			--accent-text: #1c1816;
			--green: #6cc493;
			--green-bg: #1f3428;
			--warn: #f0b35b;
			--warn-bg: #3a2c17;
			color-scheme: dark;
		}
	}
	:global(*) {
		box-sizing: border-box;
	}
	:global(body) {
		margin: 0;
		background: var(--bg);
		color: var(--text);
		font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
		line-height: 1.5;
	}
	:global(a) {
		color: var(--accent);
	}
	:global(h1) {
		font-size: 1.6rem;
		margin: 0.5rem 0 1rem;
	}
	:global(h2) {
		font-size: 1.2rem;
		margin: 1.5rem 0 0.75rem;
	}
	:global(.card) {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		padding: 1rem;
		margin-bottom: 0.75rem;
	}
	:global(.muted) {
		color: var(--muted);
		font-size: 0.9rem;
	}
	:global(.badge) {
		display: inline-block;
		padding: 0.1rem 0.55rem;
		border-radius: 999px;
		font-size: 0.8rem;
		background: var(--border);
		color: var(--text);
		white-space: nowrap;
	}
	:global(.badge.green) {
		background: var(--green-bg);
		color: var(--green);
	}
	:global(.badge.warn) {
		background: var(--warn-bg);
		color: var(--warn);
	}
	:global(.badge.new) {
		background: var(--accent);
		color: var(--accent-text);
		font-weight: 600;
	}
	:global(.error) {
		background: var(--warn-bg);
		color: var(--warn);
		padding: 0.6rem 0.8rem;
		border-radius: 8px;
	}
	:global(label) {
		display: block;
		font-size: 0.9rem;
		font-weight: 600;
		margin-bottom: 0.75rem;
	}
	:global(input:not([type='checkbox']), textarea, select) {
		display: block;
		width: 100%;
		margin-top: 0.25rem;
		padding: 0.55rem 0.7rem;
		font: inherit;
		color: inherit;
		background: var(--bg);
		border: 1px solid var(--border);
		border-radius: 8px;
	}
	:global(button) {
		font: inherit;
		min-height: 2.5rem;
		cursor: pointer;
		padding: 0.5rem 1rem;
		border-radius: 8px;
		border: 1px solid var(--accent);
		background: var(--accent);
		color: var(--accent-text);
		font-weight: 600;
	}
	:global(button.secondary) {
		background: transparent;
		color: var(--accent);
	}
	:global(button.link) {
		min-height: auto;
		background: none;
		border: none;
		padding: 0;
		color: var(--accent);
		font-weight: normal;
		text-decoration: underline;
	}
	:global(button:disabled) {
		opacity: 0.5;
		cursor: not-allowed;
	}

	header {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1.5rem;
		align-items: center;
		justify-content: space-between;
		padding: 0.75rem 1rem;
		background: var(--surface);
		border-bottom: 1px solid var(--border);
	}
	.brand {
		font-weight: 700;
		text-decoration: none;
		color: var(--text);
	}
	nav {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
		align-items: center;
	}
	nav a {
		text-decoration: none;
		color: var(--muted);
	}
	nav a[aria-current='page'] {
		color: var(--accent);
		font-weight: 600;
	}
	nav form {
		margin: 0;
	}
	main {
		max-width: 760px;
		margin: 0 auto;
		padding: 1rem;
	}
</style>
