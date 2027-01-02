// Adapted from dsh@dsh-v0.2.2-rc.2 (T6-A Task 5)
/** Composition lifetime for local keyboard handlers, including a late closing keydown. */

/**
 * Observe composition until its closing key is released or consumed.
 * @param document - document whose input events belong to the caller.
 * @returns an event guard and a disposer for all listeners.
 */
export function observeComposition(document: Document): {
  guards(event: KeyboardEvent): boolean
  dispose(): void
} {
  let composing = false
  let ended = false
  let closingEnterSeen = false
  const start = (): void => { composing = true; closingEnterSeen = false }
  const end = (): void => {
    composing = false
    ended = !closingEnterSeen
    closingEnterSeen = false
  }
  const release = (): void => { ended = false; closingEnterSeen = false }
  const blur = (): void => { composing = false; release() }
  document.addEventListener('compositionstart', start, true)
  document.addEventListener('compositionend', end, true)
  document.addEventListener('keyup', release, true)
  document.defaultView?.addEventListener('blur', blur)
  return {
    guards: (event) => {
      // oxlint-disable-next-line typescript/no-deprecated -- IME 229 covers engines without isComposing.
      const processKey = event.keyCode === 229
      const guarded = composing || ended || event.isComposing || processKey
      // Fcitx can consume the closing Enter keyup. Chromium already delivered
      // its keydown as Process, so the next ordinary Enter is a fresh press.
      closingEnterSeen = composing && processKey && event.key === 'Process'
        && (event.code === 'Enter' || event.code === 'NumpadEnter')
      ended = false
      return guarded
    },
    dispose: () => {
      document.removeEventListener('compositionstart', start, true)
      document.removeEventListener('compositionend', end, true)
      document.removeEventListener('keyup', release, true)
      document.defaultView?.removeEventListener('blur', blur)
    },
  }
}
