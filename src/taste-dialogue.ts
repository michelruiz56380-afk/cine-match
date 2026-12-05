export type TasteSummary = { likes: string[]; avoids: string[]; titles: string[] }
export type TasteTurn = { profile: TasteSummary; reply: string }
export const emptyTastes: TasteSummary = { likes: [], avoids: [], titles: [] }

const terms = [
  'histoires? vraies?', 'science[- ]fiction', 'polars?', 'thrillers?', 'comedies?',
  'films? historiques?', 'aventures?', 'horreur', 'action', 'drames?', 'documentaires?',
  'suspense', 'humour', 'personnages? complexes?', 'rythme lent', 'rythme soutenu',
  'films? violents?', 'films? tristes?', 'films? de guerre', 'biopics?',
  'mafia', 'romances?', 'films? d.animation',
]
const termPattern = new RegExp('\\b(?:' + terms.join('|') + ')\\b', 'g')

function folded(value: string) {
  return value.toLocaleLowerCase('fr').normalize('NFD').replace(/\p{Diacritic}/gu, '')
}

function unique(values: string[]) {
  return [...new Map(values.map(value => [folded(value), value])).values()].slice(-12)
}

export function localTasteTurn(previous: TasteSummary, text: string): TasteTurn {
  let likes = previous.likes
  let avoids = previous.avoids
  let titles = previous.titles
  for (const piece of text.split(/[.!?;]|\bmais\b|\bpar contre\b/i)) {
    const clause = folded(piece)
    const matches = [...clause.matchAll(termPattern)].map(match => piece.slice(match.index, match.index + match[0].length).toLowerCase())
    const negative = /\b(pas|evite|deteste|supporte mal|sauf|moins fan)\b/.test(clause)
    if (negative) {
      avoids = unique([...avoids, ...matches])
      likes = likes.filter(value => !matches.some(match => folded(match) === folded(value)))
    } else {
      likes = unique([...likes, ...matches])
      avoids = avoids.filter(value => !matches.some(match => folded(match) === folded(value)))
    }
    const quoted = [...piece.matchAll(/[«“"]([^»”"]{2,90})[»”"]/g)].map(match => match[1].trim())
    const example = piece.match(/(?:comme|par exemple|parmi mes films préférés\s*[:：]|j[’']ai adoré|j[’']ai beaucoup aimé)\s+([^«“"]{2,150})/i)?.[1]
    const named = example?.split(/,|\s+et\s+/i).map(title => title.trim())
      .filter(title => /^[A-ZÉÈÀÇ0-9]/.test(title) && title.split(/\s+/).length <= 9) ?? []
    if (!negative) titles = unique([...titles, ...quoted, ...named])
  }
  const profile = { likes, avoids, titles }
  const summary = [
    likes.length && 'tu aimes ' + likes.join(', '),
    avoids.length && 'tu préfères éviter ' + avoids.join(', '),
    titles.length && 'tu cites ' + titles.join(', '),
  ].filter(Boolean).join('. ')
  const reply = summary ? 'Voilà ce que je retiens : ' + summary + '.'
    : 'Quel genre d’histoire ou d’ambiance te plaît ? Tu peux aussi citer un ou plusieurs films ensemble.'
  return { profile, reply }
}

export function isTasteTurn(value: unknown): value is TasteTurn {
  if (!value || typeof value !== 'object' || !('profile' in value) || !('reply' in value)) return false
  if (typeof value.reply !== 'string' || value.reply.length < 1 || value.reply.length > 650 ||
      !value.profile || typeof value.profile !== 'object') return false
  const profile = value.profile as Partial<TasteSummary>
  return [profile.likes, profile.avoids, profile.titles].every(group => Array.isArray(group) &&
    group.length <= 12 && group.every(item => typeof item === 'string' && item.trim().length > 0 && item.length <= 90))
}
