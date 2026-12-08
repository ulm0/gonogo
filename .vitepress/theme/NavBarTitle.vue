<script setup lang="ts">
// VitePress's VPNavBarTitle (config.mts aliases it here) with one change: the nav-bar-title-after slot (NavVersion, a link of its
// own) sits beside the logo's link, not inside it. A link inside a link is not valid HTML: the browser closes the first <a> at
// the second, the server's markup then differs from Vue's, and every page logged "Hydration completed but contains mismatches".
// shortcut: one language and no logoLink, so the logo links to the root; copy the original's link logic if either is added.
import { withBase, useData } from 'vitepress';
import { VPImage, useLayout } from 'vitepress/theme';

const { theme } = useData();
const { hasSidebar } = useLayout();
</script>

<template>
  <div class="VPNavBarTitle" :class="{ 'has-sidebar': hasSidebar }">
    <a class="title" :href="withBase('/')">
      <slot name="nav-bar-title-before" />
      <VPImage v-if="theme.logo" class="logo" :image="theme.logo" />
    </a>
    <slot name="nav-bar-title-after" />
  </div>
</template>

<style scoped>
.VPNavBarTitle {
  display: flex;
  align-items: center;
}

.title {
  display: flex;
  align-items: center;
  height: var(--vp-nav-height);
  transition: opacity 0.25s;
}

@media (min-width: 60rem) {
  .title {
    flex-shrink: 0;
  }

  .VPNavBarTitle.has-sidebar {
    max-width: calc(var(--vp-sidebar-width) - 4rem);
  }
}

:deep(.logo) {
  flex: none;
  margin-inline-end: 0.5rem;
  height: var(--vp-nav-logo-height);
}
</style>
