<script setup lang="ts">
// The row Update gonogo by itself of Settings (group System), in docs/features/update.md: the switch (off by default), the window, the note while a version waits, and the
// SKIP THIS VERSION key during the lead time. Static; the numbers are the page's examples.
import '../landing/landing.css';
</script>

<template>
  <div class="module lp-visual au" role="img" aria-label="Settings, System, Update gonogo by itself: a checkbox, Update gonogo by itself, in the window below, switched on; windows 02:00-05:00; a note that it will update to 0.6.2 at about 03:10 if nothing changes, with a SKIP THIS VERSION key.">
    <span class="label">Auto-update</span>
    <span class="au-row"><span class="led" data-on="true" aria-hidden="true" /> Update gonogo by itself, in the window below</span>
    <span class="label">Windows (24 hours, local time)</span>
    <span class="input au-input" :class="$ui.input">02:00-05:00</span>
    <span class="au-note">It takes only the next patch of the version that runs, one that has been out for a day, once per version, and only after nothing has been working or waiting for you for 10 minutes, in every room.</span>
    <span>Updates to 0.6.2 at about 03:10 if nothing changes. <span class="btn" :class="$ui.button">SKIP THIS VERSION</span></span>
  </div>
</template>

<style scoped>
.au { display: grid; gap: 8px; }
.au-row { display: flex; gap: 8px; align-items: center; }
.au-input { max-width: 16ch; }
.au-note { font-size: 13px; color: var(--muted, inherit); }
</style>
