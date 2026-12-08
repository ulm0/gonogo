<script setup lang="ts">
// The 404, in place of VitePress's stock page (theme/index.ts, the not-found slot): the number on an LCD and the ways back.
</script>

<template>
  <div class="nf">
    <span class="lcd nf-lcd"><span class="lcd-num">404</span></span>
    <h1 class="disp nf-h">No page at this address</h1>
    <p class="nf-text">Search the docs with the search key in the top bar (Cmd+K or Ctrl+K), or start from one of these.</p>
    <div class="nf-keys">
      <a class="btn" :class="$ui.button" data-kind="primary" href="/guide/getting-started">Getting started</a>
      <a class="btn" :class="$ui.button" href="/features/">Features</a>
      <a class="btn" :class="$ui.button" href="/">Home</a>
    </div>
  </div>
</template>

<style scoped>
.nf {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 16px;
  max-width: 640px;
  margin: 0 auto;
  padding: 96px 24px 128px;
}

.nf-lcd {
  padding: 10px 16px;
}

.nf-lcd .lcd-num {
  font-size: 56px;
}

.nf-h {
  margin: 8px 0 0;
  font-size: clamp(28px, 5vw, 40px);
}

.nf-text {
  margin: 0;
  color: var(--text-2);
}

.nf-keys {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 8px;
}
</style>
