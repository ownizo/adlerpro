import { supabaseAdmin } from './supabase-admin'
import { buildMissingInfoEmail, type AiRequest, type AiRequestHistory, type AiRequestStatus } from './ai-requests.ts'

const COLUMNS =
  'id,codigo,created_at,produto,pais,lingua,estado_pedido,estado_atualizado_em,info_em_falta,notas_internas,agente,dados_comuns,dados_risco,pessoas_seguras'

export async function listAiRequests(): Promise<AiRequest[]> {
  const { data, error } = await supabaseAdmin
    .from('quote_requests')
    .select(COLUMNS)
    .eq('origem', 'mcp')
    .eq('teste', false)
    .order('created_at', { ascending: false })
    .limit(500)
  if (error) throw new Error(`Não foi possível carregar os pedidos: ${error.message}`)
  return (data ?? []) as AiRequest[]
}

export async function getAiRequestHistory(id: string): Promise<AiRequestHistory[]> {
  const { data, error } = await supabaseAdmin
    .from('quote_request_status_history')
    .select('estado,info_em_falta,actor,email_enviado,created_at')
    .eq('quote_request_id', id)
    .order('created_at', { ascending: true })
  if (error) throw new Error(`Não foi possível carregar o histórico: ${error.message}`)
  return (data ?? []) as AiRequestHistory[]
}

export async function updateAiRequestStatus(
  input: { id: string; estado: AiRequestStatus; infoEmFalta: string | null; notasInternas: string | null },
  actor: string,
): Promise<{ emailSent: boolean; emailError?: string }> {
  const { data: current, error: readErr } = await supabaseAdmin
    .from('quote_requests')
    .select(COLUMNS)
    .eq('id', input.id)
    .eq('origem', 'mcp')
    .maybeSingle()
  if (readErr) throw new Error(readErr.message)
  if (!current) throw new Error('Pedido não encontrado.')
  const req = current as AiRequest

  const statusChanged = req.estado_pedido !== input.estado
  const infoChanged = input.estado === 'pendente_cliente' && (req.info_em_falta ?? '') !== (input.infoEmFalta ?? '')
  const now = new Date().toISOString()

  const { error: updErr } = await supabaseAdmin
    .from('quote_requests')
    .update({
      estado_pedido: input.estado,
      info_em_falta: input.infoEmFalta,
      notas_internas: input.notasInternas,
      ...(statusChanged || infoChanged ? { estado_atualizado_em: now } : {}),
    })
    .eq('id', input.id)
  if (updErr) throw new Error(updErr.message)

  if (!statusChanged && !infoChanged) return { emailSent: false }

  // Único email automático: quando o pedido passa (ou volta) a "Pendente de informação do cliente".
  let emailSent = false
  let emailError: string | undefined
  if (input.estado === 'pendente_cliente' && input.infoEmFalta) {
    const to = String(req.dados_comuns?.email ?? '')
    try {
      if (!process.env.RESEND_API_KEY) throw new Error('RESEND_API_KEY não configurada')
      const { Resend } = await import('resend')
      const { subject, html } = buildMissingInfoEmail(req, input.infoEmFalta)
      const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
        from: 'Adler & Rochefort <noreply@adlerrochefort.com>',
        to: [to],
        replyTo: 'insurance@adlerrochefort.com',
        bcc: ['insurance@adlerrochefort.com'],
        subject,
        html,
      })
      if (error) throw new Error(error.message)
      emailSent = true
    } catch (err) {
      emailError = err instanceof Error ? err.message : String(err)
      console.error('[ai-requests] missing-info email failed:', emailError)
    }
  }

  await supabaseAdmin.from('quote_request_status_history').insert({
    quote_request_id: input.id,
    estado: input.estado,
    info_em_falta: input.infoEmFalta,
    actor,
    email_enviado: emailSent,
  })

  return { emailSent, emailError }
}
