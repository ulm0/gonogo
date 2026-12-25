<script setup lang="ts">
// Messages at the top of docs/features/comms.md: the two tabs, the hint under them and the Threads toggle, with the names, hints and unread
// count of the app (src/client/Comms.tsx). The rows are the pages Inbox, All messages and Threads. Nothing leaves the page.
import { computed, ref } from 'vue';

const TABS = [
  { id: 'inbox', label: 'Inbox' },
  { id: 'traffic', label: 'All messages' },
];
const VIEWS = {
  inbox: { hint: 'Messages to you and what the server noticed.', rows: ['ana: Write the spec', 'GO: all go (poll)'] },
  traffic: { hint: 'What you send the agents, what they send each other, and what they send you. An answer to a brief is not a message: read it in the room, at the agent.', rows: ['ana to ben: Review the diff', 'ben to ana: Re: Review the diff'] },
  threads: { hint: 'The same messages as conversations. An answer to a brief is not a message: read it in the room, at the agent.', rows: ['Review the diff (2 messages)', 'Write the spec (1 message)'] },
};
const tab = ref('inbox');
const threads = ref(false);
const current = computed(() => VIEWS[tab.value === 'inbox' ? 'inbox' : threads.value ? 'threads' : 'traffic']);
</script>

<template>
  <div class="module cm">
    <div class="cm-bar">
      <span class="tabs" role="tablist" aria-label="Messages">
        <button v-for="t in TABS" :key="t.id" type="button" role="tab" class="btn tab" :class="$ui.button" :data-kind="tab === t.id ? 'primary' : 'quiet'" :aria-selected="tab === t.id" @click="tab = t.id">
          {{ t.label }}<span v-if="t.id === 'inbox'" class="chip" :class="$ui.badge" data-tone="amber" aria-hidden="true">2</span>
        </button>
      </span>
      <span class="hint">{{ current.hint }}</span>
    </div>
    <button v-if="tab !== 'inbox'" type="button" class="btn" :class="$ui.button" style="justify-self: start" :data-kind="threads ? 'primary' : 'quiet'" :aria-pressed="threads" @click="threads = !threads">Threads</button>
    <ul class="cm-rows" role="tabpanel">
      <li v-for="r in current.rows" :key="r">{{ r }}</li>
    </ul>
  </div>
</template>

<style scoped>
.cm { display: grid; gap: 10px; padding: 12px; }
.cm-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; }
.cm-rows { margin: 0; padding: 0; list-style: none; display: grid; gap: 6px; }
</style>
