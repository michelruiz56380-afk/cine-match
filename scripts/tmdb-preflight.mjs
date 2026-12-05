const token = process.env.TMDB_ACCESS_TOKEN
if (!token) {
  console.error('TMDB_ACCESS_TOKEN doit être fourni dans l’environnement serveur.')
  process.exit(1)
}

const titles = [
  ['Les Affranchis', 1990], ['Training Day', 2001], ['Le Parrain', 1972],
  ['Gladiator', 2000], ['Alien', 1979], ['Bohemian Rhapsody', 2018],
  ['Le Mans 66', 2019], ['La Méthode Williams', 2021], ['Gangs of New York', 2002],
  ['Interstellar', 2014], ['Blood Diamond', 2006], ['Le Haut du panier', 2022],
  ['The Irishman', 2019], ['Le Cercle des neiges', 2023], ['Rebel Ridge', 2024],
]

async function tmdb(path, params = {}) {
  const url = new URL(path, 'https://api.themoviedb.org')
  url.search = new URLSearchParams({ language: 'fr-FR', ...params })
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) throw new Error(`TMDB ${response.status} sur ${url.pathname}`)
  return response.json()
}

async function run() {
  const { results } = await tmdb('/3/watch/providers/movie', { watch_region: 'FR' })
  const names = ['Netflix', 'Amazon Prime Video', 'Disney Plus']
  const providers = names.map(name => {
    const matches = results.filter(provider => provider.provider_name === name)
    if (matches.length !== 1) throw new Error(`Fournisseur français à vérifier : ${name}`)
    return matches[0]
  })
  console.table(providers.map(({ provider_id, provider_name }) => ({ provider_id, provider_name })))
  const report = []
  let unresolved = 0
  for (const [title, year] of titles) {
    const { results: candidates } = await tmdb('/3/search/movie', { query: title, year: String(year), include_adult: 'false' })
    const matches = candidates.filter(movie => movie.release_date?.startsWith(String(year)) &&
      [movie.title, movie.original_title].some(name => name?.localeCompare(title, 'fr', { sensitivity: 'base' }) === 0))
    if (matches.length !== 1) {
      unresolved++
      report.push({ titre: title, année: year, disponibilité: 'Correspondance à confirmer' })
      continue
    }
    const { results: offers } = await tmdb(`/3/movie/${matches[0].id}/watch/providers`)
    const france = offers.FR ?? {}
    const namesFor = list => [...new Set((list ?? []).map(offer => offer.provider_name))].join(', ') || '—'
    const included = (france.flatrate ?? []).filter(offer => providers.some(provider => provider.provider_id === offer.provider_id))
    report.push({ titre: title, année: year, id: matches[0].id, inclus: namesFor(included),
      autresAbonnements: namesFor((france.flatrate ?? []).filter(offer => !included.includes(offer))),
      location: namesFor(france.rent), achat: namesFor(france.buy), audio: 'À vérifier' })
  }
  console.log(`France · vérification du ${new Date().toISOString()}`)
  console.table(report)
  if (unresolved) {
    console.error(`${unresolved} correspondance(s) à confirmer avant de valider les 15 titres.`)
    process.exitCode = 1
  }
}

try {
  await run()
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Le préflight TMDB a échoué.')
  process.exitCode = 1
}
