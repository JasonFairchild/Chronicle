import type { CreateEntryInput, Entry } from '@/types/entry'

/**
 * Entries as stored: written, never rewritten or deleted, which is what lets any past state be
 * folded back out. Any backend must pass `entryRepository.contract.ts`.
 */
export interface EntryRepository {
  /**
   * The repository's only write: all of `inputs` land or none do, since an anchor-mode seal's
   * parent revision and related entry are nonsense apart. Ids are allocated in array order, so the
   * entries sort as given.
   */
  createMany(inputs: CreateEntryInput[]): Promise<Entry[]>

  getById(id: string): Promise<Entry | null>

  /**
   * Timeline roots: entries with no relation at all. Note this is `relation_type === null`, not
   * `parent_id === null`, so a stray parentless relation can never leak into the timeline.
   */
  listRootEntries(): Promise<Entry[]>

  /** The version chain's revision entries, oldest first. */
  listRevisions(entryId: string): Promise<Entry[]>

  /**
   * Everything needed to reconstruct one entry: itself, its whole subtree, and any connection
   * pointing into that subtree from outside.
   *
   * Deliberately no `listAll`: nothing needs the whole table, and a detail view that reached for
   * one would load the entire database to render a single entry. Export or search can add a
   * scanning method when there is a real caller for it.
   */
  listDescendants(rootId: string): Promise<Entry[]>
}
