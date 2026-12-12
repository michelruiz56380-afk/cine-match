import type { FilmEntry, Profile } from '../src/types.ts'
import { posterUrl, searchTitle, year } from './tmdb.ts'

type Seed = { query: string; year: number; patch: Partial<FilmEntry> }
const loved = { watched: 'yes', rating: 'adore' } as const
const liked = { watched: 'yes', rating: 'aime' } as const
const want = { watched: 'no', intent: 'want' } as const
const no = { intent: 'not_interested' } as const

/** Michel's starting list from the specification (section 3). */
export const initialFilms: Seed[] = [
  ...([
    ['Les Affranchis', 1990], ['Training Day', 2001], ['Le Parrain', 1972], ['Gladiator', 2000], ['Alien', 1979],
    ['Bohemian Rhapsody', 2018], ['Le Mans 66', 2019], ['La Méthode Williams', 2021], ['Gangs of New York', 2002],
    ['Interstellar', 2014], ['Blood Diamond', 2006], ['Le Haut du panier', 2022], ['Apollo 13', 1995],
  ] as const).map(([query, y]) => ({ query, year: y, patch: loved })),
  ...([
    ['The Irishman', 2019], ['Un homme d’exception', 2001], ['The Blind Side', 2009], ['Les Nageuses', 2022],
  ] as const).map(([query, y]) => ({ query, year: y, patch: liked })),
  ...([
    ['Le Cercle des neiges', 2023], ['À l’Ouest, rien de nouveau', 2022], ['Les Sept de Chicago', 2020], ['Nyad', 2023],
    ['Le Blues de Ma Rainey', 2020], ['Maestro', 2023], ['Frankenstein', 2025], ['La Bataille de l’Escaut', 2020],
    ['Rebel Ridge', 2024], ['Outlaw King', 2018], ['Les Deux Papes', 2019], ['Le Photographe de Mauthausen', 2018],
    ['The Killer', 2023], ['Spaceman', 2024], ['The Dig', 2021],
  ] as const).map(([query, y]) => ({ query, year: y, patch: want })),
  ...([
    ['Le Garçon qui dompta le vent', 2019], ['The Highwaymen', 2019], ['The Last Kingdom : Sept rois doivent mourir', 2023],
  ] as const).map(([query, y]) => ({ query, year: y, patch: no })),
]

export const initialHypotheses = [
  'destins exceptionnels', 'immersion historique', 'compétition', 'mafia', 'science-fiction mature',
  'compétence technique', 'transmission', 'survie',
]

/** Resolves the starting list against TMDB and adds it to the profile. Unresolved titles are returned. */
export async function seedProfile(profile: Profile) {
  const missing: string[] = []
  const now = new Date().toISOString()
  for (let index = 0; index < initialFilms.length; index += 10) {
    await Promise.all(initialFilms.slice(index, index + 10).map(async seed => {
      const results = await searchTitle(seed.query, seed.year).catch(() => [])
      const match = results.find(movie => Math.abs(year(movie) - seed.year) <= 1)
      if (!match) { missing.push(seed.query); return }
      profile.films[match.id] ??= {
        id: match.id, title: match.title, year: year(match), poster: posterUrl(match.poster_path), ...seed.patch, updatedAt: now,
      }
    }))
  }
  if (!profile.hypotheses.length) profile.hypotheses = [...initialHypotheses]
  if (!profile.summary) profile.summary = 'Grands récits portés par des personnages forts : polars et films de mafia, ' +
    'destins réels exceptionnels, aventures historiques, science-fiction adulte, compétition et dépassement.'
  profile.seeded = true
  return missing
}
