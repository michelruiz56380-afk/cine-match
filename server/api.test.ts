import { afterEach, describe, expect, it, vi } from 'vitest'
import { catalogApi } from './api.ts'
import { parseRequest } from './catalog.ts'

afterEach(() => vi.unstubAllEnvs())

const path = 'https://example.test/api/recommend'

describe('catalogue', () => {
  it('reconnaît une limite de durée stricte exprimée en heures et minutes', () => {
    expect(parseRequest('Un polar de moins de 2h30')).toMatchObject({ minutes: 149, genre: { label: 'Polar' } })
  })

  it('protège les routes de production et valide une demande authentifiée', async () => {
    const secret = 'local-test-secret-only-1234'
    vi.stubEnv('CINEMATCH_ACCESS_SECRET', secret)
    const denied = await catalogApi(new Request(path))
    expect(denied.status).toBe(401)
    const headers = {
      Authorization: 'Basic ' + Buffer.from('cinematch:' + secret).toString('base64'),
      'Content-Type': 'application/json',
    }
    const send = (payload: unknown) => catalogApi(new Request(path, { method: 'POST', headers, body: JSON.stringify(payload) }))
    expect((await send({ message: 'polar' })).status).toBe(400)

    const request = { message: 'polar', strictAudio: true, tastes: '', platforms: ['Netflix'], excluded: [], queued: [] }
    const response = await send(request)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual([])
    for (let index = 0; index < 28; index++) await send(request)
    expect((await send(request)).status).toBe(429)
  })
})
