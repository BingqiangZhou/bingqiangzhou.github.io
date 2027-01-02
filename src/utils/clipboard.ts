/**
 * Copy plain text to the system clipboard with a textarea fallback for
 * non-HTTPS local preview environments (e.g. LAN IP mobile testing).
 */
export async function copyText(text: string): Promise<boolean> {
  if (!text) {
    return false
  }

  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    }
    catch {
      // Fall through to legacy textarea fallback below
    }
  }

  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()

  try {
    const legacyCopy = (document as unknown as Record<string, unknown>).execCommand
    if (typeof legacyCopy === 'function') {
      return Boolean(legacyCopy.call(document, 'copy'))
    }
    return false
  }
  catch {
    return false
  }
  finally {
    textarea.remove()
  }
}
