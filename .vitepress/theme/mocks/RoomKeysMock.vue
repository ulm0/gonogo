<script setup lang="ts">
// ROOM KEYS in docs/features/room-keys.md: keys every agent gets, values hidden, a sandbox switch for each.
import '../landing/landing.css';
</script>

<template>
  <div class="module lp-visual rk" role="img" aria-label="Settings, Agents, Environment variables for agents: CLAUDE_CODE_USE_BEDROCK set, AWS_REGION set, AWS_BEARER_TOKEN_BEDROCK set and also in a sandbox. Values are never shown.">
    <span class="label">Environment variables for agents</span>
    <div v-for="k in [['CLAUDE_CODE_USE_BEDROCK', false], ['AWS_REGION', false], ['AWS_BEARER_TOKEN_BEDROCK', true]]" :key="String(k[0])" class="lp-row"><span class="legend">{{ k[0] }}</span><span class="chip" :class="$ui.badge" data-tone="lit">set</span><span class="chip" :class="$ui.badge" data-tone="quiet">{{ k[1] ? 'also in a sandbox' : 'not in a sandbox' }}</span></div>
    <span class="hint">Write-only: a value is never shown again. An agent's own key of the same name wins.</span>
  </div>
</template>

<style scoped>
.rk { display: grid; gap: 8px; }
</style>
