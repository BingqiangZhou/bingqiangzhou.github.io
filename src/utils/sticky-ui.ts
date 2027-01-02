// Shared client-side UI helpers for ink-spine side rails and accessible dialog focus management.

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
