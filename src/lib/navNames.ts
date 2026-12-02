import { NAV_GROUPS, type NavGroup } from '../constants/pages'

/*
 * Page names (2026-12-02, user: "if I change the names tomorrow I need them in the roles section also"): the backend's
 * page list (GET /auth/me pages) is the ONE place for names; the sidebar shows those, its own labels are a fallback.
 */

/** NAV_GROUPS with the backend's names (group rows and their pages). */
export const namedNavGroups = (pageLabel: (path: string, fallback: string) => string, groups: NavGroup[] = NAV_GROUPS): NavGroup[] =>
  groups.map((g) => ({ ...g, label: pageLabel(g.key, g.label), items: g.items.map((it) => ({ ...it, label: pageLabel(it.path, it.label) })) }))

/** Sidebar pages the backend's page list does not have (hidden for everyone): their names, for a developer warning. */
export const missingNavPages = (knownSlugs: Iterable<string>, groups: NavGroup[] = NAV_GROUPS): string[] => {
  const known = new Set(knownSlugs)
  return groups
    .flatMap((g) => (g.items.length ? g.items.map((it) => ({ path: it.path, label: it.label })) : [{ path: g.key, label: g.label }]))
    .filter((p) => !known.has(p.path))
    .map((p) => p.label)
}
