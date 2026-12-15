/*
 * Reads a portal's login (its cookies, and the localStorage of an open portal tab) when the ERP page asks through
 * bridge.js, after the person confirmed it there. Only messages of this extension's own scripts arrive here.
 */
importScripts('portals.js')

const MAX_STORAGE_VALUE = 100_000

const portalCookies = async (portal) => {
  const all = (await Promise.all(portal.domains.map((domain) => chrome.cookies.getAll({ domain })))).flat()
  const seen = new Set()
  return all
    // a portal with exactHost: only cookies of that host itself (never a parent or sibling domain)
    .filter((c) => !portal.exactHost || c.domain.replace(/^\./, '') === portal.exactHost)
    .filter((c) => {
      const k = `${c.name}|${c.domain}|${c.path}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
    .map(({ name, value, domain, path, expirationDate, httpOnly, secure, sameSite }) => ({ name, value, domain, path, expirationDate, httpOnly, secure, sameSite }))
}

/** The localStorage of an open portal tab (none open: nothing; the cookies alone are the login). */
const portalStorage = async (portal) => {
  if (!portal.storageTabs) return []
  try {
    const [tab] = await chrome.tabs.query({ url: portal.storageTabs })
    if (!tab?.id) return []
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (max) => Object.keys(localStorage).map((name) => ({ name, value: localStorage.getItem(name) ?? '' })).filter((i) => i.value.length <= max),
      args: [MAX_STORAGE_VALUE],
    })
    return res?.result ?? []
  } catch {
    return []
  }
}

/**
 * A storage-login portal (Nykaa): the local + session storage of the first open tab that holds a login, read in one
 * script. { tabs: 0 } none open; { read: 0 } every tab failed (asleep); { local, session } of a logged-in tab, or
 * { loggedOut: true } when tabs were read but none is logged in.
 */
const tabStorage = async (portal) => {
  const tabs = await chrome.tabs.query({ url: portal.storageTabs })
  if (!tabs.length) return { tabs: 0 }
  let read = 0
  for (const tab of tabs) {
    if (!tab.id) continue
    try {
      const [res] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: (max, session) => {
          const all = (store) => Object.keys(store).map((name) => ({ name, value: store.getItem(name) ?? '' })).filter((i) => i.value.length <= max)
          return { local: all(localStorage), session: session ? all(sessionStorage) : [] }
        },
        args: [MAX_STORAGE_VALUE, !!portal.readSession],
      })
      if (!res?.result) continue
      read++
      const drop = (items) => items.filter((i) => !(portal.dropKeys && portal.dropKeys.test(i.name)))
      const local = drop(res.result.local)
      if (storageLoggedIn(portal, local)) return { local, session: drop(res.result.session) }
    } catch {
      // a sleeping or closing tab: try the next one
    }
  }
  return read ? { loggedOut: true } : { read: 0 }
}

const storageProblem = (portal, got) => {
  if (got.tabs === 0) return `Open ${portal.home.replace(/^https:\/\/|\/$/g, '')} in this Chrome and log in with the shared team login, then press Connect Nykaa again.`
  if (got.read === 0) return `Reload the ${portal.home.replace(/^https:\/\/|\/$/g, '')} tab (Chrome may have put it to sleep), then press Connect Nykaa again.`
  if (got.loggedOut) return `The ${portal.home.replace(/^https:\/\/|\/$/g, '')} tab is not logged in: log in there, then press Connect Nykaa again.`
  return null
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return false
  const portal = PORTALS[msg?.portal]
  if (!portal) return false
  if (msg.type === 'status') {
    if (portal.loginStorage) {
      tabStorage(portal).then((got) => reply({ loggedIn: !!got.local }), (err) => reply({ error: String(err?.message ?? err) }))
      return true
    }
    portalCookies(portal).then((cookies) => reply({ loggedIn: isLoggedIn(portal, cookies) }), (err) => reply({ error: String(err?.message ?? err) }))
    return true
  }
  if (msg.type === 'login') {
    ;(async () => {
      if (portal.loginStorage) {
        const got = await tabStorage(portal)
        const problem = storageProblem(portal, got)
        if (problem) return { error: problem }
        // no cookie at all (portal.noCookies): the login is the tab's storage
        return { cookies: [], localStorage: got.local, sessionStorage: got.session }
      }
      const cookies = await portalCookies(portal)
      if (!isLoggedIn(portal, cookies)) return { error: `not logged in to the ${portal.label} in this browser: log in at ${portal.home} first` }
      return { cookies, localStorage: await portalStorage(portal) }
    })().then(reply, (err) => reply({ error: String(err?.message ?? err) }))
    return true
  }
  return false
})
