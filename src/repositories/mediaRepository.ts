/**
 * Blob storage for the bytes an entry's document points at, kept out of the entry row: entries are
 * copied forward by every revision, so inlining a photo would duplicate megabytes per edit.
 */
export interface MediaRepository {
  /** Stores the bytes and returns the id the document will refer to. */
  put(blob: Blob): Promise<string>
  get(id: string): Promise<Blob | null>
}
