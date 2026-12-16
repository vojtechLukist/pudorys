<script lang="ts">
  import { icon } from './icons';
  let { name, size = 24 }: { name: string; size?: number } = $props();
</script>

{@html icon(name, size)}
