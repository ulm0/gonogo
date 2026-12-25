<script setup lang="ts">
// Auto-stop at the top of docs/features/redline.md: one agent stopped by each rule, with the reason as the page words it
// (src/shared/wire-words.ts) and the held messages, and the two keys that end a trip.
import '../landing/landing.css';

const TRIPS = [
  { name: 'fido', rule: 'loop', reason: 'It made the same call 5 times in a row, so gonogo paused it: Bash: pnpm test' },
  { name: 'guido', rule: 'error storm', reason: 'error storm: 8 failed tool calls in 2 min' },
  { name: 'eecom', rule: 'ping-pong', reason: 'ping-pong: 16 messages to fido in 10 min' },
  { name: 'retro', rule: 'budget', reason: 'over budget: 2M of 2M tokens in day' },
];
</script>

<template>
  <div
    class="module lp-visual"
    role="img"
    aria-label="Four agents stopped by Auto-stop, one for each rule: a loop, an error storm, a ping-pong and a budget limit. Each shows needs you, the reason and its held messages, with the keys Resume and Stop."
  >
    <span class="label">Auto-stop</span>
    <div class="rl-grid">
      <div v-for="t in TRIPS" :key="t.name" class="tile room-tile lp-static" data-kind="needs">
        <span class="tile-head"><span class="led" data-kind="needs" data-on="true"></span><span class="tile-legend">{{ t.name }}</span><span class="chip" :class="$ui.badge" data-tone="amber">{{ t.rule }}</span></span>
        <span class="tile-lcd">
          <span class="tile-sub">{{ t.reason }}</span>
          <span class="tile-sub">held: auto-stop on {{ t.name }}</span>
        </span>
        <span class="tile-foot"><span class="tile-state">needs you</span></span>
      </div>
    </div>
    <span class="lp-row-keys"><span class="btn" :class="$ui.button" data-kind="primary">Resume</span><span class="btn" :class="$ui.button">Stop</span></span>
  </div>
</template>

<style scoped>
.rl-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 230px), 1fr));
  gap: 8px;
}

.rl-grid .tile-head .chip {
  margin-left: auto;
}

/* the whole reason, on as many lines as it needs */
.rl-grid .tile-sub {
  white-space: normal;
  overflow-wrap: anywhere;
}

.btn {
  cursor: default;
}
</style>
