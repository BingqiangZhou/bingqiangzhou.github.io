// Shared client-side UI helpers for sticky bars, ink-spine right rails,
// local read tracking, list-back context, and accessible drawer focus management.
import { getPageInfo, isPostPage } from '@/utils/page'

const READ_POSTS_KEY = 'read-posts-v1'
const MAX_READ_POSTS = 500
const LIST_BACK_KEY = 'list-back-state'

export interface ListBackState {
  to: string
  label: string
}

function getListBackLabel(pathname: string): string | null {
  const { isHome, isCollection, isTag, isSearch } = getPageInfo(pathname)
  if (isHome) {
    return '返回首页'
  }
  if (isCollection) {
    return '返回合集'
  }
  if (isTag) {
    return '返回标签'
  }
  if (isSearch) {
    return '返回搜索'
  }
  return null
}

export function readListBackState(): ListBackState | null {
  try {
    const raw = sessionStorage.getItem(LIST_BACK_KEY)
    if (!raw) {
      return null
    }
    return JSON.parse(raw) as ListBackState
  }
  catch {
    return null
  }
}

export function recordListBackNavigation(fromPathname: string, toPathname: string): void {
  try {
    const label = getListBackLabel(fromPathname)
    if (label && isPostPage(toPathname)) {
      sessionStorage.setItem(LIST_BACK_KEY, JSON.stringify({
        to: toPathname,
        label,
      }))
    }
    else {
      const existing = readListBackState()
      if (existing?.to === toPathname) {
        sessionStorage.removeItem(LIST_BACK_KEY)
      }
    }
  }
  catch {}
}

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
