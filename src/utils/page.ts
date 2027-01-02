import { base } from '@/config'

// Determine if the path matches a specific page type
function matchPageType(path: string, prefix: string = '') {
  // Remove base path if configured
  const pathWithoutBase = base && path.startsWith(base)
    ? path.slice(base.length)
    : path

  // Remove leading and trailing slashes from the path
  const normalizedPath = pathWithoutBase.replace(/^\/|\/$/g, '')

  // Homepage check: matches root path ('')
  if (prefix === '') {
    return normalizedPath === ''
  }

  // Ensure strict segment boundary matching to prevent partial matches
  const startsWithSegment = (target: string, segment: string) =>
    target === segment || target.startsWith(`${segment}/`)

  return startsWithSegment(normalizedPath, prefix)
}

export function isHomePage(path: string) {
  return matchPageType(path)
}

export function isPostPage(path: string) {
  return matchPageType(path, 'posts')
}

export function isAboutPage(path: string) {
  return matchPageType(path, 'about')
}

export function isSearchPage(path: string) {
  return matchPageType(path, 'search')
}

export function isCollectionPage(path: string) {
  return matchPageType(path, 'collections')
}

export function isCollectionDetailPage(path: string) {
  const pathWithoutBase = base && path.startsWith(base)
    ? path.slice(base.length)
    : path
  const normalizedPath = pathWithoutBase.replace(/^\/|\/$/g, '')
  return normalizedPath.startsWith('collections/') && normalizedPath.length > 'collections/'.length
}

// Prefix a site-root path (e.g. '/rss.xml') with the configured base
export function withBase(path: string): string {
  return base
    ? `${base}${path}`
    : path
}

// All tags route into the unified /search/?tag=<tag> experience.
export function getTagHref(tag: string): string {
  return withBase(`/search/?tag=${encodeURIComponent(tag)}`)
}

// Returns page context with page types
export function getPageInfo(path: string) {
  return {
    isHome: isHomePage(path),
    isPost: isPostPage(path),
    isAbout: isAboutPage(path),
    isSearch: isSearchPage(path),
    isCollection: isCollectionPage(path),
    isCollectionDetail: isCollectionDetailPage(path),
  }
}
