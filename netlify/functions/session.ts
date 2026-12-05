import { catalogApi } from '../../server/api.ts'

export const config = {
  path: '/api/session',
  rateLimit: { windowLimit: 12, windowSize: 60, aggregateBy: ['ip'] },
}

export default function session(request: Request) {
  return catalogApi(request)
}
