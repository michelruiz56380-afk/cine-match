import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { Mic, Send, Square } from 'lucide-react'
import { catalogRequest } from './catalog'
import { demoMovies } from './demo'
import { isDemo, providers, setFeedback, type Movie, type Profile, type Provider } from './profile'
import { useVoiceDialogue } from './voice-dialogue'

type Step = 'film' | 'confirm' | 'why' | 'next' | 'platforms' | 'done'
type Message = { speaker: 'assistant' | 'you'; text: string }
const welcome = 'Quel film t’a vraiment marqué ? Donne-moi son titre.'

function normalize(value: string) {
  return value.toLocaleLowerCase('fr').normalize('NFD').replace(/\p{Diacritic}/gu, '')
}

function spokenPlatforms(value: string): Provider[] {
  const text = normalize(value)
  if (/\b(toutes|les trois)\b/.test(text)) return [...providers]
  return providers.filter(provider =>
    provider === 'Netflix' ? /netflix/.test(text) :
      provider === 'Prime Video' ? /prime|amazon/.test(text) : /disney/.test(text))
}

export function Conversation({ profile, setProfile, onTonight }: {
  profile: Profile
  setProfile: Dispatch<SetStateAction<Profile>>
  onTonight: () => void
}) {
  const [step, setStep] = useState<Step>('film')
  const [messages, setMessages] = useState<Message[]>([{ speaker: 'assistant', text: welcome }])
  const [input, setInput] = useState('')
  const [choices, setChoices] = useState<Movie[]>([])
  const [movie, setMovie] = useState<Movie | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState(profile.providers)
  const bottom = useRef<HTMLDivElement>(null)
  const voice = useVoiceDialogue(text => answer(text))
  const listening = voice.phase === 'listening'
  const voiceActive = voice.phase !== 'off' && voice.phase !== 'paused'

  useEffect(() => {
    if (messages.length > 1) bottom.current?.scrollIntoView?.({ block: 'nearest' })
  }, [messages.length])

  function say(text: string, next: Step) {
    setMessages(current => [...current, { speaker: 'assistant', text }])
    setStep(next)
    voice.speak(text)
  }

  function echo(text: string) {
    setMessages(current => [...current, { speaker: 'you', text }])
  }

  function finish(platforms: Provider[]) {
    setProfile(current => ({ ...current, providers: platforms, conversationReady: true }))
    say('Ton profil est enregistré. On cherche un film pour ce soir ?', 'done')
  }

  async function choose(choice: Movie) {
    setBusy(true)
    setError('')
    try {
      const details = isDemo ? choice : await catalogRequest<Movie>('movies/' + choice.id)
      echo(details.title)
      setMovie(details)
      say(`Qu’est-ce qui t’a plu dans ${details.title} ? L’histoire, l’ambiance, les personnages…`, 'why')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'La fiche du film est indisponible.')
      voice.pause('Tu peux reprendre la conversation après cette erreur.')
    } finally { setBusy(false) }
  }

  async function answer(value: string, currentStep = step) {
    const text = value.trim().slice(0, 300)
    if (!text || busy) return
    if (/^(stop|arrete|pause)[.!?]?$/.test(normalize(text))) { voice.stop(); return }
    setInput('')
    setError('')
    if (currentStep === 'film') {
      echo(text)
      setBusy(true)
      try {
        const query = text.replace(/^(j[’']ai (adoré|aimé)|le film qui m[’']a marqué est)\s+/i, '').slice(0, 120)
        const found = isDemo ? demoMovies.filter(item => normalize(item.title).includes(normalize(query)))
          : await catalogRequest<Movie[]>('movies/search?q=' + encodeURIComponent(query))
        const next = found.slice(0, 4)
        setChoices(next)
        if (!next.length) {
          say('Je n’ai pas trouvé ce titre. Essaie le titre seul ou donne-moi un autre film.', 'film')
        } else if (next.length === 1) {
          say(`Le film que tu as vu, c’est ${next[0].title}${next[0].year ? ', sorti en ' + next[0].year : ''} ?`, 'confirm')
        } else {
          const options = next.map((item, index) => `${index + 1}, ${item.title}${item.year ? ', ' + item.year : ''}`)
          say(`Lequel as-tu vu ? ${options.join('. ')}. Dis le numéro ou choisis le titre.`, 'confirm')
        }
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : 'La recherche est indisponible.')
        setInput(text)
        voice.pause('Tu peux reprendre la conversation après cette erreur.')
      } finally { setBusy(false) }
      return
    }
    if (step === 'confirm') {
      const words = normalize(text).replace(/[.!?]/g, '')
      const number = ['un', 'deux', 'trois', 'quatre'].indexOf(words) + 1 || Number(words.match(/\b[1-4]\b/)?.[0])
      const year = words.match(/\b\d{4}\b/)?.[0]
      const choice = choices[number - 1] ?? (year ? choices.find(item => String(item.year) === year) : undefined)
        ?? (choices.length === 1 && /^(oui|c'est ca|exact)$/.test(words) ? choices[0] : undefined)
      if (choice) await choose(choice)
      else if (/^(non|aucun|autre)/.test(words)) say('D’accord. Quel titre veux-tu essayer ?', 'film')
      else say('Dis le numéro du film ou sélectionne son titre. Tu peux aussi dire « aucun ».', 'confirm')
      return
    }
    if (step === 'why' && movie) {
      echo(text)
      setProfile(current => {
        const next = setFeedback(current, movie.id, { watched: 'watched', rating: 'loved' })
        return {
          ...next,
          movies: [...(current.movies ?? []).filter(item => item.id !== movie.id), movie],
          filmNotes: { ...current.filmNotes, [movie.id]: text },
        }
      })
      say('Je retiens ce que tu as aimé. Tu veux ajouter un autre film ou passer à tes plateformes ?', 'next')
      return
    }
    if (step === 'next') {
      if (/^(non|plateforme|passer|stop|termin)/.test(normalize(text))) {
        say('Sur quelles plateformes veux-tu chercher ? Netflix, Prime Video ou Disney Plus ?', 'platforms')
      } else if (/^(oui|autre|encore)\b/.test(normalize(text))) {
        say('Quel autre film t’a marqué ?', 'film')
      } else await answer(text, 'film')
      return
    }
    if (step === 'done') {
      if (/^(oui|ce soir|choisir|allons)/.test(normalize(text))) {
        voice.stop()
        onTonight()
      } else {
        say('Veux-tu que je cherche un film pour ce soir ? Dis « oui » pour continuer.', 'done')
      }
      return
    }
    if (step === 'platforms') {
      const platforms = spokenPlatforms(text)
      if (platforms.length) { echo(text); finish(platforms) }
      else say('Dis Netflix, Prime Video, Disney Plus ou « les trois ».', 'platforms')
    }
  }

  const question = [...messages].reverse().find(message => message.speaker === 'assistant')?.text ?? welcome
  return <section className="conversation" aria-label="Conversation sur tes goûts">
    <h1>Faisons connaissance</h1>
    <div className="dialogue" role="log" aria-live="polite">
      {messages.map((message, index) => <p key={index} className={message.speaker === 'you' ? 'request' : 'reply'}>{message.text}</p>)}
      <div ref={bottom} />
    </div>
    {step === 'confirm' && <div className="controls">
      {choices.map((choice, index) => <button key={choice.id} disabled={busy || listening} onClick={() => void choose(choice)}>
        {index + 1}. {choice.title}{choice.year ? ' (' + choice.year + ')' : ''}
      </button>)}
      <button disabled={busy || listening} onClick={() => say('Quel titre veux-tu essayer ?', 'film')}>Aucun de ces films</button>
    </div>}
    {step === 'next' && <div className="controls">
      <button disabled={listening} onClick={() => say('Quel autre film t’a marqué ?', 'film')}>Ajouter un film</button>
      <button disabled={listening} onClick={() => say('Sur quelles plateformes veux-tu chercher ? Netflix, Prime Video ou Disney Plus ?', 'platforms')}>Choisir mes plateformes</button>
    </div>}
    {step === 'platforms' && <div className="controls">
      {providers.map(provider => <button key={provider} disabled={listening} aria-pressed={selected.includes(provider)}
        onClick={() => setSelected(current => current.includes(provider) ? current.filter(item => item !== provider) : [...current, provider])}>{provider}</button>)}
      <button className="primary" disabled={!selected.length || listening} onClick={() => finish(selected)}>Enregistrer</button>
    </div>}
    <div className="voice-controls">
      {voice.available && <>
        <button className="primary" type="button" disabled={busy && !voiceActive} onClick={() => {
          if (voiceActive) voice.stop()
          else if (voice.phase === 'paused') voice.resume()
          else voice.start(question)
        }}>
          {voiceActive ? <Square size={20} /> : <Mic size={20} />}
          {voiceActive ? 'Mettre en pause' : voice.phase === 'paused' ? 'Reprendre au micro' : 'Parler avec CinéMatch'}
        </button>
        {voice.phase === 'speaking' && <p role="status">CinéMatch te parle…</p>}
        {listening && <p role="status">Je t’écoute…</p>}
        {voice.notice && <p role="status">{voice.notice}</p>}
      </>}
    </div>
    {step === 'done' ? <button className="primary" onClick={() => { voice.stop(); onTonight() }}>Choisir un film ce soir</button> : <>
      {busy && <p role="status">Je cherche le film…</p>}
      {error && <p role="alert">{error}</p>}
      <form onSubmit={event => { event.preventDefault(); void answer(input) }}>
        <label htmlFor="conversation-reply">{voice.available ? 'Ou écris ta réponse' : 'Réponds avec la dictée du clavier ou par écrit'}</label>
        <div className="entry"><input id="conversation-reply" value={input} maxLength={300} onChange={event => setInput(event.target.value)} />
          <button type="submit" className="primary" aria-label="Envoyer ma réponse" disabled={busy || listening || !input.trim()}><Send size={20} /></button></div>
      </form>
      <button disabled={busy || listening} onClick={onTonight}>Choisir un film maintenant</button>
    </>}
  </section>
}
