<script setup lang="ts">
// Feature toggles at the top of docs/features/features.md: the row Features of Settings (group Room), with a plan open under one row.
import '../landing/landing.css';
const ROWS = [
  ['Agents at once', 'on', ''],
  ['Poll', 'off', 'used by Stress test'],
  ['Stress test', 'off', 'needs Poll'],
  ['Hire requests', 'on', ''],
];
</script>

<template>
  <div class="module lp-visual fm" role="img" aria-label="Settings, Room, Features: Agents at once on, Poll off, Stress test off because it needs Poll, Hire requests on; Audit log locked as core; a plan open for turning on Stress test: it also turns on Poll.">
    <span class="label">Features</span>
    <div v-for="r in ROWS" :key="r[0]" class="fm-row">
      <input type="checkbox" role="switch" class="switch" :class="$ui.switch" :checked="r[1] === 'on'" :aria-label="r[0]" disabled />
      <strong>{{ r[0] }}</strong>
      <span class="chip" :class="$ui.badge" data-tone="quiet" v-if="r[2]">{{ r[2] }}</span>
    </div>
    <div class="fm-row"><span class="icon" data-icon="lock" aria-hidden="true" /><strong>Audit log</strong><span class="hint">Core: an audit trail that can be switched off is not one.</span></div>
    <div class="flood fm-plan">
      <span class="hint">Turning on this also turns on Poll, which it needs.</span>
      <span class="btn" :class="$ui.button" data-kind="primary">Turn on</span><span class="btn" :class="$ui.button">Cancel</span>
    </div>
  </div>
</template>

<style scoped>
.fm { display: grid; gap: 8px; }
.fm-row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
.fm-plan { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 8px; }
</style>
