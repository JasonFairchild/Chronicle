// The signals of one editor change (AUTHORING.md#authoring-capture), in the editor layer because
// they read ProseMirror steps.

import type { Transaction } from '@tiptap/pm/state'
import { ReplaceAroundStep, ReplaceStep } from '@tiptap/pm/transform'

import { contentDelta, type EntryDocument } from '@/domain/entryDocument'
import type { ChangeSignals } from '@/types/entry'

/** The text a change added, for the mark policy's punctuation and pattern checks. */
function insertedTextOf(transaction: Transaction): string {
  let inserted = ''

  for (const step of transaction.steps) {
    if (step instanceof ReplaceStep || step instanceof ReplaceAroundStep) {
      inserted += step.slice.content.textBetween(0, step.slice.content.size, '')
    }
  }

  return inserted
}

/**
 * `ChangeSignals.removed_chars` for this change. A ReplaceAroundStep is skipped: wrapping a
 * paragraph in a list spans the whole block and puts its content back through the gap, so its
 * range would count the paragraph as deleted.
 */
function removedTextOf(transaction: Transaction): number {
  let removed = 0

  transaction.steps.forEach((step, i) => {
    if (step instanceof ReplaceStep) {
      removed += transaction.docs[i]!.textBetween(step.from, step.to, '').length
    }
  })

  return removed
}

/**
 * The signals of `transaction`, given the document as it stands after it and anything appended.
 * Formatting and anchor ops are read off the documents (`contentDelta`), which also carries
 * `is_anchor_op` through undo and redo, whose transactions have no meta of their own.
 */
export function changeSignals(transaction: Transaction, after: EntryDocument): ChangeSignals {
  const delta = contentDelta(transaction.before.toJSON() as EntryDocument, after)

  return {
    inserted_text: insertedTextOf(transaction),
    removed_chars: removedTextOf(transaction),
    is_formatting: delta.sameText && delta.sameMedia && delta.sameAnchors,
    is_anchor_op: !delta.sameAnchors,
    is_paste: transaction.getMeta('uiEvent') === 'paste',
    media_changed: !delta.sameMedia,
  }
}
