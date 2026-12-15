/*
 * The portals whose login the extension can hand to the ERP. A cookie of any other site is never read.
 * loginHost + loginCookies: the portal's own login (without one the robot lands on the login page).
 * loginStorage (Nykaa, 2026-12-14): the login is in an open tab's localStorage (item `key`, JSON with `field`), not in
 * a cookie - no cookie is read at all (noCookies), so a personal nykaa.com shopping login never leaves this browser.
 */
const PORTALS = {
  myntra: {
    label: 'Myntra Partner Portal',
    home: 'https://partners.myntrainfo.com/',
    domains: ['myntra.com', 'myntrainfo.com'],
    loginHost: 'partnersapi.myntrainfo.com',
    loginCookies: ['session', 'erp.at'],
    storageTabs: 'https://partners.myntrainfo.com/*',
  },
  // D2C invoice PDFs (2026-12-09): POST_FG's own Uniware user (Google sign-in); only this exact host's cookies
  uniware: {
    label: 'Uniware',
    home: 'https://pep.unicommerce.com/',
    domains: ['pep.unicommerce.com'],
    exactHost: 'pep.unicommerce.com',
    loginHost: 'pep.unicommerce.com',
    loginCookies: ['JSESSIONID'],
    storageTabs: null,
  },
  // the B2B in-transit robot (2026-12-14): the team's shared seller login; local + session storage of a logged-in tab
  nykaa: {
    label: 'Nykaa seller portal',
    home: 'https://seller.nykaa.com/',
    domains: [],
    noCookies: true,
    storageTabs: 'https://seller.nykaa.com/*',
    loginStorage: { key: 'user', field: 'token' },
    readSession: true,
    // the CAPTCHA's own state is never carried over
    dropKeys: /^(_grecaptcha|rc::)/,
  },
}

const isLoggedIn = (portal, cookies) =>
  cookies.some((c) => c.domain.replace(/^\./, '') === portal.loginHost && portal.loginCookies.includes(c.name))

/** A login kept in localStorage: item `key` is JSON with a non-empty string `field`. */
const storageLoggedIn = (portal, local) => {
  const item = local.find((i) => i.name === portal.loginStorage.key)
  if (!item) return false
  try {
    const v = JSON.parse(item.value)[portal.loginStorage.field]
    return typeof v === 'string' && v.trim() !== ''
  } catch {
    return false
  }
}
