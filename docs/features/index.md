---
description: "Every gonogo feature page, grouped by the job it does: run agents, coordinate them, memory, review, budgets and safety, schedules, phone and operations."
---

<script setup>
// The groups of the Features sidebar (.vitepress/config.mts), drawn as a page: one list, so the two cannot drift apart.
import { useData } from 'vitepress';
const { theme } = useData();
const groups = theme.value.sidebar.find((g) => g.text === 'Features').items.filter((g) => g.items);
const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-');
</script>

# Features

Every feature page, grouped by the job it does. New to gonogo? Start with the [Simple room](./simple-room.md), the first screen of a new install. Many features had another name before 0.29: each page says the old one once, and the [Glossary](../guide/glossary.md) has all the words on one page.

<template v-for="g in groups" :key="g.text">
<h2 :id="slug(g.text)" tabindex="-1">{{ g.text }} <a class="header-anchor" :href="`#${slug(g.text)}`" :aria-label="`Permalink to ${g.text}`">&#8203;</a></h2>
<ul>
<li v-for="i in g.items" :key="i.link"><a :href="i.link">{{ i.text }}</a></li>
</ul>
</template>
