import { onScopeDispose } from 'vue'

import { mediaRepository } from '@/repositories'

/**
 * The one place a stored media id meets an object URL. A URL lives only as long as the page, so
 * one reaching stored content would show as a broken image once the tab closes. Revokes every URL
 * it made when its component goes away.
 */
export function useMedia() {
  const urls = new Map<string, string>()

  /** Stores a file's bytes and returns the id the document will refer to. */
  async function store(file: Blob): Promise<string> {
    return mediaRepository.put(file)
  }

  async function urlFor(mediaRef: string): Promise<string | null> {
    const blob = await mediaRepository.get(mediaRef)
    if (!blob) return null

    // Checked after the read, with no await before the set, so two images of one id resolving
    // together share a URL rather than each minting one and orphaning the first.
    const existing = urls.get(mediaRef)
    if (existing) return existing

    const url = URL.createObjectURL(blob)
    urls.set(mediaRef, url)
    return url
  }

  /**
   * Fills in the `src` of every media image under `root` that lacks one.
   *
   * Reaching into the DOM rather than into the document is the point: a resolved `src` must not be
   * able to travel back into what gets saved.
   */
  async function applyTo(root: HTMLElement): Promise<void> {
    const images = root.querySelectorAll<HTMLImageElement>('img[data-media-ref]:not([src])')

    await Promise.all(
      [...images].map(async (image) => {
        const mediaRef = image.dataset.mediaRef
        if (!mediaRef) return

        const url = await urlFor(mediaRef)
        // An id whose blob is gone stays visibly unresolved rather than silently blank.
        if (url) image.src = url
        else image.alt = image.alt || 'Attachment is no longer available'
      }),
    )
  }

  onScopeDispose(() => {
    for (const url of urls.values()) URL.revokeObjectURL(url)
  })

  return { store, applyTo }
}
