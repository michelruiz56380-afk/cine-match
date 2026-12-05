import { afterEach, describe, expect, it, vi } from 'vitest'
import { catalogApi } from './api.ts'

const origin = 'https://cinematch.example'
const secret = 'local-session-test-secret-1234'
const session = origin + '/api/session'
const recommend = origin + '/api/recommend'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

function signIn(password: string, remember: boolean, source = origin) {
  return catalogApi(new Request(session, {
    method: 'POST',
    headers: { Origin: source, 'Content-Type': 'application/json' },
    body: JSON.stringify({ password, remember }),
  }))
}

describe('session de production', () => {
  it('refuse les mots de passe incorrects et les connexions depuis un autre site', async () => {
    vi.stubEnv('CINEMATCH_ACCESS_SECRET', secret)
    expect((await signIn('incorrect', true)).status).toBe(401)
    expect((await signIn(secret, true, 'https://other.example')).status).toBe(403)
  })

  it('protège le cookie, autorise le catalogue et expire après 30 jours', async () => {
    vi.stubEnv('CINEMATCH_ACCESS_SECRET', secret)
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-05T12:00:00Z'))
    const response = await signIn(secret, true)
    expect(response.status).toBe(200)
    const cookie = response.headers.get('set-cookie')!
    expect(cookie).toContain('Secure; HttpOnly; SameSite=Strict; Max-Age=2592000')
    const credential = cookie.split(';')[0]
    const payload = { message: 'polar', strictAudio: true, tastes: '', platforms: ['Netflix'], excluded: [], queued: [] }
    const send = (value: string) => catalogApi(new Request(recommend, {
      method: 'POST',
      headers: { Cookie: value, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }))
    expect((await send(credential)).status).toBe(200)
    expect((await send(credential + 'x')).status).toBe(401)
    vi.setSystemTime(new Date('2027-01-04T12:00:00Z'))
    expect((await send(credential)).status).toBe(401)
  })

  it('permet une session sans persistance puis efface le cookie à la déconnexion', async () => {
    vi.stubEnv('CINEMATCH_ACCESS_SECRET', secret)
    expect((await signIn(secret, false)).headers.get('set-cookie')).not.toContain('Max-Age')
    const response = await catalogApi(new Request(session, { method: 'DELETE', headers: { Origin: origin } }))
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0')
  })
})
