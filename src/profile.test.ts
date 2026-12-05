import { describe, expect, it } from 'vitest'
import { demoMovies } from './demo'
import { defaultProfile, readProfile, selectDemo, setFeedback } from './profile'

describe('profil de démonstration', () => {
  it('conserve les statuts indépendants après rechargement', () => {
    const profile = setFeedback(defaultProfile, -1, { watched: 'unsure', intent: 'rejected' })
    expect(readProfile({ getItem: () => JSON.stringify(profile) }).feedback[-1])
      .toEqual({ watched: 'unsure', rating: 'unknown', intent: 'rejected' })
  })
  it('revient aux valeurs initiales si le stockage est illisible', () => {
    expect(readProfile({ getItem: () => '{' })).toEqual(defaultProfile)
  })
})

describe('sélection de démonstration', () => {
  it('limite les résultats et exclut les films vus, refusés et déjà présentés', () => {
    const profile = setFeedback(setFeedback(defaultProfile, -1, { watched: 'watched' }), -2, { intent: 'rejected' })
    expect(selectDemo(demoMovies, profile, 'Me laisser surprendre', [-3]).map(movie => movie.id)).toEqual([-4, -5, -6])
    expect(selectDemo(demoMovies, defaultProfile, 'Me laisser surprendre', [])).toHaveLength(3)
  })
  it('applique le genre, la plateforme, la durée et le filtre audio', () => {
    const profile = { ...defaultProfile, providers: ['Netflix' as const] }
    expect(selectDemo(demoMovies, profile, 'Une histoire vraie, moins de 2 h', []).map(movie => movie.id)).toEqual([-1])
    expect(selectDemo(demoMovies, profile, 'Une histoire vraie, moins de 112 min', [])).toEqual([])
    expect(selectDemo(demoMovies, { ...profile, strictAudio: true }, 'Un polar', [])).toEqual([])
  })
  it('garde les films à voir éligibles et les priorise', () => {
    const profile = setFeedback(defaultProfile, -6, { intent: 'queued' })
    expect(selectDemo(demoMovies, profile, 'Me laisser surprendre', [])[0]?.id).toBe(-6)
  })
})
