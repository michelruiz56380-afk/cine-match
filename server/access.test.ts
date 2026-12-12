import { describe, expect, it } from 'vitest'
import { handle } from './api.ts'
import { memoryStore } from './store.ts'

const origin = 'https://cinematch.example'

describe('accès sans mot de passe', () => {
  it('ouvre le profil sans connexion', async () => {
    const response = await handle(new Request(origin + '/api/state'), { store: memoryStore() })
    expect(response.status).toBe(200)
    expect((await response.json()).profile.version).toBe(2)
  })

  it('refuse les modifications envoyées depuis un autre site', async () => {
    const store = memoryStore()
    const post = (source?: string) => handle(new Request(origin + '/api/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(source ? { Origin: source } : {}) },
      body: JSON.stringify({ what: 'profile' }),
    }), { store })
    expect((await post('https://other.example')).status).toBe(403)
    expect((await post()).status).toBe(403)
    expect((await post(origin)).status).toBe(200)
  })
})
