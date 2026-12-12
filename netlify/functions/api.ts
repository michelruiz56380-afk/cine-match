import { getStore } from '@netlify/blobs'
import { defaultClient, handle } from '../../server/api.ts'
import type { KeyValue } from '../../server/store.ts'

export const config = {
  path: '/api/*',
  rateLimit: { windowLimit: 120, windowSize: 60, aggregateBy: ['ip'] },
}

function blobStore(): KeyValue {
  const store = getStore({ name: 'cinematch', consistency: 'strong' })
  return {
    get: key => store.get(key, { type: 'json' }),
    set: async (key, value) => { await store.setJSON(key, value) },
    delete: key => store.delete(key),
  }
}

export default function api(request: Request) {
  return handle(request, { store: blobStore(), client: defaultClient() })
}
