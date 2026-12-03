// The unified Entry model. See ENTRY_MODEL.md for the reasoning behind these shapes.

export type NarrativeRelation = 'annotation' | 'update'
type EdgeRelation = 'connection'
type VersionRelation = 'revision'

/** Connection and revision are structural; annotation and update are a label only. */
type RelationType = NarrativeRelation | EdgeRelation | VersionRelation

export type RevisionMode = 'direct' | 'anchor'

/**
 * The facts about one editor change that marks are derived from (AUTHORING.md#marks). Stored
 * rather than re-derived: the steps alone can't give most of them, and stored signals keep marks
 * working once a schema change leaves the steps unreadable.
 */
export interface ChangeSignals {
  /** Empty for a deletion or a pure formatting change. */
  inserted_text: string
  /**
   * Measured against the document each step saw before it applied: comparing text before and after,
   * a selection replaced by something longer would net positive, missing the deletion it was.
   */
  removed_chars: number
  /** A mark or node-type change rather than text. */
  is_formatting: boolean
  /** Placing, switching or removing an anchor; not typing its wording. */
  is_anchor_op: boolean
  /**
   * Whether the transaction's `uiEvent` meta is `'paste'`: a drop's is `'drop'`, and an attached
   * image has none (PRODUCT.md#writing-history (§4.10)).
   */
  is_paste: boolean
  /** An image attached or removed. */
  media_changed: boolean
}

/**
 * One editor change. Signals are stored sparse: only the ones that are set, so a plain keystroke
 * adds just `inserted_text`, and a missing field reads as false, `0` or `''`. All six would add
 * about 120 bytes to a keystroke's 85.
 */
export interface EditEvent extends Partial<ChangeSignals> {
  kind: 'edit'
  /** Milliseconds since the trace's `started_at`. */
  at: number
  /** Serialized ProseMirror steps, in order. */
  steps: unknown[]
}

/**
 * A bookmark the writer asked for.
 * @keep A spec builds bookmark events of this shape.
 */
export interface ManualEvent {
  kind: 'manual'
  at: number
}

/** The log's order is the total order: `at` can tie. */
export type AuthoringEvent = EditEvent | ManualEvent

/**
 * How one writing session produced its snapshot. Its events apply to the entry's base version, or
 * to the empty document for an entry that names none.
 */
export interface AuthoringTrace {
  session_id: string
  started_at: string
  ended_at: string
  events: AuthoringEvent[]
}

/**
 * The two dates a writer supplies, each a day (`YYYY-MM-DD`), not an instant, which would invent
 * precision and shift the day across timezones. Any finer time goes in its note, unparsed.
 */
export interface EntryDates {
  recorded_at: string | null
  recorded_time_note: string | null
  occurred_at: string | null
  occurred_time_note: string | null
}

/** @keep Specs start their fixtures' dates from it. */
export function emptyEntryDates(): EntryDates {
  return {
    recorded_at: null,
    recorded_time_note: null,
    occurred_at: null,
    occurred_time_note: null,
  }
}

/**
 * Everything a revision replaces, so it carries every field, not the document alone: a corrected
 * date keeps the old one on record, and images aren't dropped. See ENTRY_MODEL.md#version-chains.
 */
export interface VersionedFields {
  dates: EntryDates
  /** A name the author reuses, not coordinates. */
  location: string | null
  /** Where it was first written, for imports and recreations. */
  original_medium: string | null
  original_medium_note: string | null
  title: string | null
  content: string
  /** Blob ids in the media store, derived from the document when sealing. */
  media_refs: string[]
  /**
   * Only what neither drives domain logic nor gets queried, such as an import's source filename.
   * Anything filtered, sorted or joined on graduates to a column, as `original_medium` did.
   */
  metadata: Record<string, unknown>
}

/** What a writer sets beside an entry's title and document: when, where, and what it was first written in. */
export type EntryDetails = Pick<
  VersionedFields,
  'dates' | 'location' | 'original_medium' | 'original_medium_note'
>

export function emptyEntryDetails(): EntryDetails {
  return {
    dates: emptyEntryDates(),
    location: null,
    original_medium: null,
    original_medium_note: null,
  }
}

/** Shallow-copies the versioned fields off any carrier, so a version never aliases the row it came from. */
export function versionedFieldsOf(source: VersionedFields): VersionedFields {
  return {
    dates: { ...source.dates },
    location: source.location,
    original_medium: source.original_medium,
    original_medium_note: source.original_medium_note,
    title: source.title,
    content: source.content,
    media_refs: [...source.media_refs],
    metadata: { ...source.metadata },
  }
}

export interface Entry extends VersionedFields {
  /** UUIDv7 — sortable as text. */
  id: string
  /**
   * When the row entered Chronicle, even for an import; when it happened is `dates`. System-set and
   * immutable. Ties within a millisecond, so sort with `compareEntries`.
   */
  created_at: string
  /** Null for a root entry. */
  parent_id: string | null
  relation_type: RelationType | null
  /** Connections only. */
  target_id: string | null
  /** Anchors in the parent's document. Empty means the entry is about its parent at large. */
  anchor_ids: string[]
  /** Revisions only: which kind of session wrote it, which nothing stored could tell afterwards. */
  revision_mode: RevisionMode | null
  /** Revisions only: the version this one replaced. */
  base_version_id: string | null
  /** Null when nothing was typed, or typing wasn't captured, as for an import, seed or fixture. */
  authoring_trace: AuthoringTrace | null
}

// From here down: shapes derived from or about Entry, not one of its own field types.

export type AnchorKind = 'comment' | 'strike'

/** One anchor as the parent's document holds it. */
export interface DocumentAnchor {
  anchor_id: string
  /** From the mark. Null for an anchor that is only wording — a bare insertion. */
  kind: AnchorKind | null
  /** The text the mark covers. Empty when the anchor has no span. */
  passage: string
  /** The anchor's wording as written, spaces included. Null when it has none. */
  wording: string | null
}

/** One link in an entry's version chain. Version one has a null `revision_id`. */
export interface EntryVersion extends VersionedFields {
  revision_id: string | null
  at: string
}

export interface ResolvedRelatedEntry {
  entry: AggregatedEntry
  relation_type: RelationType
  /** Its anchors, read out of the parent's version being viewed. */
  anchors: DocumentAnchor[]
  /** Grandchildren are indicated, not expanded. */
  has_children: boolean
}

export interface ResolvedConnection {
  entry: AggregatedEntry
  /** The endpoint that is not the entry being viewed. */
  other_id: string
  direction: 'outgoing' | 'incoming'
}

/**
 * An entry's own state at a point in time, plus its relations as collections. Its versioned
 * fields are the newest applicable revision's, not necessarily the entry's own row.
 */
export interface AggregatedEntry
  extends
    VersionedFields,
    Pick<Entry, 'id' | 'created_at' | 'parent_id' | 'relation_type' | 'target_id'> {
  version: { index: number; total: number; at: string; revision_id: string | null }
  /** Annotations and updates, newest first. */
  related_entries: ResolvedRelatedEntry[]
  connections: ResolvedConnection[]
}

export type CreateEntryInput = Omit<Entry, 'id' | 'created_at'>

export function createEntryInput(
  partial: Partial<CreateEntryInput> & Pick<CreateEntryInput, 'content'>,
): CreateEntryInput {
  return {
    ...emptyEntryDetails(),
    parent_id: null,
    relation_type: null,
    target_id: null,
    title: null,
    anchor_ids: [],
    revision_mode: null,
    base_version_id: null,
    authoring_trace: null,
    media_refs: [],
    metadata: {},
    ...partial,
  }
}

/** Total order every list and fold uses, tied on id (ENTRY_MODEL.md#uuidv7). */
export function compareEntries(a: Entry, b: Entry): number {
  return a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)
}
