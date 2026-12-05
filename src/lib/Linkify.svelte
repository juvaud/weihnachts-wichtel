<script lang="ts">
	// Turns http(s) URLs in plain text into links that open in a new tab. Text stays text (no {@html}).
	let { text }: { text: string } = $props();

	const parts = $derived(
		text.split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]'])/g).map((part, i) => ({
			part,
			// split() with a capture group puts the matches at the odd positions
			isLink: i % 2 === 1
		}))
	);
</script>

{#each parts as { part, isLink }, i (i)}{#if isLink}<a href={part} target="_blank" rel="noopener noreferrer">{part}</a>{:else}{part}{/if}{/each}
