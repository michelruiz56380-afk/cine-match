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
})
