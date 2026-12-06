import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, Navigate } from '@tanstack/react-router'
import { AppLayout } from '@/components/AppLayout'
import { useIdentity } from '@/lib/identity-context'
import { fetchAiRequests, fetchAiRequestHistory, saveAiRequestStatus } from '@/lib/ai-requests.functions'
import {
  AI_REQUEST_STATUSES,
  AI_REQUEST_STATUS_LABELS,
  AI_REQUEST_PRODUCT_LABELS,
  type AiRequest,
  type AiRequestHistory,
  type AiRequestStatus,
} from '@/lib/ai-requests'

export const Route = createFileRoute('/admin/ai-requests')({
  component: AiRequestsPage,
  head: () => ({ meta: [{ title: 'Pedidos IA · Adler & Rochefort Admin' }] }),
})

const dateFmt = new Intl.DateTimeFormat('pt-PT', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Lisbon' })
const fmt = (d: string | null) => (d ? dateFmt.format(new Date(d)) : '—')

const STATUS_CHIP: Record<AiRequestStatus, string> = {
  recebido: 'admin-chip--info',
  pendente_cliente: 'admin-chip--danger',
  em_analise: 'admin-chip--info',
  pendente_seguradora: 'admin-chip--neutral',
  proposta_enviada: 'admin-chip--success',
  pendente_documentos: 'admin-chip--neutral',
  emitida: 'admin-chip--success',
  encerrado: 'admin-chip--neutral',
}

function prettyKey(k: string) {
  return k.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
}

function DataTree({ value }: { value: unknown }) {
  if (value === null || value === undefined) return <span>—</span>
  if (typeof value === 'boolean') return <span>{value ? 'Sim' : 'Não'}</span>
  if (typeof value !== 'object') return <span className="break-words">{String(value)}</span>
  if (Array.isArray(value)) {
    return <ol className="list-decimal pl-5 space-y-2">{value.map((v, i) => <li key={i}><DataTree value={v} /></li>)}</ol>
  }
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-[minmax(10rem,14rem)_1fr] gap-x-4 gap-y-1">
      {Object.entries(value as Record<string, unknown>).map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-navy-400">{prettyKey(k)}</dt>
          <dd><DataTree value={v} /></dd>
        </div>
      ))}
    </dl>
  )
}

function AiRequestsPage() {
  const { user, ready } = useIdentity()
  const [rows, setRows] = useState<AiRequest[] | null>(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<'abertos' | 'todos'>('abertos')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const isAdmin = ready && !!user?.roles?.includes('admin')

  async function load() {
    try {
      setRows(await fetchAiRequests())
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível carregar os pedidos.')
    }
  }
  useEffect(() => { if (isAdmin) void load() }, [isAdmin])

  const visible = useMemo(
    () => (rows ?? []).filter((r) => filter === 'todos' || !['emitida', 'encerrado'].includes(r.estado_pedido)),
    [rows, filter],
  )
  const selected = rows?.find((r) => r.id === selectedId) ?? null

  if (!ready) return <AppLayout><p>A carregar…</p></AppLayout>
  if (!user || !isAdmin) return <Navigate to="/login" />

  return (
    <AppLayout>
      <div className="space-y-6">
        <header className="admin-page-header">
          <div>
            <h1 className="admin-page-title">Pedidos IA</h1>
            <p className="admin-page-subtitle">Pedidos de cotação recebidos de assistentes de IA (adlerrochefort.com/mcp). O estado que escolher aqui é o que o agente do cliente mostra.</p>
          </div>
          <div className="flex gap-2">
            <button type="button" className={`admin-btn ${filter === 'abertos' ? 'admin-btn-primary' : 'admin-btn-secondary'}`} onClick={() => setFilter('abertos')}>Em aberto</button>
            <button type="button" className={`admin-btn ${filter === 'todos' ? 'admin-btn-primary' : 'admin-btn-secondary'}`} onClick={() => setFilter('todos')}>Todos</button>
          </div>
        </header>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {rows === null && !error && <p>A carregar…</p>}
        {rows && visible.length === 0 && <p className="admin-kpi-card text-sm">Sem pedidos {filter === 'abertos' ? 'em aberto' : ''}.</p>}
        {visible.length > 0 && (
          <div className="admin-kpi-card overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-navy-400">
                  <th className="py-2 pr-3">Código</th><th className="py-2 pr-3">Recebido</th><th className="py-2 pr-3">Cliente</th>
                  <th className="py-2 pr-3">Produto</th><th className="py-2 pr-3">País</th><th className="py-2 pr-3">Estado</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={r.id} className={`border-t border-[var(--admin-border)] cursor-pointer hover:bg-[var(--admin-hover,rgba(0,0,0,0.03))] ${r.id === selectedId ? 'font-semibold' : ''}`} onClick={() => setSelectedId(r.id)}>
                    <td className="py-2 pr-3 font-mono">{r.codigo}</td>
                    <td className="py-2 pr-3">{fmt(r.created_at)}</td>
                    <td className="py-2 pr-3">{String(r.dados_comuns?.nome_completo ?? '—')}{r.notas_internas ? ' ⚠︎' : ''}</td>
                    <td className="py-2 pr-3">{AI_REQUEST_PRODUCT_LABELS[r.produto] ?? r.produto}</td>
                    <td className="py-2 pr-3">{r.pais ?? '—'}</td>
                    <td className="py-2 pr-3"><span className={`admin-chip ${STATUS_CHIP[r.estado_pedido]}`}>{AI_REQUEST_STATUS_LABELS[r.estado_pedido]}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {selected && <RequestDetail key={selected.id + selected.estado_atualizado_em} request={selected} onSaved={load} onClose={() => setSelectedId(null)} />}
      </div>
    </AppLayout>
  )
}

function RequestDetail({ request, onSaved, onClose }: { request: AiRequest; onSaved: () => Promise<void>; onClose: () => void }) {
  const [estado, setEstado] = useState<AiRequestStatus>(request.estado_pedido)
  const [info, setInfo] = useState(request.info_em_falta ?? '')
  const [notas, setNotas] = useState(request.notas_internas ?? '')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [history, setHistory] = useState<AiRequestHistory[]>([])

  useEffect(() => {
    fetchAiRequestHistory({ data: { id: request.id } }).then(setHistory).catch(() => setHistory([]))
  }, [request.id])

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    try {
      const res = await saveAiRequestStatus({ data: { id: request.id, estado, infoEmFalta: info, notasInternas: notas } })
      setMessage(res.emailSent ? 'Estado guardado. Email enviado ao cliente.' : res.emailError ? `Estado guardado, mas o email falhou: ${res.emailError}` : 'Estado guardado.')
      await onSaved()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Não foi possível guardar.')
    } finally {
      setBusy(false)
    }
  }

  const contact = request.dados_comuns ?? {}
  return (
    <section className="admin-kpi-card space-y-5" aria-label={`Pedido ${request.codigo}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{request.codigo} · {AI_REQUEST_PRODUCT_LABELS[request.produto] ?? request.produto} {request.pais ? `· ${request.pais}` : ''}</h2>
          <p className="text-sm text-navy-400">Recebido {fmt(request.created_at)} · língua {request.lingua.toUpperCase()} · agente {request.agente ?? '—'}</p>
        </div>
        <button type="button" className="admin-btn admin-btn-secondary" onClick={onClose}>Fechar</button>
      </div>

      <form onSubmit={save} className="space-y-3">
        <div>
          <label htmlFor="ai-estado" className="block text-sm font-medium mb-1">Estado (visível ao cliente)</label>
          <select id="ai-estado" className="w-full sm:w-96 rounded-lg border border-[var(--admin-border)] p-3 text-sm" value={estado} onChange={(e) => setEstado(e.target.value as AiRequestStatus)}>
            {AI_REQUEST_STATUSES.map((s) => <option key={s} value={s}>{AI_REQUEST_STATUS_LABELS[s]}</option>)}
          </select>
        </div>
        {estado === 'pendente_cliente' && (
          <div>
            <label htmlFor="ai-info" className="block text-sm font-medium mb-1">Informação em falta (uma por linha — enviada ao cliente por email, na língua dele)</label>
            <textarea id="ai-info" rows={4} required className="w-full rounded-lg border border-[var(--admin-border)] p-3 text-sm" value={info} onChange={(e) => setInfo(e.target.value)} />
          </div>
        )}
        <div>
          <label htmlFor="ai-notas" className="block text-sm font-medium mb-1">Notas internas (nunca visíveis ao cliente)</label>
          <textarea id="ai-notas" rows={3} className="w-full rounded-lg border border-[var(--admin-border)] p-3 text-sm" value={notas} onChange={(e) => setNotas(e.target.value)} />
        </div>
        <button type="submit" disabled={busy} className="admin-btn admin-btn-primary disabled:opacity-50">{busy ? 'A guardar…' : 'Guardar estado'}</button>
        {message && <p role="status" className="text-sm">{message}</p>}
      </form>

      <div className="grid gap-5 lg:grid-cols-2 text-sm">
        <div className="space-y-2">
          <h3 className="font-semibold">Contacto</h3>
          <DataTree value={contact} />
          {request.pessoas_seguras && <><h3 className="font-semibold pt-3">Pessoas seguras</h3><DataTree value={request.pessoas_seguras} /></>}
        </div>
        <div className="space-y-2">
          <h3 className="font-semibold">Histórico</h3>
          {history.length === 0 ? <p>—</p> : (
            <ul className="space-y-1">
              {history.map((h, i) => (
                <li key={i}>{fmt(h.created_at)} — {AI_REQUEST_STATUS_LABELS[h.estado]}{h.email_enviado ? ' · email enviado' : ''} <span className="text-navy-400">({h.actor})</span></li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="space-y-2 text-sm">
        <h3 className="font-semibold">Respostas do questionário</h3>
        <DataTree value={request.dados_risco} />
      </div>
    </section>
  )
}
