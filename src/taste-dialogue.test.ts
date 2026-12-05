import { describe, expect, it } from 'vitest'
import { emptyTastes, isTasteTurn, localTasteTurn } from './taste-dialogue'

describe('réponse libre sur les goûts', () => {
  it('retient plusieurs genres et films ainsi qu’un genre évité dans la même réponse', () => {
    const turn = localTasteTurn(emptyTastes,
      'J’aime les polars et la science-fiction, comme Interstellar et Zodiac, mais je déteste l’horreur.')
    expect(turn.profile).toEqual({ likes: ['polars', 'science-fiction'], avoids: ['horreur'], titles: ['Interstellar', 'Zodiac'] })
    expect(turn.reply).not.toContain('?')
  })

  it('tient compte d’une correction et pose une question si la réponse est vague', () => {
    const first = localTasteTurn(emptyTastes, 'J’aime les polars.')
    expect(localTasteTurn(first.profile, 'Finalement, je n’aime pas les polars.').profile)
      .toEqual({ likes: [], avoids: ['polars'], titles: [] })
    expect(localTasteTurn(emptyTastes, 'Je ne sais pas trop.').reply).toContain('?')
  })

  it('refuse une réponse modèle mal structurée', () => {
    expect(isTasteTurn({ profile: { likes: [42], titles: [], avoids: [] }, reply: 'Résumé' })).toBe(false)
    expect(isTasteTurn({ profile: emptyTastes, reply: 'Résumé' })).toBe(true)
  })
})
