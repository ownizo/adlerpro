// "Visitas do site" — aggregation of public.site_visits, one site at a time.
//
// Rows are written by:
// - adlerrochefort.com: /api/metrics/track (ownizo/adlerrochefort, netlify/functions/metrics-track.mjs)
// - viagemgarantida.com, guardemar.com, voyelis.com, staysutra.com, disordia.com and voyavist.com: /api/site-track in this repo (netlify/api-functions/site-track.mts)
// One row per page view by a real browser, cookieless, no IP and no user-agent string.
// Pure functions here so they can be tested without Supabase.

export const SITES = ['adlerrochefort.com', 'viagemgarantida.com', 'guardemar.com', 'voyelis.com', 'staysutra.com', 'disordia.com', 'voyavist.com'] as const
export type SiteKey = (typeof SITES)[number]
export const isSiteKey = (v: unknown): v is SiteKey => typeof v === 'string' && (SITES as readonly string[]).includes(v)

export type SiteVisitRow = {
  created_at: string
  visit_id: string
  session_id: string | null
  path: string
  lang: string | null
  is_landing: boolean
  source: string | null
  medium: string | null
  country: string | null
  device: string | null
  duration_seconds: number | null
}

export type DayStat = { date: string; pageViews: number; visits: number; fromGoogle: number; fromAi: number; leads: number; quotes: number; sales: number; experiences: number }

// HelloSafe comparator (widget) events, from public.site_widget_events (written by /api/site-track).
export type WidgetEventRow = {
  created_at: string
  event: 'quote_viewed' | 'offer_clicked' | 'sale_confirmed' | 'experience_clicked'
  visit_id: string | null
  session_id: string | null
  path: string | null
  country: string | null
  trip_type: string | null
  insurer: string | null
  price: number | string | null
  currency: string | null
  data?: Record<string, unknown> | null
}

// Clicks through to book on Viator (event experience_clicked).
export type ExperiencesSummary = {
  clicks: number
  visits: number
  destinations: Array<{ label: string; clicks: number }>
  origins: Array<{ label: string; clicks: number }>
}

export type ComparatorSummary = {
  totals: { quotes: number; quoteVisits: number; clicks: number; sales: number; revenue: Array<{ currency: string; amount: number }> }
  tripTypes: Array<{ label: string; quotes: number; clicks: number; sales: number }>
  insurers: Array<{ label: string; clicks: number; sales: number }>
  sources: Array<{ label: string; quotes: number; sales: number }>
  pages: Array<{ path: string; quotes: number; sales: number }>
  sales: Array<{ created_at: string; insurer: string | null; price: number | null; currency: string | null; trip_type: string | null; path: string | null; country: string | null }>
}
export type SiteVisitsSummary = {
  days: DayStat[]
  totals: { pageViews: number; visits: number; leads: number; avgSeconds: number }
  sources: Array<{ label: string; visits: number }>
  pages: Array<{ path: string; views: number; landings: number }>
  countries: Array<{ country: string; visits: number }>
  languages: Array<{ lang: string; views: number }>
  devices: Array<{ device: string; views: number }>
  focusDay?: string
  site: SiteKey
  hasLeads: boolean
  comparator: ComparatorSummary
  experiences: ExperiencesSummary
}

const TZ = 'Europe/Lisbon'

export function lisbonDate(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  // en-CA gives YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

export function dayRange(days: number, now = new Date()): string[] {
  const out: string[] = []
  const today = lisbonDate(now)
  const base = new Date(`${today}T12:00:00Z`)
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(base.getTime() - i * 86400000)
    out.push(d.toISOString().slice(0, 10))
  }
  return out
}

// ChatGPT adds ?utm_source=chatgpt.com with no utm_medium, so until 22 Oct 2026
// those visits were stored with medium null. Recognise AI assistants by source too.
const AI_SOURCES = /^(www\.)?(chatgpt(\.com)?|chat\.openai\.com|openai\.com|perplexity(\.ai)?|gemini(\.google\.com)?|claude(\.ai)?|copilot(\.microsoft\.com|\.com)?|chat\.deepseek\.com|deepseek|chat\.mistral\.ai|mistral|grok(\.com)?|meta\.ai|meta-ai)$/i

export function isAiVisit(source: string | null, medium: string | null): boolean {
  if (medium === 'ai-assistant') return true
  return !!source && (!medium || medium === 'referral') && AI_SOURCES.test(source)
}

export function sourceLabel(source: string | null, medium: string | null): string {
  const s = source || '(direct)'
  const m = isAiVisit(source, medium) ? 'ai-assistant' : medium || '(none)'
  if (s === '(direct)') return 'Direct (no source)'
  if (m === 'organic') return `Search · ${s.charAt(0).toUpperCase()}${s.slice(1)}`
  if (m === 'ai-assistant') return `AI assistant · ${s}`
  if (m === 'cpc') return `Ads · ${s}`
  if (m === 'social') return `Social media · ${s}`
  if (m === 'referral') return `Other site · ${s}`
  return `${s} / ${m}`
}

function top<T>(map: Map<string, T>, score: (v: T) => number, n: number): Array<[string, T]> {
  return [...map.entries()].sort((a, b) => score(b[1]) - score(a[1])).slice(0, n)
}

/**
 * `focusDay` (YYYY-MM-DD, Lisbon) keeps the per-day table for the whole
 * period but restricts every other figure (totals, sources, pages,
 * countries, languages, devices) to that single day.
 */
export function summarise(rows: SiteVisitRow[], leadDates: string[], days: number, now = new Date(), focusDay?: string, site: SiteKey = 'adlerrochefort.com', events: WidgetEventRow[] = []): SiteVisitsSummary {
  const fullBase = summariseAll(rows, leadDates, days, now)
  addEventsPerDay(fullBase.days, events)
  const full = { ...fullBase, site, hasLeads: site === 'adlerrochefort.com', comparator: summariseComparator(events, rows), experiences: summariseExperiences(events) }
  if (!focusDay || !full.days.some((d) => d.date === focusDay)) return full
  const dayRows = rows.filter((r) => lisbonDate(r.created_at) === focusDay)
  const dayLeads = leadDates.filter((l) => lisbonDate(l) === focusDay)
  const dayEvents = events.filter((e) => lisbonDate(e.created_at) === focusDay)
  const focused = summariseAll(dayRows, dayLeads, days, now)
  // Attribution still looks at the whole period's page views (the landing may be on an earlier row).
  return { ...focused, days: full.days, focusDay, site, hasLeads: full.hasLeads, comparator: summariseComparator(dayEvents, rows), experiences: summariseExperiences(dayEvents) }
}

function addEventsPerDay(dayList: DayStat[], events: WidgetEventRow[]) {
  const byDate = new Map(dayList.map((d) => [d.date, d]))
  for (const e of events) {
    const d = byDate.get(lisbonDate(e.created_at))
    if (!d) continue
    if (e.event === 'quote_viewed') d.quotes++
    if (e.event === 'sale_confirmed') d.sales++
    if (e.event === 'experience_clicked') d.experiences++
  }
}

const TRIP_LABEL: Record<string, string> = {
  forTourism: 'Leisure', leisure: 'Leisure', lazer: 'Leisure', business: 'Business', trabalho: 'Business', cruise: 'Cruise', cruzeiro: 'Cruise',
  annual: 'Annual multi-trip', anual: 'Annual multi-trip', schengenArea: 'Schengen visa', schengen: 'Schengen visa',
  cancellation: 'Cancellation only', cancelamento: 'Cancellation only', studyInternship: 'Studies / internship', study: 'Studies / internship', estudos: 'Studies / internship',
  whv: 'Working holiday', 'working-holiday': 'Working holiday', digitalNomad: 'Digital nomad', nomad: 'Digital nomad', nomada: 'Digital nomad',
  expat: 'Expatriation', expatriacao: 'Expatriation', auPair: 'Au pair', 'au-pair': 'Au pair', humanitarian: 'Humanitarian', humanitaria: 'Humanitarian',
}
export const tripLabel = (t: string | null) => (t ? TRIP_LABEL[t] ?? t : 'Not stated')
const NOT_ATTRIBUTABLE = 'Not attributable (no cookie consent)'

/**
 * Funnel figures for the HelloSafe comparator. A comparison, click or sale is
 * attributed to the source of the visit it happened in: the page view itself
 * when it was the landing page, otherwise the landing page of the same session
 * (sessions exist only for visitors who accepted statistics cookies).
 */
export function summariseComparator(events: WidgetEventRow[], rows: SiteVisitRow[]): ComparatorSummary {
  const byVisit = new Map(rows.map((r) => [r.visit_id, r]))
  const landingBySession = new Map<string, string>()
  for (const r of rows) if (r.is_landing && r.session_id && !landingBySession.has(r.session_id)) landingBySession.set(r.session_id, sourceLabel(r.source, r.medium))
  const sourceOf = (e: WidgetEventRow) => {
    const v = e.visit_id ? byVisit.get(e.visit_id) : undefined
    if (v?.is_landing) return sourceLabel(v.source, v.medium)
    const sid = e.session_id || v?.session_id
    return (sid && landingBySession.get(sid)) || NOT_ATTRIBUTABLE
  }

  const quoteVisits = new Set<string>()
  const revenue = new Map<string, number>()
  const trips = new Map<string, { quotes: number; clicks: number; sales: number }>()
  const insurers = new Map<string, { clicks: number; sales: number }>()
  const sources = new Map<string, { quotes: number; sales: number }>()
  const pages = new Map<string, { quotes: number; sales: number }>()
  const sales: ComparatorSummary['sales'] = []
  let quotes = 0, clicks = 0, saleCount = 0

  for (const e of events) {
    if (e.event === 'experience_clicked') continue
    const trip = tripLabel(e.trip_type)
    const t = trips.get(trip) || { quotes: 0, clicks: 0, sales: 0 }
    const src = sourceOf(e)
    const s = sources.get(src) || { quotes: 0, sales: 0 }
    const path = e.path || '—'
    const p = pages.get(path) || { quotes: 0, sales: 0 }
    const price = e.price === null || e.price === undefined ? null : Number(e.price)
    if (e.event === 'quote_viewed') {
      quotes++; t.quotes++; s.quotes++; p.quotes++
      quoteVisits.add(e.session_id || e.visit_id || `${e.created_at}${path}`)
    } else if (e.event === 'offer_clicked') {
      clicks++; t.clicks++
      const ins = e.insurer || 'Not stated'
      const i = insurers.get(ins) || { clicks: 0, sales: 0 }
      i.clicks++; insurers.set(ins, i)
    } else if (e.event === 'sale_confirmed') {
      saleCount++; t.sales++; s.sales++; p.sales++
      const ins = e.insurer || 'Not stated'
      const i = insurers.get(ins) || { clicks: 0, sales: 0 }
      i.sales++; insurers.set(ins, i)
      if (price !== null && Number.isFinite(price) && e.currency) revenue.set(e.currency, (revenue.get(e.currency) || 0) + price)
      sales.push({ created_at: e.created_at, insurer: e.insurer, price: price !== null && Number.isFinite(price) ? price : null, currency: e.currency, trip_type: e.trip_type, path: e.path, country: e.country })
    }
    trips.set(trip, t); sources.set(src, s); pages.set(path, p)
  }
  const sortBy = <T,>(m: Map<string, T>, score: (v: T) => number) => [...m.entries()].sort((a, b) => score(b[1]) - score(a[1]))
  return {
    totals: {
      quotes, quoteVisits: quoteVisits.size, clicks, sales: saleCount,
      revenue: [...revenue.entries()].map(([currency, amount]) => ({ currency, amount: Math.round(amount * 100) / 100 })),
    },
    tripTypes: sortBy(trips, (v) => v.quotes * 1000 + v.sales).map(([label, v]) => ({ label, ...v })),
    insurers: sortBy(insurers, (v) => v.sales * 1000 + v.clicks).map(([label, v]) => ({ label, ...v })),
    sources: sortBy(sources, (v) => v.sales * 1000 + v.quotes).filter(([, v]) => v.quotes || v.sales).map(([label, v]) => ({ label, ...v })),
    pages: sortBy(pages, (v) => v.sales * 1000 + v.quotes).filter(([, v]) => v.quotes || v.sales).slice(0, 100).map(([path, v]) => ({ path, ...v })),
    sales: sales.reverse().slice(0, 50),
  }
}

const ORIGIN_LABEL: Record<string, string> = { catalogue: 'General catalogue' }

/** Viator clicks by destination (from the product link) and by the page or section of the site that led there. */
export function summariseExperiences(events: WidgetEventRow[]): ExperiencesSummary {
  const destinations = new Map<string, number>()
  const origins = new Map<string, number>()
  const visits = new Set<string>()
  let clicks = 0
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
  for (const e of events) {
    if (e.event !== 'experience_clicked') continue
    clicks++
    visits.add(e.session_id || e.visit_id || `${e.created_at}${e.path}`)
    const d = text(e.data?.destination) ?? 'Not stated'
    destinations.set(d, (destinations.get(d) || 0) + 1)
    const o = text(e.data?.origin) ?? 'catalogue'
    const label = ORIGIN_LABEL[o] ?? o
    origins.set(label, (origins.get(label) || 0) + 1)
  }
  const list = (m: Map<string, number>) => top(m, (v) => v, 100).map(([label, n]) => ({ label, clicks: n }))
  return { clicks, visits: visits.size, destinations: list(destinations), origins: list(origins) }
}

function summariseAll(rows: SiteVisitRow[], leadDates: string[], days: number, now: Date): Omit<SiteVisitsSummary, 'site' | 'hasLeads' | 'comparator' | 'experiences'> {
  const range = dayRange(days, now)
  const byDay = new Map(range.map((d) => [d, { date: d, pageViews: 0, visits: 0, fromGoogle: 0, fromAi: 0, leads: 0, quotes: 0, sales: 0, experiences: 0 }]))
  const sessionsByDay = new Map<string, Set<string>>()
  const allSessions = new Set<string>()
  const sources = new Map<string, number>()
  const pages = new Map<string, { views: number; landings: number }>()
  const countries = new Map<string, Set<string>>()
  const languages = new Map<string, number>()
  const devices = new Map<string, number>()
  let durSum = 0
  let durN = 0

  for (const r of rows) {
    const d = lisbonDate(r.created_at)
    const day = byDay.get(d)
    if (!day) continue
    const sid = r.session_id || r.visit_id
    day.pageViews++
    if (!sessionsByDay.has(d)) sessionsByDay.set(d, new Set())
    sessionsByDay.get(d)!.add(sid)
    allSessions.add(sid)
    if (r.is_landing) {
      if (r.source === 'google' && r.medium === 'organic') day.fromGoogle++
      if (isAiVisit(r.source, r.medium)) day.fromAi++
      const label = sourceLabel(r.source, r.medium)
      sources.set(label, (sources.get(label) || 0) + 1)
    }
    const p = pages.get(r.path) || { views: 0, landings: 0 }
    p.views++
    if (r.is_landing) p.landings++
    pages.set(r.path, p)
    const c = r.country || '—'
    if (!countries.has(c)) countries.set(c, new Set())
    countries.get(c)!.add(sid)
    const l = r.lang || 'pt'
    languages.set(l, (languages.get(l) || 0) + 1)
    const dv = r.device || 'desktop'
    devices.set(dv, (devices.get(dv) || 0) + 1)
    if (r.duration_seconds && r.duration_seconds > 0 && r.duration_seconds <= 3600) {
      durSum += r.duration_seconds
      durN++
    }
  }
  for (const [d, set] of sessionsByDay) {
    const day = byDay.get(d)
    if (day) day.visits = set.size
  }
  let leads = 0
  for (const ld of leadDates) {
    const day = byDay.get(lisbonDate(ld))
    if (day) { day.leads++; leads++ }
  }
  const dayList = range.map((d) => byDay.get(d)!)
  return {
    days: dayList,
    totals: {
      pageViews: dayList.reduce((a, d) => a + d.pageViews, 0),
      visits: allSessions.size,
      leads,
      avgSeconds: durN ? Math.round(durSum / durN) : 0,
    },
    sources: top(sources, (v) => v, 50).map(([label, visits]) => ({ label, visits })),
    pages: top(pages, (v) => v.views, 200).map(([path, v]) => ({ path, ...v })),
    countries: top(countries, (v) => v.size, 100).map(([country, v]) => ({ country, visits: v.size })),
    languages: top(languages, (v) => v, 30).map(([lang, views]) => ({ lang, views })),
    devices: top(devices, (v) => v, 3).map(([device, views]) => ({ device, views })),
  }
}
