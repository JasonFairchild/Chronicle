<script setup lang="ts">
// Outside any composer, since a draft saved or discarded in another tab leaves no composer here.

import type { DraftSession } from '@/composables/useDraftSession'

defineProps<{
  session: DraftSession
}>()
</script>

<template>
  <div
    v-if="session.elsewhereNotice"
    class="rounded-lg border border-[var(--color-border)] p-3 text-sm"
    role="status"
  >
    <p>{{ session.elsewhereNotice }}</p>
    <div v-if="session.unsaved" class="mt-2 text-[var(--color-text-muted)]">
      <p v-if="session.unsaved.title" class="font-medium">{{ session.unsaved.title }}</p>
      <p class="whitespace-pre-wrap">{{ session.unsaved.text }}</p>
    </div>
  </div>
</template>
