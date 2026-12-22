import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dayRange, lisbonDate, sourceLabel, summarise, type SiteVisitRow } from './site-visits.ts'

const now = new Date('2026-10-18T17:00:00Z')
const row = (p: Partial<SiteVisitRow>): SiteVisitRow => ({
  created_at: '2026-10-18T10:00:00Z', visit_id: Math.random().toString(), session_id: 's1', path: '/en/', lang: 'en',
  is_landing: false, source: null, medium: null, country: 'PT', device: 'mobile', duration_seconds: null, ...p,
})

test('days are Lisbon calendar days', () => {
  assert.equal(lisbonDate('2026-10-17T23:30:00Z'), '2026-10-18')
  assert.deepEqual(dayRange(3, now), ['2026-10-16', '2026-10-17', '2026-10-18'])
})

test('summary counts page views, sessions, sources and leads per day', () => {
  const rows = [
    row({ is_landing: true, source: 'google', medium: 'organic' }),
    row({ path: '/en/international-health-insurance/' }),
    row({ session_id: 's2', is_landing: true, source: 'chatgpt.com', medium: 'ai-assistant', country: 'DE', created_at: '2026-10-17T09:00:00Z' }),
  ]
  const s = summarise(rows, ['2026-10-18T08:00:00Z'], 3, now)
  const today = s.days.at(-1)!
  assert.equal(today.pageViews, 2)
  assert.equal(today.visits, 1)
  assert.equal(today.fromGoogle, 1)
  assert.equal(today.leads, 1)
  assert.equal(s.days[1].fromAi, 1)
  assert.equal(s.totals.visits, 2)
  assert.equal(s.pages[0].path, '/en/')
  assert.equal(sourceLabel('google', 'organic'), 'Search · Google')
})

test('focus day keeps the daily table but narrows every other figure', () => {
  const rows = [
    row({ is_landing: true, source: 'google', medium: 'organic' }),
    row({ session_id: 's2', is_landing: true, source: 'chatgpt.com', medium: 'ai-assistant', country: 'DE', path: '/de/', created_at: '2026-10-17T09:00:00Z' }),
  ]
  const s = summarise(rows, ['2026-10-17T08:00:00Z', '2026-10-18T08:00:00Z'], 3, now, '2026-10-17')
  assert.equal(s.focusDay, '2026-10-17')
  assert.equal(s.days.length, 3)
  assert.equal(s.days.at(-1)!.pageViews, 1)
  assert.equal(s.totals.visits, 1)
  assert.equal(s.totals.leads, 1)
  assert.deepEqual(s.countries.map((c) => c.country), ['DE'])
  assert.equal(s.pages[0].path, '/de/')
  // a day outside the period is ignored
  assert.equal(summarise(rows, [], 3, now, '2026-01-01').focusDay, undefined)
})

test('ChatGPT links without utm_medium still count as AI', () => {
  const rows = [
    row({ is_landing: true, source: 'chatgpt.com', medium: null }),
    row({ session_id: 's2', is_landing: true, source: 'perplexity.ai', medium: 'referral' }),
    row({ session_id: 's3', is_landing: true, source: 'chatgpt.com', medium: 'cpc' }),
    row({ session_id: 's4', is_landing: true, source: 'newsletter', medium: null }),
  ]
  const s = summarise(rows, [], 1, now)
  assert.equal(s.days[0].fromAi, 2)
  assert.equal(sourceLabel('chatgpt.com', null), 'AI assistant · chatgpt.com')
})

test('summary carries the site and only Adler & Rochefort has leads', () => {
  const s = summarise([row({ is_landing: true, source: 'google', medium: 'organic' })], [], 3, now, undefined, 'viagemgarantida.com')
  assert.equal(s.site, 'viagemgarantida.com')
  assert.equal(s.hasLeads, false)
  assert.equal(summarise([], [], 3, now).hasLeads, true)
})

import { summariseComparator, type WidgetEventRow } from './site-visits.ts'

test('comparator funnel counts quotes, clicks and sales, revenue per currency and attributes the source', () => {
  const visits = [
    row({ visit_id: 'land', session_id: 's9', is_landing: true, source: 'google', medium: 'organic' }),
    row({ visit_id: 'cmp', session_id: 's9', path: '/compare' }),
    row({ visit_id: 'anon', session_id: null, is_landing: true, source: 'chatgpt.com', medium: 'ai-assistant' }),
  ]
  const ev = (p: Partial<WidgetEventRow>): WidgetEventRow => ({ created_at: '2026-10-18T10:05:00Z', event: 'quote_viewed', visit_id: 'cmp', session_id: 's9', path: '/compare', country: 'PT', trip_type: 'leisure', insurer: null, price: null, currency: null, ...p })
  const c = summariseComparator([
    ev({}),
    ev({ event: 'offer_clicked', insurer: 'Chapka', price: 30 }),
    ev({ event: 'sale_confirmed', insurer: 'Chapka', price: '30.50', currency: 'EUR' }),
    ev({ visit_id: 'anon', session_id: null, trip_type: 'annual' }),
    ev({ visit_id: 'other', session_id: null }),
  ], visits)
  assert.equal(c.totals.quotes, 3)
  assert.equal(c.totals.clicks, 1)
  assert.equal(c.totals.sales, 1)
  assert.deepEqual(c.totals.revenue, [{ currency: 'EUR', amount: 30.5 }])
  assert.equal(c.insurers[0].label, 'Chapka')
  assert.equal(c.sources.find((s) => s.label.startsWith('Search'))?.sales, 1)
  assert.equal(c.sources.find((s) => s.label.startsWith('AI'))?.quotes, 1)
  assert.equal(c.sources.find((s) => s.label.startsWith('Not attributable'))?.quotes, 1)
  assert.equal(c.tripTypes[0].label, 'Leisure')
})

test('Viator clicks are grouped by city and origin, and never mixed with the insurance comparator', () => {
  const ev = (destination: string, origin: string, session_id: string): WidgetEventRow => ({ created_at: '2026-10-18T10:05:00Z', event: 'experience_clicked', visit_id: 'v', session_id, path: '/experiences/X', country: 'GB', trip_type: null, insurer: null, price: null, currency: null, data: { destination, origin } })
  const s = summarise([row({})], [], 3, now, undefined, 'disordia.com', [ev('Lisbon', 'lisbon-food', 'a'), ev('Lisbon', 'catalogue', 'a'), ev('Kuta', 'bali-surf', 'b')])
  assert.equal(s.experiences.clicks, 3)
  assert.equal(s.experiences.visits, 2)
  assert.deepEqual(s.experiences.destinations, [{ label: 'Lisbon', clicks: 2 }, { label: 'Kuta', clicks: 1 }])
  assert.ok(s.experiences.origins.some((o) => o.label === 'General catalogue'))
  assert.equal(s.days.at(-1)!.experiences, 3)
  assert.deepEqual(s.comparator.tripTypes, [])
  assert.equal(s.comparator.totals.quotes, 0)
})
