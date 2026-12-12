import { SKIP, visit } from 'unist-util-visit'

export function rehypeTableWrapper() {
  return (tree) => {
    visit(tree, 'element', (node, index, parent) => {
      if (node.tagName !== 'table' || !parent || typeof index !== 'number') {
        return
      }
      if (parent.type === 'element' && parent.properties?.className?.includes('table-wrapper')) {
        return
      }

      parent.children[index] = {
        type: 'element',
        tagName: 'div',
        properties: {
          className: ['table-wrapper'],
        },
        children: [node],
      }

      return SKIP
    })
  }
}
