import { createServerFn } from '@tanstack/react-start'
import { requireRoleMiddleware } from '@/middleware/identity'
import { validateStatusUpdate } from './ai-requests'

export const fetchAiRequests = createServerFn({ method: 'GET' })
  .middleware([requireRoleMiddleware('admin')])
  .handler(async () => {
    const { listAiRequests } = await import('./ai-requests.server')
    return listAiRequests()
  })

export const fetchAiRequestHistory = createServerFn({ method: 'GET' })
  .middleware([requireRoleMiddleware('admin')])
  .inputValidator((data: { id: string }) => {
    if (!data || typeof data.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(data.id)) throw new Error('Pedido inválido.')
    return { id: data.id }
  })
  .handler(async ({ data }) => {
    const { getAiRequestHistory } = await import('./ai-requests.server')
    return getAiRequestHistory(data.id)
  })

export const saveAiRequestStatus = createServerFn({ method: 'POST' })
  .middleware([requireRoleMiddleware('admin')])
  .inputValidator(validateStatusUpdate)
  .handler(async ({ data, context }) => {
    const { updateAiRequestStatus } = await import('./ai-requests.server')
    return updateAiRequestStatus(data, context.user.email ?? context.user.id ?? 'admin')
  })
