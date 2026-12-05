import { afterEach, describe, expect, it, vi } from 'vitest'
import { catalogApi } from './api.ts'
import { emptyTastes } from '../src/taste-dialogue.ts'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('agent de conversation', () => {
  it('distingue le mode guidé du modèle effectivement configuré et valide sa réponse', async () => {
    const url = 'http://localhost/api/tastes'
    vi.stubEnv('GEMINI_API_KEY', '')
    vi.stubEnv('GEMINI_MODEL', '')
    expect(await (await catalogApi(new Request(url), false)).json()).toEqual({ available: false })

    vi.stubEnv('GEMINI_API_KEY', 'cle-de-test-fictive')
    vi.stubEnv('GEMINI_MODEL', 'gemini-modele-fictif')
    const result = {
      profile: { likes: ['science-fiction', 'polars'], avoids: ['horreur'], titles: ['Interstellar', 'Zodiac'] },
      reply: 'Je retiens tes goûts pour la science-fiction et les polars.',
    }
    const model = vi.fn(async () => Response.json({
      candidates: [{ content: { parts: [{ text: JSON.stringify(result) }] } }],
    }))
    vi.stubGlobal('fetch', model)
    const response = await catalogApi(new Request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profile: emptyTastes,
        history: [{ speaker: 'you', text: 'Interstellar, Zodiac et pas de films d’horreur.' }],
      }),
    }), false)
    expect(await response.json()).toEqual(result)
    expect(model).toHaveBeenCalledOnce()
  })
  it.each([
    [400, 'API_KEY_INVALID', 503, 'refuse l’accès'],
    [404, 'NOT_FOUND', 503, 'est introuvable'],
    [429, 'RESOURCE_EXHAUSTED', 429, 'quota Gemini'],
  ])('explique une erreur Gemini %i sans afficher les données du fournisseur', async (upstream, reason, status, message) => {
    vi.stubEnv('GEMINI_API_KEY', 'cle-de-test-fictive')
    vi.stubEnv('GEMINI_MODEL', 'gemini-modele-fictif')
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      error: { message: 'detail-interne-qui-ne-doit-pas-sortir', details: [{ reason }] },
    }, { status: upstream })))
    const response = await catalogApi(new Request('http://localhost/api/tastes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile: emptyTastes, history: [{ speaker: 'you', text: 'J’aime les romans adaptés au cinéma.' }] }),
    }), false)
    expect(response.status).toBe(status)
    const result = await response.text()
    expect(result).toContain(message)
    expect(result).not.toContain('detail-interne')
  })

})
