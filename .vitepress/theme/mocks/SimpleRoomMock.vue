<script setup lang="ts">
// The Simple room at the end of docs/guide/getting-started.md: what a new install shows after the first answer (src/client/SimpleRoom.tsx, AnswerPanel.tsx). The words are the page's own; nothing leaves the page.
import '../landing/landing.css';
</script>

<template>
  <div class="module lp-visual sr" role="img" aria-label="The Simple room: the question What do you want built? with a box and the key Send, the line Builds in ~/projects/shop with Change, the line Spending: no limit with Set a limit, and the card of FLIGHT, finished, with your message, its answer and the keys See changes and Open terminal. At the foot, the key Show the full room.">
    <strong class="sr-ask">What do you want built?</strong>
    <div class="sr-box">
      <span class="input sr-input" :class="$ui.input">Say it in your own words.</span>
      <span class="btn" :class="$ui.button">Send</span>
    </div>
    <span class="sr-fact">Builds in <code>~/projects/shop</code> <u>Change</u></span>
    <span class="sr-fact">Spending: no limit <u>Set a limit</u></span>
    <div class="sr-card">
      <span class="lp-row sr-left"><span class="legend">FLIGHT</span><span class="chip" :class="$ui.badge" data-tone="go">finished</span></span>
      <span class="sr-you">Make a page for my shop with a contact form.</span>
      <span>The page is ready. I added a form and a confirmation text.</span>
      <span class="lp-row sr-left"><span class="hint">3 files changed</span><span class="btn" :class="$ui.button" data-kind="plain">See changes</span><span class="btn" :class="$ui.button" data-kind="plain">Open terminal</span></span>
    </div>
    <span class="lp-row sr-left"><span class="btn" :class="$ui.button" data-kind="quiet">Show the full room</span></span>
  </div>
</template>

<style scoped>
.sr { display: grid; gap: 10px; }
.sr-ask { font-size: 20px; }
.sr-box { display: flex; align-items: flex-end; gap: 8px; }
.sr-input { flex: 1; min-width: 0; min-height: 56px; color: var(--muted); }
.sr-fact { display: flex; flex-wrap: wrap; gap: 4px 8px; font-size: 13px; }
.sr-card { display: grid; gap: 10px; padding: 12px; border: 1px solid var(--edge); border-radius: var(--radius-module); }
.sr-left { justify-content: flex-start; }
.sr-you { justify-self: end; padding: 6px 10px; border: 1px solid var(--edge); border-radius: 10px; }
</style>
