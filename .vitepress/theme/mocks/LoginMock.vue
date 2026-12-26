<script setup lang="ts">
// The login at the top of docs/features/login.md: the sign-in form, and the rows of Settings, Account, with a session and a key.
import '../landing/landing.css';
</script>

<template>
  <div class="module lp-visual lm" role="img" aria-label="The log in form with a name and a password, a LOG IN button and a LOG IN WITH A PASSKEY button, and the rows of Settings, Account, with a passkey and the second factor on, one session from this machine marked this one, and one read key that expires in 90 days.">
    <div class="lm-form">
      <span class="label">LOG IN</span>
      <span class="input lm-field" :class="$ui.input">director</span>
      <span class="input lm-field" :class="$ui.input">••••••••••••••</span>
      <span class="btn" :class="$ui.button" data-kind="primary">LOG IN</span>
      <span class="btn" :class="$ui.button">LOG IN WITH A PASSKEY</span>
    </div>
    <div class="lm-rules">
      <span class="label">Account</span>
      <span class="label">Second factor</span>
      <span class="lm-line">On. 10 recovery codes left. <span class="btn" :class="$ui.button" data-kind="danger">Turn off</span></span>
      <span class="label">Passkeys</span>
      <span class="lm-line">laptop · for gonogo.example.com · last used 2026-11-19 09:30 <span class="btn" :class="$ui.button" data-kind="danger">Remove</span></span>
      <span class="label">Sessions</span>
      <span class="lm-line">Firefox on Linux · last used 2026-11-19 09:41 · from 127.0.0.1 · this one <span class="btn" :class="$ui.button">End</span></span>
      <span class="label">API keys</span>
      <span class="lm-line">ci · read · expires 2027-02-17 · last used never <span class="btn" :class="$ui.button" data-kind="danger">Revoke</span></span>
    </div>
  </div>
</template>

<style scoped>
.lm { display: grid; gap: 14px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); }
.lm-form, .lm-rules { display: grid; gap: 8px; align-content: start; }
.lm-field { display: block; }
.lm-line { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; font-size: 12.5px; }
</style>
