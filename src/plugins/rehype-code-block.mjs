import { SKIP, visit } from 'unist-util-visit'

const HIDDEN_LANGS = new Set(['text', 'plaintext', 'txt', ''])

export function rehypeCodeBlock() {
  return (tree) => {
    visit(tree, 'element', (node, index, parent) => {
      if (node.tagName !== 'pre' || node.children?.[0]?.tagName !== 'code' || !parent) {
        return
      }

      if (node._wrappedCodeBlock) {
        return
      }

      node._wrappedCodeBlock = true

      const rawLang = String(node.properties?.dataLanguage ?? node.properties?.['data-language'] ?? '').trim().toLowerCase()
      const children = []

      if (!HIDDEN_LANGS.has(rawLang)) {
        children.push({
          type: 'element',
          tagName: 'span',
          properties: {
            'className': ['code-lang'],
            'aria-hidden': 'true',
          },
          children: [
            { type: 'text', value: rawLang },
          ],
        })
      }

      children.push(node)

      parent.children[index] = {
        type: 'element',
        tagName: 'div',
        properties: {
          className: ['code-block-wrapper'],
        },
        children,
      }

      return SKIP
    })
  }
}
