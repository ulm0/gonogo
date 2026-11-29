<script setup lang="ts">
// Your go to a docked station (docs/features/docking.md, "Your go to a docked station"). Every line is from that page and from what hub.ts types and notes.
import { computed, ref } from 'vue';
import '../landing/landing.css';

const CASES = [
  {
    key: 'Trusted',
    chip: ['go', 'taken as his go'],
    lines: ["gonogo: 1 new message from flight@home. Call read_messages. [Director's go, verified by home/main] yes, merge #12", '[the question he answered, from flight@home] merge?: may I ask @lab to merge #12?'],
    note: 'lab trusts this station’s approvals: its agent sees your words and the question it answered, each in its own part. What flight wrote is only in read_messages.',
  },
  {
    key: 'Not trusted',
    chip: ['amber', 'not taken'],
    lines: ['gonogo: 1 new message from flight@home. Call read_messages.', ''],
    note: 'trustApprovals is off for this dock (the default): the message arrives as a plain one, and your message says why.',
  },
  {
    key: 'Used',
    chip: ['nogo', 'refused'],
    lines: ['approval m4271: it was attached once already:', 'ask the Director again'],
    note: 'A go goes once, within 12 hours, to the station the question names. flight sees the refusal; nothing is sent.',
  },
] as const;
const at = ref(0);
const c = computed(() => CASES[at.value]!);
</script>

<template>
  <div class="module lp-visual dg">
    <div class="lp-row">
      <span class="label">Your go m4271 · flight to fido@lab</span>
      <span class="chip" :class="$ui.badge" :data-tone="c.chip[0]">{{ c.chip[1] }}</span>
    </div>
    <div class="tile room-tile lp-static">
      <span class="tile-head">
        <span class="led" data-kind="idle" data-on="true"></span>
        <span class="tile-legend">FIDO · lab</span>
        <span class="tile-num">02</span>
      </span>
      <span class="tile-lcd"><span class="tile-sub">{{ c.lines[0] }}</span><span class="tile-sub">{{ c.lines[1] }}</span></span>
      <span class="tile-foot"><span class="tile-state">Idle</span></span>
    </div>
    <div class="lp-note" aria-live="polite">{{ c.note }}</div>
    <div class="lp-row-keys" role="group" aria-label="What lab does with your go">
      <button v-for="(x, i) in CASES" :key="x.key" type="button" class="btn" :class="$ui.button" :aria-pressed="at === i" @click="at = i">{{ x.key }}</button>
    </div>
  </div>
</template>

<style scoped>
/* A pressed key, as on the landing (landing.css .lp .btn[aria-pressed]): panel on text. */
.btn[aria-pressed='true'] {
  border-color: var(--text);
  background: var(--text);
  color: var(--panel);
}
.dg .tile-sub {
  white-space: normal;
}
</style>
