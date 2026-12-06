<script lang="ts">
  import { onMount } from 'svelte'

  // Renders an Observable Plot figure at the container's width and redraws on resize or theme change.
  let { render, label }: { render: (width: number) => Element; label: string } = $props()

  let container: HTMLDivElement
  let width = $state(0)
  let themeVersion = $state(0)

  onMount(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => themeVersion++
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  })

  $effect(() => {
    void themeVersion
    if (!width) return
    const figure = render(width)
    container.replaceChildren(figure)
    return () => figure.remove()
  })
</script>

<div class="plot" role="img" aria-label={label} bind:this={container} bind:clientWidth={width}></div>

<style>
  .plot {
    width: 100%;
  }
  .plot :global(svg) {
    display: block;
    overflow: visible;
  }
</style>
