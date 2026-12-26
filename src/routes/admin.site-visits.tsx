import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createFileRoute, Navigate } from '@tanstack/react-router'
import { AppLayout } from '@/components/AppLayout'
import { useIdentity } from '@/lib/identity-context'
import { fetchSiteVisits } from '@/lib/site-visits.functions'
import { SITES, isSiteKey, tripLabel, type SiteKey, type SiteVisitsSummary } from '@/lib/site-visits'

export const Route = createFileRoute('/admin/site-visits')({
  component: SiteVisitsPage,
  head: () => ({ meta: [{ title: 'Site visits · Adler & Rochefort Admin' }] }),
})

// 1 = today (default); the others open the full period with the per-day table
const PERIODS = [1, 7, 30, 90] as const
const PERIOD_LABEL: Record<number, string> = { 1: 'Today', 7: 'Last 7 days', 30: 'Last 30 days', 90: 'Last 3 months' }
const TOP = 5
const SITE_LABEL: Record<SiteKey, string> = { 'adlerrochefort.com': 'Adler & Rochefort', 'viagemgarantida.com': 'Viagem Garantida', 'guardemar.com': 'Guardemar', 'voyelis.com': 'Voyelis', 'staysutra.com': 'Stay Sutra', 'disordia.com': 'Disordia', 'voyavist.com': 'Voyavist' }
const SITE_STORAGE = 'admin-site-visits-site'

function initialSite(): SiteKey {
  try {
    const v = typeof window !== 'undefined' ? window.localStorage.getItem(SITE_STORAGE) : null
    return isSiteKey(v) ? v : 'adlerrochefort.com'
  } catch {
    return 'adlerrochefort.com'
  }
}

function lisbonToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(new Date())
}

/** Top 5 rows, with a button to show the rest. */
function TopRows<T>({ items, render, empty = 'No data yet.', cols = 2 }: { items: T[]; render: (item: T) => ReactNode; empty?: string; cols?: number }) {
  const [all, setAll] = useState(false)
  const shown = all ? items : items.slice(0, TOP)
  return <>
    {items.length ? shown.map(render) : <tr><td colSpan={cols} className="text-[var(--admin-muted)]">{empty}</td></tr>}
    {items.length > TOP && <tr className="sv-more-row"><td colSpan={cols}>
      <button type="button" className="sv-more" onClick={() => setAll(!all)}>{all ? 'Show only the top 5' : `Show all (${items.length})`}</button>
    </td></tr>}
  </>
}
const LANG_LABEL: Record<string, string> = {
  pt: 'Portuguese', en: 'English', de: 'German', es: 'Spanish', nl: 'Dutch', fr: 'French', it: 'Italian',
  pl: 'Polish', se: 'Swedish', dk: 'Danish', il: 'Hebrew', zh: 'Chinese',
}
const DEVICE_LABEL: Record<string, string> = { mobile: 'Mobile', desktop: 'Desktop', tablet: 'Tablet' }

function countryName(code: string) {
  if (!/^[A-Z]{2}$/.test(code)) return 'Unknown'
  try {
    return new Intl.DisplayNames(['en-GB'], { type: 'region' }).of(code) ?? code
  } catch {
    return code
  }
}

function dayLabel(iso: string) {
  const d = new Date(`${iso}T12:00:00Z`)
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
}

// Sites with the HelloSafe travel comparator on their pages (Guardemar has none).
const HAS_COMPARATOR: Record<SiteKey, boolean> = { 'adlerrochefort.com': true, 'viagemgarantida.com': true, 'guardemar.com': false, 'voyelis.com': true, 'staysutra.com': false, 'disordia.com': true, 'voyavist.com': true }

// Sites that send clicks through to Viator (tours and tickets).
const HAS_EXPERIENCES: Partial<Record<SiteKey, boolean>> = { 'disordia.com': true, 'voyelis.com': true }

function pct(part: number, whole: number) {
  return whole ? `${((part / whole) * 100).toFixed(1)}%` : '—'
}

function money(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(amount)
  } catch {
    return `${amount.toFixed(2)} ${currency}`
  }
}

function seconds(n: number) {
  if (!n) return '—'
  const m = Math.floor(n / 60)
  return m ? `${m} min ${n % 60} s` : `${n} s`
}

function SiteVisitsPage() {
  const { user, ready } = useIdentity()
  const isAdmin = ready && !!user?.roles?.includes('admin')
  const [site, setSiteState] = useState<SiteKey>('adlerrochefort.com')
  const setSite = (s: SiteKey) => {
    setSiteState(s)
    setFocusDay(null)
    setData(null)
    try { window.localStorage.setItem(SITE_STORAGE, s) } catch { /* ignore */ }
  }
  const [days, setDays] = useState<(typeof PERIODS)[number]>(1)
  const [focusDay, setFocusDay] = useState<string | null>(null)
  const [data, setData] = useState<SiteVisitsSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      // "Hoje" = the last 7 days focused on today (gives yesterday for comparison)
      const isToday = days === 1
      setData(await fetchSiteVisits({ data: { site, days: isToday ? 7 : days, day: isToday ? lisbonToday() : focusDay ?? undefined } }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the visits.')
    } finally {
      setLoading(false)
    }
  }, [site, days, focusDay])

  // Remember the last site chosen (read after mount to keep SSR and client in step)
  useEffect(() => { const s = initialSite(); if (s !== 'adlerrochefort.com') setSiteState(s) }, [])
  useEffect(() => { if (isAdmin) void load() }, [isAdmin, load])

  const isToday = days === 1
  const scope = isToday ? 'today' : data?.focusDay ? dayLabel(data.focusDay) : PERIOD_LABEL[days].toLowerCase()
  const maxDay = useMemo(() => Math.max(1, ...(data?.days ?? []).map((d) => d.visits)), [data])
  const today = data?.days.at(-1)
  const yesterday = data?.days.at(-2)
  // Days the KPI cards refer to: today, the selected day, or the whole period
  const scopedDays = !data ? [] : isToday ? data.days.slice(-1) : data.focusDay ? data.days.filter((d) => d.date === data.focusDay) : data.days

  if (!ready) return <AppLayout><p>Loading…</p></AppLayout>
  if (!user) return <Navigate to="/login" />
  if (!isAdmin) return <Navigate to="/dashboard" />

  return <AppLayout>
    <div className="space-y-6">
      <header className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Site visits</h1>
          <p className="admin-page-subtitle">
            Our own count for {site}, without cookies: it counts everyone, whether or not they accept cookies (Google Analytics only counts those who accept). Bots excluded.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-sm w-full sm:w-auto">
            <span className="block text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)] mb-1">Site</span>
            <select className="rounded-lg border border-[var(--admin-border)] bg-[var(--admin-card)] p-2 text-sm" value={site} onChange={(e) => { if (isSiteKey(e.target.value)) setSite(e.target.value) }} aria-label="Site">
              {SITES.map((s) => <option key={s} value={s}>{SITE_LABEL[s]} · {s}</option>)}
            </select>
          </label>
          <div className="text-sm w-full sm:w-auto">
            <span className="block text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)] mb-1">Period</span>
            <div className="sv-periods" role="tablist" aria-label="Period">
              {PERIODS.map((p) => <button key={p} type="button" role="tab" aria-selected={days === p} className={`sv-period ${days === p ? 'is-active' : ''}`}
                onClick={() => { setFocusDay(null); setDays(p) }}>{PERIOD_LABEL[p]}</button>)}
            </div>
          </div>
          <button type="button" className="admin-btn admin-btn-secondary" onClick={() => void load()} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh'}</button>
        </div>
      </header>

      {error && <p className="admin-chip admin-chip--danger">{error}</p>}

      {data && <>
        {isToday ? null : data.focusDay ? (
          <div className="sv-focus" role="status">
            <span>Showing only <strong>{dayLabel(data.focusDay)}</strong>: sources, pages, countries and languages refer to this day.</span>
            <button type="button" onClick={() => setFocusDay(null)}>Show {PERIOD_LABEL[days].toLowerCase()}</button>
          </div>
        ) : (
          <p className="text-xs text-[var(--admin-muted)]">Tap a day in the "By day" table to see only that day's results.</p>
        )}
        <section className="admin-kpi-grid" aria-label="Summary">
          <div className="admin-kpi-card admin-kpi-card--strong">
            <p className="admin-kpi-label">Visits today</p>
            <p className="admin-kpi-value">{today?.visits ?? 0}</p>
            <p className="admin-kpi-note">{today?.pageViews ?? 0} page views · yesterday {yesterday?.visits ?? 0} visits</p>
          </div>
          <div className="admin-kpi-card">
            <p className="admin-kpi-label">{isToday ? 'Page views today' : `Visits · ${scope}`}</p>
            <p className="admin-kpi-value">{isToday ? data.totals.pageViews : data.totals.visits}</p>
            <p className="admin-kpi-note">{isToday ? `${today?.fromGoogle ?? 0} from Google · ${today?.fromAi ?? 0} from AI` : `${data.totals.pageViews} page views`}</p>
          </div>
          {data.hasLeads ? <div className="admin-kpi-card">
            <p className="admin-kpi-label">{`Leads · ${scope}`}</p>
            <p className="admin-kpi-value">{data.totals.leads}</p>
            <p className="admin-kpi-note">{data.totals.visits ? `${((data.totals.leads / data.totals.visits) * 100).toFixed(1)}% of visits` : '—'}</p>
          </div> : <div className="admin-kpi-card">
            <p className="admin-kpi-label">{`From Google · ${scope}`}</p>
            <p className="admin-kpi-value">{scopedDays.reduce((a, d) => a + d.fromGoogle, 0)}</p>
            <p className="admin-kpi-note">{scopedDays.reduce((a, d) => a + d.fromAi, 0)} from AI assistants</p>
          </div>}
          <div className="admin-kpi-card">
            <p className="admin-kpi-label">Average time per page{isToday ? ' · today' : ''}</p>
            <p className="admin-kpi-value">{seconds(data.totals.avgSeconds)}</p>
            <p className="admin-kpi-note">{data.devices.map((d) => `${DEVICE_LABEL[d.device] ?? d.device} ${d.views}`).join(' · ') || '—'}</p>
          </div>
        </section>

        {HAS_COMPARATOR[data.site] && <ComparatorSection data={data} scope={scope} />}
        {HAS_EXPERIENCES[data.site] && <ExperiencesSection data={data} scope={scope} />}

        {!isToday && <section className="admin-panel" aria-labelledby="sv-days">
          <div className="admin-panel-head"><h2 id="sv-days" className="admin-panel-title">By day</h2></div>
          <div className="admin-table-wrap overflow-x-auto">
            <table className="admin-table w-full">
              <thead><tr><th>Day</th><th className="w-[40%]">Visits</th><th>Pages</th><th>From Google</th><th>From AI</th>{data.hasLeads && <th>Leads</th>}{HAS_COMPARATOR[data.site] && <><th>Comparisons</th><th>Sales</th></>}{HAS_EXPERIENCES[data.site] && <th>Viator clicks</th>}</tr></thead>
              <tbody>
                {[...data.days].reverse().map((d) => <tr key={d.date}
                  className={`sv-day-row ${data.focusDay === d.date ? 'is-selected' : ''}`}
                  tabIndex={0}
                  aria-selected={data.focusDay === d.date}
                  onClick={() => setFocusDay(focusDay === d.date ? null : d.date)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFocusDay(focusDay === d.date ? null : d.date) } }}>
                  <td className="whitespace-nowrap">{dayLabel(d.date)}</td>
                  <td>
                    <div className="flex items-center gap-2">
                      <div className="h-2 rounded-full bg-[var(--admin-navy)]" style={{ width: `${Math.max(2, (d.visits / maxDay) * 100)}%`, opacity: d.visits ? 1 : 0.2 }} />
                      <span className="tabular-nums">{d.visits}</span>
                    </div>
                  </td>
                  <td className="tabular-nums">{d.pageViews}</td>
                  <td className="tabular-nums">{d.fromGoogle}</td>
                  <td className="tabular-nums">{d.fromAi}</td>
                  {data.hasLeads && <td className="tabular-nums">{d.leads ? <strong>{d.leads}</strong> : 0}</td>}
                  {HAS_COMPARATOR[data.site] && <><td className="tabular-nums">{d.quotes}</td><td className="tabular-nums">{d.sales ? <strong>{d.sales}</strong> : 0}</td></>}
                  {HAS_EXPERIENCES[data.site] && <td className="tabular-nums">{d.experiences ? <strong>{d.experiences}</strong> : 0}</td>}
                </tr>)}
              </tbody>
            </table>
          </div>
        </section>}

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="admin-panel" aria-labelledby="sv-sources">
            <div className="admin-panel-head"><h2 id="sv-sources" className="admin-panel-title">Where they come from · {scope}</h2></div>
            <table className="admin-table w-full"><tbody>
              <TopRows key={`s${scope}`} items={data.sources} render={(s) => <tr key={s.label}><td>{s.label}</td><td className="text-right tabular-nums">{s.visits}</td></tr>} />
            </tbody></table>
          </section>
          <section className="admin-panel" aria-labelledby="sv-countries">
            <div className="admin-panel-head"><h2 id="sv-countries" className="admin-panel-title">Countries · {scope}</h2></div>
            <table className="admin-table w-full"><tbody>
              <TopRows key={`c${scope}`} items={data.countries} render={(c) => <tr key={c.country}><td>{countryName(c.country)}</td><td className="text-right tabular-nums">{c.visits}</td></tr>} />
            </tbody></table>
          </section>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <section className={`admin-panel ${data.site === 'adlerrochefort.com' ? 'lg:col-span-2' : 'lg:col-span-3'}`} aria-labelledby="sv-pages">
            <div className="admin-panel-head"><h2 id="sv-pages" className="admin-panel-title">Most viewed pages · {scope}</h2></div>
            <div className="admin-table-wrap overflow-x-auto">
              <table className="admin-table w-full">
                <thead><tr><th>Page</th><th className="text-right">Views</th><th className="text-right">Landings</th></tr></thead>
                <tbody>
                  <TopRows key={`p${scope}`} cols={3} items={data.pages} render={(p) => <tr key={p.path}>
                    <td className="max-w-[420px] truncate"><a href={`https://${data.site}${p.path}`} target="_blank" rel="noopener noreferrer" className="hover:underline">{p.path}</a></td>
                    <td className="text-right tabular-nums">{p.views}</td>
                    <td className="text-right tabular-nums">{p.landings}</td>
                  </tr>} />
                </tbody>
              </table>
            </div>
          </section>
          {data.site === 'adlerrochefort.com' && <section className="admin-panel" aria-labelledby="sv-langs">
            <div className="admin-panel-head"><h2 id="sv-langs" className="admin-panel-title">Page language · {scope}</h2></div>
            <table className="admin-table w-full"><tbody>
              <TopRows key={`l${scope}`} items={data.languages} render={(l) => <tr key={l.lang}><td>{LANG_LABEL[l.lang] ?? l.lang}</td><td className="text-right tabular-nums">{l.views}</td></tr>} />
            </tbody></table>
          </section>}
        </div>

        <p className="text-xs text-[var(--admin-muted)]">
          Visit = one person in one browser session; pages = page views. "Landings" is the page where the person arrived on the site.
          To stop counting your own visits, open {data.site}/?nao-contar=1 once on your phone and computer.
        </p>
      </>}
    </div>
  </AppLayout>
}


/** Clicks through to Viator, by destination and by the page of the site that led there. */
function ExperiencesSection({ data, scope }: { data: SiteVisitsSummary; scope: string }) {
  const x = data.experiences
  return <section className="space-y-4" aria-labelledby="sv-experiences">
    <div>
      <h2 id="sv-experiences" className="admin-panel-title">Tours and tickets (Viator) · {scope}</h2>
      <p className="text-xs text-[var(--admin-muted)]">Clicks on the button that opens Viator. Bookings and commissions are in the Viator partner account{data.site === 'disordia.com' ? ', where the campaign has the same name as the origin below' : ''}.</p>
    </div>
    <section className="admin-kpi-grid" aria-label="Viator clicks">
      <div className="admin-kpi-card admin-kpi-card--strong">
        <p className="admin-kpi-label">Viator clicks</p>
        <p className="admin-kpi-value">{x.clicks}</p>
        <p className="admin-kpi-note">{x.visits} visits clicked · {pct(x.visits, data.totals.visits)} of visits</p>
      </div>
    </section>
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="admin-panel" aria-labelledby="sv-xp-dest">
        <div className="admin-panel-head"><h2 id="sv-xp-dest" className="admin-panel-title">By city</h2></div>
        <table className="admin-table w-full">
          <thead><tr><th>City or region</th><th className="text-right">Clicks</th></tr></thead>
          <tbody><TopRows key={`xd${scope}`} items={x.destinations} render={(r) => <tr key={r.label}><td>{r.label}</td><td className="text-right tabular-nums">{r.clicks}</td></tr>} /></tbody>
        </table>
      </section>
      <section className="admin-panel" aria-labelledby="sv-xp-origin">
        <div className="admin-panel-head"><h2 id="sv-xp-origin" className="admin-panel-title">By origin on the site</h2></div>
        <table className="admin-table w-full">
          <thead><tr><th>{data.site === 'disordia.com' ? 'City page and section, or article' : 'Page that led to the activities'}</th><th className="text-right">Clicks</th></tr></thead>
          <tbody><TopRows key={`xo${scope}`} items={x.origins} render={(r) => <tr key={r.label}><td>{r.label}</td><td className="text-right tabular-nums">{r.clicks}</td></tr>} /></tbody>
        </table>
      </section>
    </div>
  </section>
}

/** HelloSafe travel comparator: visits → comparisons → offer clicks → sales, for the selected site and period. */
function ComparatorSection({ data, scope }: { data: SiteVisitsSummary; scope: string }) {
  const c = data.comparator
  const t = c.totals
  return <section className="space-y-4" aria-labelledby="sv-comparator">
    <div>
      <h2 id="sv-comparator" className="admin-panel-title">Travel comparator (HelloSafe widget) · {scope}</h2>
      <p className="text-xs text-[var(--admin-muted)]">Counted for every visitor, without cookies and without personal data. The official sales and commissions are the ones HelloSafe reports.</p>
    </div>
    <section className="admin-kpi-grid" aria-label="Comparator funnel">
      <div className="admin-kpi-card">
        <p className="admin-kpi-label">Comparisons</p>
        <p className="admin-kpi-value">{t.quotes}</p>
        <p className="admin-kpi-note">{t.quoteVisits} visits compared · {pct(t.quoteVisits, data.totals.visits)} of visits</p>
      </div>
      <div className="admin-kpi-card">
        <p className="admin-kpi-label">Offer clicks</p>
        <p className="admin-kpi-value">{t.clicks}</p>
        <p className="admin-kpi-note">{pct(t.clicks, t.quotes)} of comparisons</p>
      </div>
      <div className="admin-kpi-card admin-kpi-card--strong">
        <p className="admin-kpi-label">Sales</p>
        <p className="admin-kpi-value">{t.sales}</p>
        <p className="admin-kpi-note">{pct(t.sales, t.quotes)} of comparisons · {pct(t.sales, data.totals.visits)} of visits</p>
      </div>
      <div className="admin-kpi-card">
        <p className="admin-kpi-label">Sales value</p>
        <p className="admin-kpi-value">{t.revenue.length ? t.revenue.map((r) => money(r.amount, r.currency)).join(' · ') : '—'}</p>
        <p className="admin-kpi-note">Premiums paid by the clients, as sent by the widget</p>
      </div>
    </section>

    <div className="grid gap-6 lg:grid-cols-2">
      <section className="admin-panel" aria-labelledby="sv-cmp-sources">
        <div className="admin-panel-head"><h2 id="sv-cmp-sources" className="admin-panel-title">Comparisons and sales by source</h2></div>
        <table className="admin-table w-full">
          <thead><tr><th>Source</th><th className="text-right">Comparisons</th><th className="text-right">Sales</th></tr></thead>
          <tbody><TopRows key={`cs${scope}`} cols={3} items={c.sources} render={(s) => <tr key={s.label}><td>{s.label}</td><td className="text-right tabular-nums">{s.quotes}</td><td className="text-right tabular-nums">{s.sales}</td></tr>} /></tbody>
        </table>
      </section>
      <section className="admin-panel" aria-labelledby="sv-cmp-trips">
        <div className="admin-panel-head"><h2 id="sv-cmp-trips" className="admin-panel-title">By trip type</h2></div>
        <table className="admin-table w-full">
          <thead><tr><th>Trip type</th><th className="text-right">Comparisons</th><th className="text-right">Clicks</th><th className="text-right">Sales</th></tr></thead>
          <tbody><TopRows key={`ct${scope}`} cols={4} items={c.tripTypes} render={(x) => <tr key={x.label}><td>{x.label}</td><td className="text-right tabular-nums">{x.quotes}</td><td className="text-right tabular-nums">{x.clicks}</td><td className="text-right tabular-nums">{x.sales}</td></tr>} /></tbody>
        </table>
      </section>
      <section className="admin-panel" aria-labelledby="sv-cmp-insurers">
        <div className="admin-panel-head"><h2 id="sv-cmp-insurers" className="admin-panel-title">By insurer</h2></div>
        <table className="admin-table w-full">
          <thead><tr><th>Insurer</th><th className="text-right">Clicks</th><th className="text-right">Sales</th></tr></thead>
          <tbody><TopRows key={`ci${scope}`} cols={3} items={c.insurers} render={(x) => <tr key={x.label}><td>{x.label}</td><td className="text-right tabular-nums">{x.clicks}</td><td className="text-right tabular-nums">{x.sales}</td></tr>} /></tbody>
        </table>
      </section>
      <section className="admin-panel" aria-labelledby="sv-cmp-pages">
        <div className="admin-panel-head"><h2 id="sv-cmp-pages" className="admin-panel-title">Pages where they compared</h2></div>
        <table className="admin-table w-full">
          <thead><tr><th>Page</th><th className="text-right">Comparisons</th><th className="text-right">Sales</th></tr></thead>
          <tbody><TopRows key={`cp${scope}`} cols={3} items={c.pages} render={(x) => <tr key={x.path}>
            <td className="max-w-[320px] truncate">{x.path === '—' ? '—' : <a href={`https://${data.site}${x.path}`} target="_blank" rel="noopener noreferrer" className="hover:underline">{x.path}</a>}</td>
            <td className="text-right tabular-nums">{x.quotes}</td><td className="text-right tabular-nums">{x.sales}</td></tr>} /></tbody>
        </table>
      </section>
    </div>

    {c.sales.length > 0 && <section className="admin-panel" aria-labelledby="sv-cmp-sales">
      <div className="admin-panel-head"><h2 id="sv-cmp-sales" className="admin-panel-title">Latest sales</h2></div>
      <div className="admin-table-wrap overflow-x-auto">
        <table className="admin-table w-full">
          <thead><tr><th>When</th><th>Insurer</th><th>Trip type</th><th>Country</th><th className="text-right">Premium</th></tr></thead>
          <tbody>{c.sales.map((x, i) => <tr key={`${x.created_at}${i}`}>
            <td className="whitespace-nowrap">{new Date(x.created_at).toLocaleString('en-GB', { timeZone: 'Europe/Lisbon', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
            <td>{x.insurer ?? '—'}</td>
            <td>{tripLabel(x.trip_type)}</td>
            <td>{x.country ? countryName(x.country) : '—'}</td>
            <td className="text-right tabular-nums">{x.price !== null && x.currency ? money(x.price, x.currency) : '—'}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </section>}
  </section>
}
