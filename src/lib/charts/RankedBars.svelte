<script lang="ts">
  import { formatEuro } from '../money'

  // A sorted list of horizontal bars, one colour. Values are always printed, so no tooltip is needed.
  interface Item {
    key: string
    label: string
    amount: number
    note?: string
  }

  let {
    items,
    selected = null,
    onSelect,
    emptyText = 'Nothing yet.',
  }: { items: Item[]; selected?: string | null; onSelect?: (key: string) => void; emptyText?: string } = $props()

  const max = $derived(Math.max(1, ...items.map((i) => i.amount)))
</script>

{#if !items.length}
  <p class="empty">{emptyText}</p>
{:else}
  <ul>
    {#each items as item (item.key)}
      {@const width = `${(Math.max(0, item.amount) / max) * 100}%`}
      <li class:dim={selected !== null && selected !== item.key}>
        {#if onSelect}
          <button
            type="button"
            class="row"
            aria-pressed={selected === item.key}
            onclick={() => onSelect(item.key)}
          >
            <span class="label">{item.label}{#if item.note}<span class="note"> {item.note}</span>{/if}</span>
            <span class="track"><span class="bar" style:width></span></span>
            <span class="value">{formatEuro(item.amount)}</span>
          </button>
        {:else}
          <div class="row">
            <span class="label">{item.label}{#if item.note}<span class="note"> {item.note}</span>{/if}</span>
            <span class="track"><span class="bar" style:width></span></span>
            <span class="value">{formatEuro(item.amount)}</span>
          </div>
        {/if}
      </li>
    {/each}
  </ul>
{/if}

<style>
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 2px;
  }
  .row {
    display: grid;
    grid-template-columns: minmax(6rem, 38%) 1fr auto;
    align-items: center;
    gap: 0.6rem;
    width: 100%;
    min-height: 36px;
    padding: 0.2rem 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    border-radius: 6px;
  }
  button.row {
    cursor: pointer;
  }
  button.row:hover {
    background: color-mix(in srgb, var(--text) 5%, transparent);
  }
  .label {
    font-size: 0.9rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .note {
    color: var(--muted);
    font-size: 0.8rem;
    margin-left: 0.3rem;
  }
  .track {
    height: 10px;
  }
  .bar {
    display: block;
    height: 100%;
    min-width: 2px;
    background: var(--series-1);
    border-radius: 0 4px 4px 0;
  }
  .value {
    font-size: 0.9rem;
    font-variant-numeric: tabular-nums;
    text-align: right;
  }
  .dim .bar {
    background: var(--mark-muted);
  }
  .dim .label,
  .dim .value {
    color: var(--muted);
  }
  .empty {
    color: var(--muted);
  }
</style>
