import type { Context } from '@netlify/functions'
import { supabaseAdmin } from '../../src/lib/supabase-admin'
import { buildTrackedVisit, buildWidgetEvent, WIDGET_SITES } from './lib/site-track-shared'

// -----------------------------------------------------------------------------
// /api/site-track — contador de visitas sem cookies para os outros sites do
// grupo (hoje: viagemgarantida.com, guardemar.com, voyelis.com, pridefly.com, billionpearl.com, staysutra.com e disordia.com). Grava em public.site_visits com a coluna
// `site`, que o módulo Site visits do admin filtra.
//
// O adlerrochefort.com continua a usar o seu próprio /api/metrics/track para as visitas,
// mas envia para aqui os eventos do comparador HelloSafe (action "widget-event"),
// que todos os sites gravam em public.site_widget_events.
//
// Responde sempre 204 depressa: um contador nunca pode atrasar uma página nem
// mostrar erros ao visitante. As falhas ficam só no log.
// -----------------------------------------------------------------------------

export const config = { path: '/api/site-track' }

const ORIGINS = new Set(WIDGET_SITES.flatMap((s) => [`https://${s}`, `https://www.${s}`]))
const MAX_BODY_BYTES = 4 * 1024

function done(req: Request) {
  const origin = req.headers.get('origin') || ''
  const headers: Record<string, string> = { 'Cache-Control': 'no-store' }
  if (ORIGINS.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS'
    headers['Access-Control-Allow-Headers'] = 'Content-Type'
    headers['Vary'] = 'Origin'
  }
  return new Response(null, { status: 204, headers })
}

export default async function handler(req: Request, context: Context) {
  if (req.method !== 'POST') return done(req)
  const origin = req.headers.get('origin')
  if (origin && !ORIGINS.has(origin)) return done(req)

  const text = await req.text()
  if (text.length > MAX_BODY_BYTES) return done(req)
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return done(req)
  }

  const meta = { userAgent: req.headers.get('user-agent') || '', country: context?.geo?.country?.code || '' }
  if ((body as { action?: unknown })?.action === 'widget-event') {
    const row = buildWidgetEvent(body, meta)
    if (!row) return done(req)
    try {
      const { error } = await supabaseAdmin.from('site_widget_events').insert(row)
      // 23505 = the same sale sent twice (unique per site and order): expected, not a failure.
      if (error && error.code !== '23505') console.log(JSON.stringify({ event: 'site_track_failed', kind: 'widget', code: error.code }))
    } catch (err) {
      console.log(JSON.stringify({ event: 'site_track_failed', kind: 'widget', error: (err as Error).name }))
    }
    return done(req)
  }

  const visit = buildTrackedVisit(body, {
    userAgent: req.headers.get('user-agent') || '',
    country: context?.geo?.country?.code || '',
  })
  if (!visit) return done(req)

  try {
    if (visit.kind === 'start') {
      const { error } = await supabaseAdmin.from('site_visits').upsert(visit.row, { onConflict: 'visit_id', ignoreDuplicates: true })
      if (error) console.log(JSON.stringify({ event: 'site_track_failed', kind: 'start', code: error.code }))
    } else {
      const { error } = await supabaseAdmin
        .from('site_visits')
        .update({ duration_seconds: visit.duration })
        .eq('visit_id', visit.visitId)
        .eq('site', visit.site)
      if (error) console.log(JSON.stringify({ event: 'site_track_failed', kind: 'end', code: error.code }))
    }
  } catch (err) {
    console.log(JSON.stringify({ event: 'site_track_failed', error: (err as Error).name }))
  }
  return done(req)
}
