<script lang="ts">
	import { enhance } from '$app/forms';
	import Linkify from '#lib/Linkify.svelte';
	import { formatTimestamp } from '#lib/date.js';

	type Props = {
		comments: { id: number; author_id: number; author: string; body: string; created_at: number }[];
		wishId?: number;
		viewerId: number;
		/** Comments by others newer than this (unix seconds) are marked as new. */
		since: number;
		placeholder?: string;
	};

	let { comments, wishId, viewerId, since, placeholder = 'Kommentar schreiben …' }: Props = $props();
</script>

<form method="post" action="?/comment" class="compose" use:enhance>
	{#if wishId}<input type="hidden" name="wish" value={wishId} />{/if}
	<textarea name="body" rows="1" {placeholder} required maxlength="2000"></textarea>
	<button>Senden</button>
</form>

<ul>
	{#each comments as comment (comment.id)}
		{@const isNew = comment.author_id !== viewerId && comment.created_at > since}
		<li class:new={isNew}>
			<div class="meta">
				<strong>{comment.author}</strong>
				{#if isNew}<span class="badge new">neu</span>{/if}
				<span class="muted">{formatTimestamp(comment.created_at)}</span>
				{#if comment.author_id === viewerId}
					<form method="post" action="?/deleteComment" use:enhance>
						<input type="hidden" name="comment" value={comment.id} />
						<button class="link muted">löschen</button>
					</form>
				{/if}
			</div>
			<p><Linkify text={comment.body} /></p>
		</li>
	{/each}
</ul>


<style>
	ul {
		list-style: none;
		padding: 0;
		margin: 0.5rem 0 0;
	}
	li {
		padding: 0.4rem 0;
		border-bottom: 1px solid var(--border);
	}
	li.new {
		border-left: 3px solid var(--accent);
		padding-left: 0.6rem;
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.5rem;
		align-items: baseline;
		font-size: 0.9rem;
	}
	.meta form {
		margin: 0 0 0 auto;
	}
	p {
		margin: 0.15rem 0 0;
		white-space: pre-line;
		overflow-wrap: anywhere;
	}
	.compose {
		display: flex;
		gap: 0.5rem;
		align-items: flex-start;
	}
	.compose textarea {
		margin-top: 0;
		field-sizing: content;
		min-height: 2.4rem;
	}
</style>
