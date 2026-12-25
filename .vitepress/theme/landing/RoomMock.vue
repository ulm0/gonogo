<script setup lang="ts">
// A still-complete picture of the full room, built from the app's own classes (primitives.css). One agent changes every few
// seconds; under prefers-reduced-motion nothing moves and the first frame already shows every state.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { positionById } from '../../../src/shared/positions';
import './landing.css';

type Frame = { kind: string; lines: [string, string]; state: string; vote?: boolean };
const FRAMES: Frame[] = [
  { kind: 'idle', lines: ['', ''], state: 'idle' },
  { kind: 'working', lines: ['Edit src/room.ts', 'running pnpm test'], state: 'working' },
  { kind: 'needs', lines: ['Bash: git push', 'wants your call'], state: 'needs you', vote: true },
  { kind: 'needs', lines: ['same call 5 times', 'held: auto-stop on it'], state: 'needs you' },
];
const AGENTS = ['FLIGHT', 'FIDO', 'GUIDO', 'EECOM', 'RETRO', 'INCO'];
const at = ref([1, 2, 0, 1, 3, 0]);
// an idle agent shows what its position does, as in the app
const tiles = computed(() =>
  AGENTS.map((name, i) => {
    const f = FRAMES[at.value[i] as number]!;
    return { name, ...f, first: f.lines[0] || (positionById(name.toLowerCase())?.summary ?? '') };
  }),
);
const working = computed(() => tiles.value.filter((t) => t.kind === 'working').length);
const needs = computed(() => tiles.value.filter((t) => t.kind === 'needs').length);
const activity = computed(() => (needs.value === 0 ? `${working.value} working` : `${needs.value} ${needs.value === 1 ? 'needs' : 'need'} you${working.value > 0 ? `, ${working.value} working` : ''}`));

let tick: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let step = 0;
  tick = setInterval(() => {
    const i = (step++ * 5) % AGENTS.length; // 5 is prime to 6: every agent gets its turn, never two neighbours in a row
    at.value = at.value.map((f, j) => (j === i ? (f + 1) % FRAMES.length : f));
  }, 3000);
});
onBeforeUnmount(() => clearInterval(tick));
</script>

<template>
  <div
    class="lp-room"
    role="img"
    aria-label="The full room of gonogo: a top bar with Messages, Work and Settings, a row that says the activity, the poll and the budget, the Brief FLIGHT box, and six agents that are idle, working, or waiting for you."
  >
    <div class="lp-room-bar">
      <img src="/mark.svg" alt="" width="24" height="24" />
      <span class="legend">gonogo</span>
      <span class="lp-room-keys">
        <span class="btn lp-hide-md" :class="$ui.button">Rooms</span>
        <span class="btn" :class="$ui.button">Messages <span class="chip" :class="$ui.badge" data-tone="amber">2</span></span>
        <span class="btn lp-hide-sm" :class="$ui.button">Work</span>
        <span class="btn" :class="$ui.button">Settings</span>
      </span>
    </div>
    <div class="lp-room-strip">
      <span class="module"><span class="label">Activity</span> {{ activity }}</span>
      <span class="module"><span class="label">Poll</span> standby</span>
      <span class="module"><span class="label">Budget</span> 1.2M of 2M tokens today</span>
    </div>
    <div class="lp-room-brief">
      <span class="input" :class="$ui.input">What do you want done?</span>
      <span class="btn" :class="$ui.button" data-kind="primary">Send</span>
    </div>
    <div class="lp-room-grid">
      <div v-for="t in tiles" :key="t.name" class="tile room-tile" :data-kind="t.kind === 'idle' ? undefined : t.kind">
        <span class="tile-head">
          <span class="led" :data-kind="t.kind" :data-on="t.kind !== 'idle'"></span>
          <span class="tile-legend">{{ t.name }}</span>
        </span>
        <span class="tile-lcd"><span class="tile-sub">{{ t.first }}</span><span class="tile-sub">{{ t.lines[1] }}</span></span>
        <span class="tile-foot">
          <span class="tile-state">{{ t.state }}</span>
          <span v-if="t.vote" class="lp-room-vote"><span class="chip" :class="$ui.badge" data-tone="go">Go</span><span class="chip" :class="$ui.badge" data-tone="nogo">No-go</span></span>
        </span>
      </div>
    </div>
  </div>
</template>
