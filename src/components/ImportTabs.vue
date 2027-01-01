<script setup>
const TABS = [
  ['/admin/importers/pinterest', 'Pinterest'],
  ['/admin/importers/commons', 'Commons'],
  ['/admin/importers/wikidata', 'Wikidata'],
  ['/admin/importers/flickr', 'Flickr'],
  ['/admin/importers/kml', 'KML'],
]
</script>

<template>
  <nav class="ios-segmented import-tabs" aria-label="Importers">
    <router-link v-for="[to, label] in TABS" :key="to" :to="to" replace active-class="on">{{ label }}</router-link>
  </nav>
</template>

<style scoped>
.import-tabs { margin-bottom: 16px; }
.import-tabs > a { text-decoration: none; }
</style>
