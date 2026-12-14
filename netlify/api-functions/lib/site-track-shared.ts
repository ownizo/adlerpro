// Turns a beacon from viagemgarantida.com (src/components/VisitTracker.astro in
// ownizo/viagem-garantida), guardemar.com (src/components/site-visit-counter.tsx in
// ownizo/guardemar_site), voyelis.com (src/components/VisitTracker.astro in
// ownizo/voyelis), pridefly.com (src/components/VisitTracker.astro in ownizo/pridefly) or
// billionpearl.com (assets/visit-tracker.js in ownizo/billionpearl) or
// staysutra.com (src/components/site-visit-counter.tsx in ownizo/staysutra) or
// disordia.com (src/components/visit-tracker.tsx in ownizo/disordia) into a public.site_visits row with site = the host.
//
// Same rules as the adlerrochefort.com counter (ownizo/adlerrochefort,
// netlify/functions/lib/site-visit.mjs): nothing personal is kept — no IP, no
// user-agent string. The user agent is only read to drop bots and classify the
// device; the country comes from Netlify's geolocation.

export const TRACKED_SITES = ['viagemgarantida.com', 'guardemar.com', 'voyelis.com', 'pridefly.com', 'billionpearl.com', 'staysutra.com', 'disordia.com'] as const

// Main language of each site (Guardemar is in British English, Viagem Garantida in Portuguese).
// Voyelis is multilingual: English at the root, /de, /fr and /es for the other languages.
// PrideFly has every language under a prefix (/pt, /en, /es, /fr, /de); the root is a language chooser (counted as English).
// BillionPearl is English at the root and Spanish under /es.
// Stay Sutra is in Spanish (with English alongside on the same pages, no language prefix).
// Disordia is in English only (US travellers).
const SITE_LANG: Record<TrackedSite, string> = { 'viagemgarantida.com': 'pt', 'guardemar.com': 'en', 'voyelis.com': 'en', 'pridefly.com': 'en', 'billionpearl.com': 'en', 'staysutra.com': 'es', 'disordia.com': 'en' }

export function langOf(site: TrackedSite, path: string) {
  if (site === 'voyelis.com') {
    const m = path.match(/^\/(de|fr|es)(\/|$)/)
    if (m) return m[1]
  }
  if (site === 'billionpearl.com' && /^\/es(\/|$)/.test(path)) return 'es'
  if (site === 'pridefly.com') {
    const m = path.match(/^\/(pt|en|es|fr|de)(\/|$)/)
    if (m) return m[1]
  }
  return SITE_LANG[site]
}
export type TrackedSite = (typeof TRACKED_SITES)[number]

const BOT_UA = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|python|curl|wget|httpclient|okhttp|java\/|go-http|axios|node-fetch|undici|phantom|puppeteer|playwright|selenium|preview|facebookexternalhit|whatsapp|telegram|semrush|ahrefs|mj12|petal|bytespider|yandex|baidu|gpt|claude|anthropic|perplexity|cohere|ccbot|scrapy|dataprovider|screenshot/i

const SEARCH = ['google.', 'bing.', 'duckduckgo.', 'yahoo.', 'ecosia.', 'qwant.', 'yandex.', 'baidu.', 'search.brave.']
const AI: Record<string, string> = {
  'chatgpt.com': 'chatgpt.com', 'chat.openai.com': 'chatgpt.com', 'openai.com': 'chatgpt.com', chatgpt: 'chatgpt.com',
  'perplexity.ai': 'perplexity', perplexity: 'perplexity',
  'gemini.google.com': 'gemini', gemini: 'gemini',
  'claude.ai': 'claude', claude: 'claude',
  'copilot.microsoft.com': 'copilot', 'copilot.com': 'copilot', copilot: 'copilot',
  'chat.deepseek.com': 'deepseek', 'chat.mistral.ai': 'mistral', 'grok.com': 'grok', 'meta.ai': 'meta-ai',
}
const SOCIAL = ['facebook.', 'instagram.', 'linkedin.', 'lnkd.in', 't.co', 'x.com', 'twitter.', 'pinterest.', 'youtube.', 'reddit.', 'whatsapp.']

export function isBot(userAgent: string) {
  if (!userAgent || userAgent.length < 20) return true
  return BOT_UA.test(userAgent)
}

export function deviceOf(userAgent = '') {
  if (/ipad|tablet/i.test(userAgent)) return 'tablet'
  if (/mobi|iphone|android/i.test(userAgent)) return 'mobile'
  return 'desktop'
}

export function hostOf(url: string) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '').replace(/^(m|l|lm)\./, '')
  } catch {
    return ''
  }
}

const has = (list: string[], host: string) => list.some((p) => host === p || host.startsWith(p) || host.includes('.' + p))

export function classify(pageUrl: string, referrer: string, site: string) {
  let params: URLSearchParams
  try {
    params = new URL(pageUrl).searchParams
  } catch {
    params = new URLSearchParams()
  }
  const refHost = hostOf(referrer)
  const internal = refHost === site
  const out = { referrer_host: internal ? null : refHost || null, is_landing: !internal, source: null as string | null, medium: null as string | null, campaign: null as string | null }
  if (internal) return out
  const utm = params.get('utm_source')
  if (utm) {
    out.source = utm.slice(0, 80)
    out.medium = (params.get('utm_medium') || '').slice(0, 80) || null
    const ai = AI[out.source.toLowerCase().replace(/^www\./, '')]
    if (ai && (!out.medium || out.medium === 'referral')) {
      out.source = ai
      out.medium = 'ai-assistant'
    }
    out.campaign = (params.get('utm_campaign') || '').slice(0, 120) || null
    return out
  }
  if (params.get('gclid') || params.get('gbraid') || params.get('wbraid')) return { ...out, source: 'google', medium: 'cpc' }
  if (!refHost) return { ...out, source: '(direct)', medium: '(none)' }
  if (AI[refHost]) return { ...out, source: AI[refHost], medium: 'ai-assistant' }
  if (has(SEARCH, refHost)) return { ...out, source: refHost.startsWith('search.') ? 'brave' : refHost.split('.')[0], medium: 'organic' }
  if (has(SOCIAL, refHost)) return { ...out, source: refHost, medium: 'social' }
  return { ...out, source: refHost, medium: 'referral' }
}

const clean = (v: unknown, n: number) => (typeof v === 'string' && v ? v.slice(0, n) : null)

export type TrackResult =
  | { kind: 'start'; row: Record<string, unknown> }
  | { kind: 'end'; site: TrackedSite; visitId: string; duration: number }
  | null

export function buildTrackedVisit(body: unknown, { userAgent, country }: { userAgent: string; country?: string }): TrackResult {
  if (!body || typeof body !== 'object') return null
  const b = body as Record<string, unknown>
  if (isBot(userAgent)) return null
  // Only the production hosts: deploy previews and copies of the site are not visits.
  const site = hostOf(String(b.url ?? '')) as TrackedSite
  if (!TRACKED_SITES.includes(site)) return null

  if (b.action === 'visit-end') {
    const visitId = clean(b.visitId, 80)
    const d = Number(b.durationSeconds)
    if (!visitId || !Number.isFinite(d) || d < 0) return null
    return { kind: 'end', site, visitId, duration: Math.min(Math.round(d), 7200) }
  }
  if (b.action !== 'visit-start') return null
  const visitId = clean(b.visitId, 80)
  const path = clean(b.path, 300)
  if (!visitId || !path || !path.startsWith('/')) return null
  const c = classify(String(b.url), typeof b.referrer === 'string' ? b.referrer : '', site)
  return {
    kind: 'start',
    row: {
      site,
      visit_id: visitId,
      session_id: clean(b.sessionId, 80),
      path,
      lang: langOf(site, path),
      is_landing: c.is_landing,
      referrer_host: c.referrer_host,
      source: c.source,
      medium: c.medium,
      campaign: c.campaign,
      country: /^[A-Z]{2}$/.test(country || '') ? country : null,
      device: deviceOf(userAgent),
    },
  }
}

// -----------------------------------------------------------------------------
// HelloSafe comparator (widget) events → public.site_widget_events.
// Sent by the travel pages of all the sites (adlerrochefort.com included) with
// action "widget-event". The widget's own payload carries no personal data; we
// keep a few known fields plus a small, flattened copy for later analysis.
// -----------------------------------------------------------------------------

export const WIDGET_SITES = ['adlerrochefort.com', ...TRACKED_SITES] as const
export type WidgetSite = (typeof WIDGET_SITES)[number]
export const WIDGET_EVENTS = ['quote_viewed', 'offer_clicked', 'sale_confirmed'] as const
export type WidgetEvent = (typeof WIDGET_EVENTS)[number]

// Keys that could carry personal data are never stored, whatever the widget sends.
const PERSONAL_KEY = /name|mail|phone|tel|address|birth|passport|iban|card|holder|traveller|traveler|user/i

const pick = (d: Record<string, unknown>, keys: string[]) => keys.map((k) => d[k]).find((v) => v !== undefined && v !== null && v !== '')
const num = (v: unknown) => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : Number(v)
  return Number.isFinite(n) ? n : null
}

export function sanitiseWidgetData(raw: unknown): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 30)) {
    if (PERSONAL_KEY.test(k) || k.length > 40) continue
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v
    else if (typeof v === 'boolean') out[k] = v
    else if (typeof v === 'string' && v.length <= 120 && !/@/.test(v)) out[k] = v
  }
  return out
}

export function langFromPath(site: WidgetSite, path: string): string | null {
  if (site === 'adlerrochefort.com') {
    const m = path.match(/^\/(en|de|es|fr|it|nl|pl|se|dk|il|zh)(\/|$)/)
    return m ? m[1] : 'pt'
  }
  return langOf(site, path)
}

export function buildWidgetEvent(body: unknown, { userAgent, country }: { userAgent: string; country?: string }): Record<string, unknown> | null {
  if (!body || typeof body !== 'object') return null
  const b = body as Record<string, unknown>
  if (b.action !== 'widget-event' || isBot(userAgent)) return null
  const site = hostOf(String(b.url ?? '')) as WidgetSite
  if (!(WIDGET_SITES as readonly string[]).includes(site)) return null
  const event = String(b.event ?? '') as WidgetEvent
  if (!(WIDGET_EVENTS as readonly string[]).includes(event)) return null
  const path = clean(b.path, 300)
  const data = sanitiseWidgetData(b.data)
  const priceRaw = num(pick(data, ['amount', 'price', 'value', 'total', 'premium']))
  const offers = num(pick(data, ['offersCount', 'offers_count', 'offers', 'nbOffers', 'count', 'results']))
  const pos = num(pick(data, ['position', 'rank', 'index']))
  const currency = pick(data, ['currency', 'currencyCode', 'currency_code'])
  const orderRef = event === 'sale_confirmed' ? pick(data, ['orderNumber', 'order_number', 'orderId', 'order_id', 'reference', 'saleId', 'sale_id', 'id']) : undefined
  return {
    site,
    event,
    visit_id: clean(b.visitId, 80),
    session_id: clean(b.sessionId, 80),
    path: path && path.startsWith('/') ? path : null,
    lang: path ? langFromPath(site, path) : null,
    country: /^[A-Z]{2}$/.test(country || '') ? country : null,
    device: deviceOf(userAgent),
    trip_type: clean(b.tripType, 40) ?? clean(pick(data, ['intent', 'tripType', 'trip_type', 'purpose']), 40),
    insurer: clean(pick(data, ['insurer', 'insurerName', 'insurer_name', 'provider', 'brand']), 80),
    price: priceRaw !== null && priceRaw >= 0 && priceRaw < 1_000_000 ? Math.round(priceRaw * 100) / 100 : null,
    currency: typeof currency === 'string' && /^[a-z]{3}$/i.test(currency) ? currency.toUpperCase() : null,
    offers_count: offers !== null && offers >= 0 && offers < 1000 ? Math.round(offers) : null,
    position: pos !== null && pos >= 0 && pos < 1000 ? Math.round(pos) : null,
    order_ref: orderRef !== undefined ? String(orderRef).slice(0, 80) : null,
    data,
  }
}
