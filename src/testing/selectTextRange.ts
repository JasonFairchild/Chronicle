/**
 * Selects text by character offset as a drag would: the editor focused first, since ProseMirror
 * ignores an unfocused editor's selection, then the `selectionchange` its view listens for fired.
 * Offsets count only text a person could select, skipping `contenteditable="false"` content such
 * as anchor mode's "Add wording…" placeholder.
 *
 * A caret at the start (`from` and `to` both 0) needs the editor focused beforehand: within 200ms
 * of a focus event, ProseMirror reads one as the browser resetting the selection and restores its
 * own (`prosemirror-view`'s `domobserver.ts`), and focusing it again fires no event.
 */
export function selectTextRange(
  editorEl: HTMLElement | SVGElement,
  from: number,
  to: number,
): void {
  editorEl.focus()
  const doc = editorEl.ownerDocument
  const walker = doc.createTreeWalker(editorEl, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      (node.parentElement as HTMLElement | null)?.closest('[contenteditable="false"]')
        ? NodeFilter.FILTER_SKIP
        : NodeFilter.FILTER_ACCEPT,
  })
  const textNodes: Text[] = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    textNodes.push(node as Text)
  }

  function locate(offset: number): { node: Text; offset: number } {
    let remaining = offset
    for (const node of textNodes) {
      if (remaining <= node.data.length) return { node, offset: remaining }
      remaining -= node.data.length
    }
    const last = textNodes[textNodes.length - 1]
    if (!last) throw new Error('Editor has no text to select')
    return { node: last, offset: last.data.length }
  }

  const start = locate(from)
  const end = locate(to)

  const range = doc.createRange()
  range.setStart(start.node, start.offset)
  range.setEnd(end.node, end.offset)

  const selection = doc.defaultView?.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)

  doc.dispatchEvent(new Event('selectionchange'))
}
