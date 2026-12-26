import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildTrackedVisit, classify } from './site-track-shared.ts'

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'

test('viagemgarantida.com page view becomes a row tagged with the site', () => {
  const v = buildTrackedVisit({ action: 'visit-start', visitId: 'v1', sessionId: 's1', path: '/blog/x', url: 'https://viagemgarantida.com/blog/x?utm_source=chatgpt.com', referrer: '' }, { userAgent: UA, country: 'PT' })
  assert.equal(v?.kind, 'start')
  if (v?.kind !== 'start') return
  assert.equal(v.row.site, 'viagemgarantida.com')
  assert.equal(v.row.source, 'chatgpt.com')
  assert.equal(v.row.medium, 'ai-assistant')
  assert.equal(v.row.device, 'mobile')
  assert.equal(v.row.country, 'PT')
})

test('other hosts, previews and bots are ignored', () => {
  const base = { action: 'visit-start', visitId: 'v1', path: '/', referrer: '' }
  assert.equal(buildTrackedVisit({ ...base, url: 'https://adlerrochefort.com/' }, { userAgent: UA }), null)
  assert.equal(buildTrackedVisit({ ...base, url: 'https://deploy-preview-4--viagemgarantidaseguros.netlify.app/' }, { userAgent: UA }), null)
  assert.equal(buildTrackedVisit({ ...base, url: 'https://viagemgarantida.com/' }, { userAgent: 'Googlebot/2.1 (+http://www.google.com/bot.html)' }), null)
})

test('internal navigation is not a landing; google is organic', () => {
  assert.equal(classify('https://viagemgarantida.com/a', 'https://viagemgarantida.com/', 'viagemgarantida.com').is_landing, false)
  assert.deepEqual(
    { s: classify('https://viagemgarantida.com/', 'https://www.google.pt/', 'viagemgarantida.com').source, m: classify('https://viagemgarantida.com/', 'https://www.google.pt/', 'viagemgarantida.com').medium },
    { s: 'google', m: 'organic' }
  )
})

test('visit-end carries the duration', () => {
  const v = buildTrackedVisit({ action: 'visit-end', visitId: 'v1', durationSeconds: 42.4, url: 'https://viagemgarantida.com/' }, { userAgent: UA })
  assert.deepEqual(v, { kind: 'end', site: 'viagemgarantida.com', visitId: 'v1', duration: 42 })
})

test('guardemar.com is tracked as an English site', () => {
  const v = buildTrackedVisit({ action: 'visit-start', visitId: 'g1', path: '/home-watch-algarve/', url: 'https://guardemar.com/home-watch-algarve/', referrer: 'https://www.google.com/' }, { userAgent: UA, country: 'GB' })
  assert.equal(v?.kind, 'start')
  if (v?.kind !== 'start') return
  assert.equal(v.row.site, 'guardemar.com')
  assert.equal(v.row.lang, 'en')
  assert.equal(v.row.source, 'google')
})

test('voyelis.com takes the language from the path', () => {
  const de = buildTrackedVisit({ action: 'visit-start', visitId: 'y1', path: '/de/vergleich', url: 'https://voyelis.com/de/vergleich', referrer: '' }, { userAgent: UA, country: 'DE' })
  const en = buildTrackedVisit({ action: 'visit-start', visitId: 'y2', path: '/guides/travel-insurance-usa', url: 'https://voyelis.com/guides/travel-insurance-usa', referrer: '' }, { userAgent: UA, country: 'GB' })
  assert.equal(de?.kind, 'start')
  if (de?.kind !== 'start' || en?.kind !== 'start') return
  assert.equal(de.row.site, 'voyelis.com')
  assert.equal(de.row.lang, 'de')
  assert.equal(en.row.lang, 'en')
})

import { buildWidgetEvent, sanitiseWidgetData } from './site-track-shared.ts'

test('widget sale from voyelis.com becomes a widget event row', () => {
  const r = buildWidgetEvent({ action: 'widget-event', event: 'sale_confirmed', visitId: 'v1', path: '/de/vergleich', url: 'https://voyelis.com/de/vergleich', tripType: 'leisure', data: { amount: '42,50', currency: 'eur', orderNumber: 'HS-1', insurer: 'Chapka', email: 'a@b.c', travellerName: 'X' } }, { userAgent: UA, country: 'DE' })
  assert.ok(r)
  assert.equal(r!.site, 'voyelis.com')
  assert.equal(r!.lang, 'de')
  assert.equal(r!.price, 42.5)
  assert.equal(r!.currency, 'EUR')
  assert.equal(r!.order_ref, 'HS-1')
  assert.equal(r!.insurer, 'Chapka')
  assert.equal(r!.trip_type, 'leisure')
  assert.deepEqual(Object.keys(r!.data as object).sort(), ['amount', 'currency', 'insurer', 'orderNumber'])
})

test('adlerrochefort.com is accepted for widget events, with the language from the path', () => {
  const r = buildWidgetEvent({ action: 'widget-event', event: 'quote_viewed', path: '/pl/ubezpieczenie-podrozne/', url: 'https://adlerrochefort.com/pl/ubezpieczenie-podrozne/', data: { offersCount: 12 } }, { userAgent: UA })
  assert.equal(r?.site, 'adlerrochefort.com')
  assert.equal(r?.lang, 'pl')
  assert.equal(r?.offers_count, 12)
  assert.equal(r?.order_ref, null)
})

test('unknown events, other hosts and bots are dropped; personal-looking values are never kept', () => {
  assert.equal(buildWidgetEvent({ action: 'widget-event', event: 'hack', url: 'https://voyelis.com/' }, { userAgent: UA }), null)
  assert.equal(buildWidgetEvent({ action: 'widget-event', event: 'quote_viewed', url: 'https://evil.example/' }, { userAgent: UA }), null)
  assert.equal(buildWidgetEvent({ action: 'widget-event', event: 'quote_viewed', url: 'https://voyelis.com/' }, { userAgent: 'curl/8' }), null)
  assert.deepEqual(sanitiseWidgetData({ note: 'someone@mail.com', phoneNumber: '1', ok: 1 }), { ok: 1 })
})

test('staysutra.com: Spanish, www accepted, deploy previews ignored', () => {
  const v = buildTrackedVisit({ action: 'visit-start', visitId: 's1', path: '/guias/', url: 'https://www.staysutra.com/guias/?utm_source=instagram&utm_medium=social', referrer: '' }, { userAgent: UA, country: 'ES' })
  assert.equal(v?.kind, 'start')
  if (v?.kind !== 'start') return
  assert.equal(v.row.site, 'staysutra.com')
  assert.equal(v.row.lang, 'es')
  assert.equal(v.row.source, 'instagram')
  const preview = buildTrackedVisit({ action: 'visit-start', visitId: 's2', path: '/', url: 'https://deploy-preview-3--staysutra.netlify.app/', referrer: '' }, { userAgent: UA, country: 'ES' })
  assert.equal(preview, null)
})

test('disordia.com: English, widget events accepted, deploy previews ignored', () => {
  const v = buildTrackedVisit({ action: 'visit-start', visitId: 'd1', path: '/compare', url: 'https://disordia.com/compare?utm_source=chatgpt.com', referrer: '' }, { userAgent: UA, country: 'US' })
  assert.ok(v && v.kind === 'start')
  if (v.kind !== 'start') return
  assert.equal(v.row.site, 'disordia.com')
  assert.equal(v.row.lang, 'en')
  assert.equal(v.row.medium, 'ai-assistant')
  const w = buildWidgetEvent({ action: 'widget-event', event: 'quote_viewed', visitId: 'd2', sessionId: null, path: '/', url: 'https://disordia.com/', tripType: 'forTourism', data: { offersCount: 7 } }, { userAgent: UA, country: 'US' })
  assert.equal(w!.site, 'disordia.com')
  assert.equal(w!.offers_count, 7)
  const preview = buildTrackedVisit({ action: 'visit-start', visitId: 'd3', path: '/', url: 'https://main--disordia.netlify.app/', referrer: '' }, { userAgent: UA, country: 'US' })
  assert.equal(preview, null)
})

test('pridefly.com and billionpearl.com are no longer tracked (projects removed in Dec. 2026)', () => {
  for (const host of ['pridefly.com', 'billionpearl.com']) {
    assert.equal(buildTrackedVisit({ action: 'visit-start', visitId: 'x', path: '/', url: `https://${host}/`, referrer: '' }, { userAgent: UA, country: 'PT' }), null)
    assert.equal(buildWidgetEvent({ action: 'widget-event', event: 'quote_viewed', visitId: 'x', sessionId: null, path: '/', url: `https://${host}/`, tripType: 'forTourism', data: {} }, { userAgent: UA, country: 'PT' }), null)
  }
})

test('experience_clicked keeps destination, origin and product', () => {
  const r = buildWidgetEvent({ action: 'widget-event', event: 'experience_clicked', visitId: 'x1', sessionId: 's', path: '/experiences/5383GOURMET', url: 'https://disordia.com/experiences/5383GOURMET?from=lisbon-food', data: { destination: 'Lisbon', origin: 'lisbon-food', product: '5383GOURMET' } }, { userAgent: UA, country: 'GB' })
  assert.equal(r!.event, 'experience_clicked')
  assert.deepEqual(r!.data, { destination: 'Lisbon', origin: 'lisbon-food', product: '5383GOURMET' })
  assert.equal(r!.price, null)
})

test('voyelis.com: a click through to Viator is accepted', () => {
  const r = buildWidgetEvent({ action: 'widget-event', event: 'experience_clicked', visitId: 'x2', sessionId: null, path: '/fr/activites', url: 'https://voyelis.com/fr/activites?p=5383GOURMET', data: { destination: 'Lisbon', origin: '/fr/guides/x', product: '5383GOURMET' } }, { userAgent: UA, country: 'FR' })
  assert.equal(r!.site, 'voyelis.com')
  assert.equal(r!.event, 'experience_clicked')
  assert.deepEqual(r!.data, { destination: 'Lisbon', origin: '/fr/guides/x', product: '5383GOURMET' })
})

test('voyavist.com: English and French, comparator events accepted, deploy previews ignored', () => {
  const visit = (url: string, path: string) => buildTrackedVisit({ action: 'visit-start', visitId: 'vv1', path, url, referrer: 'https://www.google.com/' }, { userAgent: UA, country: 'FR' })
  const fr = visit('https://voyavist.com/fr/guides', '/fr/guides')
  assert.ok(fr && fr.kind === 'start')
  assert.equal(fr.row.site, 'voyavist.com')
  assert.equal(fr.row.lang, 'fr')
  const en = visit('https://voyavist.com/guides', '/guides')
  assert.ok(en && en.kind === 'start')
  assert.equal(en.row.lang, 'en')
  assert.equal(visit('https://main--voyavist.netlify.app/', '/'), null)
  const w = buildWidgetEvent({ action: 'widget-event', event: 'offer_clicked', visitId: 'vv1', sessionId: null, path: '/compare', url: 'https://voyavist.com/compare', tripType: 'holiday', data: { insurer: 'Mutuaide', price: 44.3, currency: 'EUR', position: 1 } }, { userAgent: UA, country: 'FR' })
  assert.equal(w!.site, 'voyavist.com')
  assert.equal(w!.price, 44.3)
})
