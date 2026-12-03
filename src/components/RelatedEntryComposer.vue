<script setup lang="ts">
// The anchor-mode composer: the parent gaining provisional anchors beside the related entry written
// in `EntryComposer.vue`, sealed together (AUTHORING.md#draft-seals-into). The parent gets no
// fields, as an anchor revision gains only anchors (PRODUCT.md#related-entry-save (§4.4.6)). Its
// own component though `EntryDetailView.vue` is its only host: the two halves, and how each reads
// when the draft is read-only, are one unit apart from what that page shows.

import { useId } from 'vue'

import DocumentEditor from '@/components/DocumentEditor.vue'
import EntryComposer from '@/components/EntryComposer.vue'
import type { DraftSession } from '@/composables/useDraftSession'

defineProps<{
  session: DraftSession
  /** The parent's title, or its dateline when it has none. */
  parentHeading: string
  /** False for a dateline, which is muted so it never reads as a title. */
  parentTitled: boolean
  parentMetaLine: string
  /** Awaited by `EntryComposer.vue`, which says why one fails. */
  onSave: () => Promise<void> | void
  onDiscard: () => Promise<unknown> | void
}>()

const parentLabelId = useId()
const relatedLabelId = useId()
const instructionsId = useId()
</script>

<template>
  <div class="grid gap-6 lg:grid-cols-2">
    <section :aria-labelledby="parentLabelId">
      <h2 :id="parentLabelId" class="mb-2 text-sm font-medium">This entry</h2>
      <!-- Spaced as `EntryComposer.vue` spaces its Title field and editor, so the columns line up. -->
      <div class="space-y-3">
        <div>
          <p class="text-xl" :class="parentTitled ? 'font-bold' : 'text-[var(--color-text-muted)]'">
            {{ parentHeading }}
          </p>
          <p v-if="parentMetaLine" class="mt-1 text-sm text-[var(--color-text-muted)]">
            {{ parentMetaLine }}
          </p>
        </div>

        <!-- A read-only draft shows the anchors it placed, for reading alongside its related entry. -->
        <DocumentEditor
          :key="session.editorKey"
          label="Entry being annotated"
          :anchor-mode="!session.readOnly"
          :display-only="session.readOnly"
          :content="session.parentContent"
          :anchor-base-content="session.parentBaseContent"
          :disabled="session.saving"
          :described-by="session.readOnly ? undefined : instructionsId"
          @change="session.handleParentChange"
        />
      </div>

      <p
        v-if="!session.readOnly"
        :id="instructionsId"
        class="mt-3 text-sm text-[var(--color-text-muted)]"
      >
        Select a passage, then Highlight or Strike it (Ctrl+Alt+H / Ctrl+Alt+S) — or place the
        cursor and type to propose wording. Click an anchor you've placed to change its wording,
        switch it between highlight and strike, or remove it. Surrounding text cannot otherwise be
        changed from here. Marking a passage is optional — with nothing marked the related entry is
        a note about this one as a whole.
      </p>
    </section>

    <section :aria-labelledby="relatedLabelId">
      <h2 :id="relatedLabelId" class="mb-2 text-sm font-medium">The related entry</h2>

      <EntryComposer
        :session="session"
        label="Related entry"
        save-label="Add entry"
        @save="onSave"
        @discard="onDiscard"
      />
    </section>
  </div>
</template>
