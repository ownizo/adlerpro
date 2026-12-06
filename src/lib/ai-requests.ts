// Pedidos de cotação recebidos pelo servidor MCP público (adlerrochefort.com/mcp).
// Estados visíveis ao cliente através do agente de IA dele. Partilhado entre o
// browser e o servidor (sem I/O).

export const AI_REQUEST_STATUSES = [
  'recebido',
  'pendente_cliente',
  'em_analise',
  'pendente_seguradora',
  'proposta_enviada',
  'pendente_documentos',
  'emitida',
  'encerrado',
] as const
export type AiRequestStatus = (typeof AI_REQUEST_STATUSES)[number]

export const AI_REQUEST_STATUS_LABELS: Record<AiRequestStatus, string> = {
  recebido: 'Pedido recebido',
  pendente_cliente: 'Pendente de informação do cliente',
  em_analise: 'Em análise',
  pendente_seguradora: 'Pendente de resposta da seguradora',
  proposta_enviada: 'Proposta enviada',
  pendente_documentos: 'Pendente de documentos para emissão',
  emitida: 'Apólice emitida',
  encerrado: 'Pedido encerrado',
}

export const AI_REQUEST_PRODUCT_LABELS: Record<string, string> = {
  habitacao_alto_valor: 'Habitação de alto valor',
  automovel_classico: 'Automóveis clássicos',
  automovel_alto_valor: 'Automóveis de alto valor',
  joias_relogios: 'Joias e relógios',
  saude_internacional: 'Saúde internacional (IPMI)',
  saude_domestica: 'Saúde doméstica',
  rc_profissional: 'RC profissional',
  perda_rendas: 'Perda de rendas',
}

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json }

export type AiRequest = {
  id: string
  codigo: string
  created_at: string
  produto: string
  pais: string | null
  lingua: string
  estado_pedido: AiRequestStatus
  estado_atualizado_em: string | null
  info_em_falta: string | null
  notas_internas: string | null
  agente: string | null
  dados_comuns: { [key: string]: Json }
  dados_risco: { [key: string]: Json }
  pessoas_seguras: Json[] | null
}

export type AiRequestHistory = { estado: AiRequestStatus; info_em_falta: string | null; actor: string; email_enviado: boolean; created_at: string }

export function isAiRequestStatus(v: unknown): v is AiRequestStatus {
  return typeof v === 'string' && (AI_REQUEST_STATUSES as readonly string[]).includes(v)
}

export function validateStatusUpdate(data: unknown): { id: string; estado: AiRequestStatus; infoEmFalta: string | null; notasInternas: string | null } {
  const d = (data ?? {}) as Record<string, unknown>
  if (typeof d.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(d.id)) throw new Error('Pedido inválido.')
  if (!isAiRequestStatus(d.estado)) throw new Error('Estado inválido.')
  const info = typeof d.infoEmFalta === 'string' ? d.infoEmFalta.trim().slice(0, 4000) : ''
  const notas = typeof d.notasInternas === 'string' ? d.notasInternas.trim().slice(0, 8000) : ''
  if (d.estado === 'pendente_cliente' && !info) throw new Error('Indique a informação em falta — é enviada ao cliente por email.')
  return { id: d.id, estado: d.estado, infoEmFalta: d.estado === 'pendente_cliente' ? info : null, notasInternas: notas || null }
}

type Lang = 'pt' | 'en' | 'es'

const EMAIL_COPY: Record<Lang, { subject: (c: string) => string; hello: (n: string) => string; intro: (c: string, p: string) => string; reply: string; sign: string }> = {
  pt: {
    subject: (c) => `Pedido ${c} — informação em falta`,
    hello: (n) => `Caro(a) ${n},`,
    intro: (c, p) => `Para avançarmos com o seu pedido de cotação ${c} (${p}), precisamos da seguinte informação:`,
    reply: 'Basta responder a este email com os elementos indicados.',
    sign: 'Com os melhores cumprimentos,',
  },
  en: {
    subject: (c) => `Request ${c} — information needed`,
    hello: (n) => `Dear ${n},`,
    intro: (c, p) => `To move forward with your quote request ${c} (${p}), we need the following information:`,
    reply: 'Simply reply to this email with the details above.',
    sign: 'Kind regards,',
  },
  es: {
    subject: (c) => `Solicitud ${c} — información pendiente`,
    hello: (n) => `Estimado/a ${n}:`,
    intro: (c, p) => `Para avanzar con su solicitud de cotización ${c} (${p}), necesitamos la siguiente información:`,
    reply: 'Basta con responder a este email con los datos indicados.',
    sign: 'Un cordial saludo,',
  },
}

const PRODUCT_NAMES: Record<Lang, Record<string, string>> = {
  pt: AI_REQUEST_PRODUCT_LABELS,
  en: {
    habitacao_alto_valor: 'high-value home', automovel_classico: 'classic cars', automovel_alto_valor: 'high-value car',
    joias_relogios: 'jewellery and watches', saude_internacional: 'international health insurance', saude_domestica: 'domestic health plan',
    rc_profissional: 'professional liability', perda_rendas: 'rent guarantee',
  },
  es: {
    habitacao_alto_valor: 'hogar de alto valor', automovel_classico: 'vehículos clásicos', automovel_alto_valor: 'vehículo de alto valor',
    joias_relogios: 'joyas y relojes', saude_internacional: 'seguro de salud internacional', saude_domestica: 'seguro de salud doméstico',
    rc_profissional: 'RC profesional', perda_rendas: 'impago de alquiler',
  },
}

function escapeHtml(v: string) {
  return v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
}

/** Email automático do estado "Pendente de informação do cliente". Nunca propõe chamadas. */
export function buildMissingInfoEmail(req: Pick<AiRequest, 'codigo' | 'produto' | 'lingua' | 'dados_comuns'>, infoEmFalta: string) {
  const lang: Lang = req.lingua === 'pt' || req.lingua === 'es' ? req.lingua : 'en'
  const copy = EMAIL_COPY[lang]
  const name = String(req.dados_comuns?.nome_completo ?? '').trim() || (lang === 'pt' ? 'Cliente' : lang === 'es' ? 'cliente' : 'Client')
  const product = PRODUCT_NAMES[lang][req.produto] ?? req.produto
  const items = infoEmFalta.split(/\n+/).map((l) => l.replace(/^[-•*]\s*/, '').trim()).filter(Boolean)
  const html =
    `<div style="font-family:Montserrat,Arial,sans-serif;color:#1b2a41;font-size:15px;line-height:1.6">` +
    `<p>${escapeHtml(copy.hello(name))}</p>` +
    `<p>${escapeHtml(copy.intro(req.codigo, product))}</p>` +
    `<ul>${items.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>` +
    `<p>${escapeHtml(copy.reply)}</p>` +
    `<p>${escapeHtml(copy.sign)}<br>Hugo Gonçalves<br>Adler &amp; Rochefort</p>` +
    `<p style="font-size:12px;color:#6b7280">Adler &amp; Rochefort is a trading name of Ownizo, Unipessoal Lda. Registered with ASF under nº 425591790/3.</p>` +
    `</div>`
  return { subject: copy.subject(req.codigo), html }
}
