<script lang="ts">
	// Thumbnail of a wish's image; a tap opens it in full size.
	let { image, title }: { image: string; title: string } = $props();
</script>

<a href="/bild/{image}" target="_blank" rel="noopener"><img src="/bild/{image}" alt={title} loading="lazy" /></a>

<style>
	img {
		display: block;
		max-width: 100%;
		max-height: 12rem;
		margin-top: 0.5rem;
		border-radius: 8px;
	}
</style>
