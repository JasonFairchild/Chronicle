<script setup lang="ts">
// Where a connection is written, from the entry it starts at. A page of its own, unlike revising or
// relating, since a connection carries the full entry model: a title, dates, its own document.

import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import DraftElsewhereNotice from '@/components/DraftElsewhereNotice.vue'
import EntryComposer from '@/components/EntryComposer.vue'
import { useDraftSession } from '@/composables/useDraftSession'
import { useSealDraft } from '@/composables/useSealDraft'
import { useDraftToResume } from '@/router/draftQuery'
import { useEntriesStore } from '@/stores/entriesStore'
import type { AggregatedEntry } from '@/types/entry'
import { entryLabel, toErrorMessage } from '@/utils/format'

const props = defineProps<{
  /** The entry "Add connection" was clicked from — the edge's source (`Entry.parent_id`). */
  id: string
}>()

const router = useRouter()
const store = useEntriesStore()

const source = ref<AggregatedEntry | null>(null)
const loading = ref(true)
const error = ref<string | null>(null)

/** Everything on the timeline but the source. Direction is fixed by which end you start from. */
const candidates = computed(() =>
  store.rootEntries
    .filter((entry) => entry.id !== props.id)
    .map((entry) => ({ id: entry.id, label: entryLabel(entry) })),
)

const targetId = ref('')
const session = useDraftSession()
const resumeDraftId = useDraftToResume()

const heading = computed(() =>
  source.value ? `New connection from “${entryLabel(source.value)}”` : 'New connection',
)

/** Reopens the draft this page was linked to, showing the entry it connects to in the picker. */
async function reopen(id: string): Promise<void> {
  const draft = await session.resume(id)
  if (draft?.kind === 'new_connection') targetId.value = draft.target_id
}

onMounted(async () => {
  loading.value = true
  error.value = null

  try {
    ;[source.value] = await Promise.all([
      store.getAggregatedEntry(props.id),
      store.loadRootEntries(),
    ])
    // While still loading, so the picker can't begin another draft before this one is back.
    if (resumeDraftId.value) await reopen(resumeDraftId.value)
  } catch (err) {
    error.value = toErrorMessage(err, 'Failed to load entry')
  } finally {
    loading.value = false
  }
})

/**
 * A connection structurally cannot exist without a destination (`Entry.target_id`), so the session only
 * begins once one is picked — the same gate "Create related entry" and "Revise entry" already put
 * in front of their own sessions before calling `begin`.
 */
function pickTarget(): void {
  if (!targetId.value || session.isOpen) return

  session.begin({ kind: 'new_connection', parent_id: props.id, target_id: targetId.value })
}

/** Lands on the connection's own page, whose breadcrumb leads to both ends. */
const save = useSealDraft(session)

async function discard(): Promise<void> {
  if (await session.discard()) void router.push({ name: 'entry-detail', params: { id: props.id } })
}

onBeforeUnmount(() => {
  session.reset()
})
</script>

<template>
  <div class="space-y-6">
    <RouterLink
      :to="{ name: 'entry-detail', params: { id } }"
      class="inline-flex text-sm text-[var(--color-accent)] hover:underline"
    >
      ← Back to entry
    </RouterLink>

    <div v-if="loading" class="text-sm text-[var(--color-text-muted)]">Loading entry...</div>

    <div v-else-if="error" class="text-sm text-[var(--color-error)]" role="alert">{{ error }}</div>

    <template v-else>
      <h1 class="text-xl font-semibold">{{ heading }}</h1>

      <DraftElsewhereNotice :session="session" />

      <p
        v-if="candidates.length === 0"
        class="rounded-xl border border-dashed border-[var(--color-border)] px-4 py-8 text-center text-sm text-[var(--color-text-muted)]"
      >
        There is nothing else to connect to yet. Write another entry first.
      </p>

      <template v-else>
        <label for="connection-target" class="block text-sm font-medium">Connect to</label>
        <select
          id="connection-target"
          v-model="targetId"
          class="w-full max-w-sm rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-muted)] px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="session.isOpen"
          @change="pickTarget"
        >
          <option value="">Choose an entry</option>
          <option v-for="candidate in candidates" :key="candidate.id" :value="candidate.id">
            {{ candidate.label }}
          </option>
        </select>

        <EntryComposer
          v-if="session.isOpen"
          :session="session"
          label="New connection"
          save-label="Add connection"
          @save="save"
          @discard="discard"
        />
      </template>
    </template>
  </div>
</template>
