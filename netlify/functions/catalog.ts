import { catalogApi } from '../../server/api.ts'

export const config = {
  path: ['/api/movies/search', '/api/movies/:id', '/api/recommend', '/api/tastes'],
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip'] },
}

export default function catalog(request: Request) {
  return catalogApi(request)
}
