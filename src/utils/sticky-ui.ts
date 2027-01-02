// Shared client-side UI helpers for sticky bars, ink-spine right rails,
// local read tracking, and accessible drawer focus management.
const READ_POSTS_KEY = 'read-posts-v1'
const MAX_READ_POSTS = 500

/**
 * Directional rolling text slot for sticky top bars.
 * `scrollDir === 'down'` pushes incoming content up from below; `'up'` pushes down from above.
 */
export function rollSlotItem(
  slotEl: HTMLElement | null,
  key: string,
  contentNode: HTMLElement,
  scrollDir: 'down' | 'up',
): boolean {
  if (!slotEl) {
    return false
  }

  const existing = Array.from(slotEl.querySelectorAll<HTMLElement>('.art-slot-item'))
  const current = existing.pop() ?? null
  if (current && current.dataset.slotKey === key) {
    return false
  }
  for (const stale of existing) {
    stale.remove()
  }

  const incoming = document.createElement('div')
  incoming.className = 'art-slot-item'
  incoming.dataset.slotKey = key
  incoming.appendChild(contentNode)

  if (document.documentElement.classList.contains('reduce-motion')) {
    slotEl.replaceChildren(incoming)
    return true
  }

  incoming.classList.add(scrollDir === 'down'
    ? 'tl-anim-in-up'
    : 'tl-anim-in-down')

  if (current) {
    current.classList.remove('tl-anim-in-up', 'tl-anim-in-down')
    current.classList.add(scrollDir === 'down'
      ? 'tl-anim-out-up'
      : 'tl-anim-out-down')

    let removed = false
    const removeCurrent = () => {
      if (!removed) {
        removed = true
        current.remove()
      }
    }
    current.addEventListener('animationend', removeCurrent, { once: true })
    window.setTimeout(removeCurrent, 300)
  }

  slotEl.appendChild(incoming)
  return true
}

/**
 * Binary search for the last element in vertically sorted DOM order whose
 * `getBoundingClientRect().top <= threshold`. Returns -1 if none qualify.
 */
export function findLastPassedIndex(elements: readonly HTMLElement[], threshold: number): number {
  let lo = 0
  let hi = elements.length - 1
  let ans = -1

  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (elements[mid].getBoundingClientRect().top <= threshold) {
      ans = mid
      lo = mid + 1
    }
    else {
      hi = mid - 1
    }
  }

  return ans
}

/**
 * Gently keep an active item visible inside a scrollable side rail without
 * affecting outer viewport scroll.
 */
export function keepElementInScrollView(
  container: HTMLElement | null,
  target: HTMLElement | null,
  pad = 28,
): void {
  if (!container || !target) {
    return
  }
  const containerRect = container.getBoundingClientRect()
  const targetRect = target.getBoundingClientRect()
  const behavior: ScrollBehavior = document.documentElement.classList.contains('reduce-motion')
    ? 'auto'
    : 'smooth'

  if (targetRect.top < containerRect.top + pad) {
    container.scrollTo({
      top: Math.max(0, container.scrollTop - (containerRect.top + pad - targetRect.top)),
      behavior,
    })
  }
  else if (targetRect.bottom > containerRect.bottom - pad) {
    container.scrollTo({
      top: container.scrollTop + (targetRect.bottom - (containerRect.bottom - pad)),
      behavior,
    })
  }
}

/**
 * Instantly center `target` vertically inside `container` using `scrollTop`
 * directly (avoids `scrollIntoView` side effects on ancestor scroll containers).
 */
export function centerElementInScrollContainer(
  container: HTMLElement | null,
  target: HTMLElement | null,
): void {
  if (!container || !target) {
    return
  }
  const containerRect = container.getBoundingClientRect()
  const targetRect = target.getBoundingClientRect()
  const offsetTop = targetRect.top - containerRect.top + container.scrollTop
  const nextTop = offsetTop - (container.clientHeight - targetRect.height) / 2
  container.scrollTop = Math.max(0, nextTop)
}

export function loadReadPostSet(): Set<string> {
  try {
    const raw = localStorage.getItem(READ_POSTS_KEY)
    const parsed = raw
      ? JSON.parse(raw)
      : []
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((item): item is string => typeof item === 'string'))
    }
  }
  catch {}
  return new Set()
}

export function saveReadPostSet(set: Set<string>): void {
  try {
    const arr = Array.from(set)
    if (arr.length > MAX_READ_POSTS) {
      arr.splice(0, arr.length - MAX_READ_POSTS)
    }
    localStorage.setItem(READ_POSTS_KEY, JSON.stringify(arr))
  }
  catch {}
}

export function recordReadPost(slug: string): void {
  if (!slug) {
    return
  }
  const set = loadReadPostSet()
  set.delete(slug)
  set.add(slug)
  saveReadPostSet(set)
}

// Long-form reading position persistence (LRU-capped to keep localStorage tiny)
const READING_POS_KEY = 'reading-pos-v1'
const MAX_READING_POS = 30

export interface SavedReadingPosition {
  ratio: number
  headingId?: string
  headingText?: string
  ts: number
}

function loadReadingPositionMap(): Record<string, SavedReadingPosition> {
  try {
    const raw = localStorage.getItem(READING_POS_KEY)
    const parsed = raw
      ? JSON.parse(raw)
      : null
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, SavedReadingPosition>
    }
  }
  catch {}
  return {}
}

function saveReadingPositionMap(map: Record<string, SavedReadingPosition>): void {
  try {
    const entries = Object.entries(map)
    if (entries.length > MAX_READING_POS) {
      entries.sort((a, b) => (b[1]?.ts ?? 0) - (a[1]?.ts ?? 0))
      const trimmed = Object.fromEntries(entries.slice(0, MAX_READING_POS))
      localStorage.setItem(READING_POS_KEY, JSON.stringify(trimmed))
      return
    }
    localStorage.setItem(READING_POS_KEY, JSON.stringify(map))
  }
  catch {}
}

export function loadReadingPosition(slug: string): SavedReadingPosition | null {
  if (!slug) {
    return null
  }
  const map = loadReadingPositionMap()
  const entry = map[slug]
  return entry && typeof entry.ratio === 'number'
    ? entry
    : null
}

export function saveReadingPosition(slug: string, pos: Omit<SavedReadingPosition, 'ts'>): void {
  if (!slug) {
    return
  }
  const map = loadReadingPositionMap()
  map[slug] = {
    ...pos,
    ts: Date.now(),
  }
  saveReadingPositionMap(map)
}

export function clearReadingPosition(slug: string): void {
  if (!slug) {
    return
  }
  const map = loadReadingPositionMap()
  if (slug in map) {
    delete map[slug]
    saveReadingPositionMap(map)
  }
}

/**
 * Move keyboard focus onto the opened dialog container without jumping scroll
 * or painting a focus ring on the first inner button for pointer users.
 */
export function focusDialogPanel(panel: HTMLElement | null): void {
  if (!panel) {
    return
  }
  if (!panel.hasAttribute('tabindex')) {
    panel.tabIndex = -1
  }
  panel.focus({ preventScroll: true })
}

/**
 * Restore focus back to the trigger button when a modal dialog/drawer closes.
 */
export function restoreDialogFocus(trigger: HTMLElement | null): void {
  if (trigger?.isConnected) {
    trigger.focus({ preventScroll: true })
  }
}
