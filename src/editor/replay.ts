// Replays a session's event log into the documents it passed through
// (AUTHORING.md#authoring-capture). In the editor layer because a step only means something against
// a schema, and this uses the editor's own. A step that no longer applies, because the schema moved
// on, ends replay at the last whole event reached (AUTHORING.md#snapshot-authoritative).

import { getSchema } from '@tiptap/core'
import type { Node as ProseMirrorNode, Schema } from '@tiptap/pm/model'
import { Step, Transform } from '@tiptap/pm/transform'

import { type EntryDocument, parseDocument } from '@/domain/entryDocument'
import type { AuthoringEvent } from '@/types/entry'

import { entryExtensions } from './extensions'

/** A trace's events with the base they apply to, which whoever replays them reads and passes in. */
export interface ReplayLog {
  base_content: string
  events: AuthoringEvent[]
}

let schema: Schema | null = null

function entrySchema(): Schema {
  schema ??= getSchema(entryExtensions())
  return schema
}

/** A stored document as a node steps can apply to, or null when it no longer fits the schema. */
export function replayDocument(content: string | EntryDocument): ProseMirrorNode | null {
  try {
    return entrySchema().nodeFromJSON(parseDocument(content))
  } catch {
    return null
  }
}

/** Applies serialized steps to `transform`, or returns false at the first that won't apply. */
export function applySteps(transform: Transform, steps: readonly unknown[]): boolean {
  try {
    for (const json of steps) {
      const step = Step.fromJSON(transform.doc.type.schema, json)
      if (transform.maybeStep(step).failed) return false
    }
    return true
  } catch {
    return false
  }
}

/**
 * The document after each of `indices` events, in one pass; fewer come back if replay stops early.
 * Only specs call it for now: it's the keystroke replay of CHRONICLE_PLAN.md#zoom-scrubber (§M2.2).
 *
 * @param indices Event counts, ascending: 0 gives the base, `events.length` the finished document.
 */
export function documentsAt(log: ReplayLog, indices: readonly number[]): EntryDocument[] {
  const base = replayDocument(log.base_content)
  if (!base) return []

  const transform = new Transform(base)
  const reached: EntryDocument[] = []
  let next = 0

  const collect = (index: number) => {
    for (; indices[next] === index; next++) reached.push(transform.doc.toJSON() as EntryDocument)
  }

  collect(0)
  for (const [i, event] of log.events.entries()) {
    if (next === indices.length) break
    if (event.kind === 'edit' && !applySteps(transform, event.steps)) break
    collect(i + 1)
  }

  return reached
}
