import { visit } from 'unist-util-visit'

/**
 * Open external links in a new tab, leaving links pointing at this site's own
 * origin alone so same-site navigation stays in the current tab.
 */
export function rehypeExternalLinks(options = {}) {
  const siteOrigin = options.site
    ? new URL(options.site).origin
    : null

  return (tree) => {
    visit(tree, 'element', (node) => {
      if (node.tagName !== 'a' || !node.properties?.href)
        return
      const href = node.properties.href
      if (!/^(?:https?:|\/\/)/.test(href))
        return
      if (siteOrigin) {
        try {
          if (new URL(href, siteOrigin).origin === siteOrigin)
            return
        }
        catch {
          // Unparseable href — treat as external (previous behavior)
        }
      }
      node.properties.target = '_blank'
      node.properties.rel = ['noopener', 'noreferrer']
    })
  }
}
