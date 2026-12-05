import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { Mic, Send, Square } from 'lucide-react'
import { catalogRequest } from './catalog'
import { isDemo, providers, type Profile, type Provider } from './profile'
import { emptyTastes, localTasteTurn, type TasteTurn } from './taste-dialogue'
import { useVoiceDialogue } from './voice-dialogue'

type Message = { speaker: 'assistant' | 'you'; text: string }
const welcome = 'Parle-moi de tes goûts au cinéma. Dis-moi ce que tu aimes, ce que tu évites, et cite des films si tu veux. Tu peux tout me dire d’un coup.'

export function Conversation({ profile, setProfile, onTonight }: {
  profile: Profile
  setProfile: Dispatch<SetStateAction<Profile>>
  onTonight: () => void
}) {
  const opening = profile.conversationTastes
    ? 'Qu’est-ce que tu voudrais ajouter ou corriger dans tes goûts au cinéma ?'
    : welcome
  const [messages, setMessages] = useState<Message[]>([{ speaker: 'assistant', text: opening }])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [agent, setAgent] = useState<boolean | null>(isDemo ? false : null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState('')
  const bottom = useRef<HTMLDivElement>(null)
  const voice = useVoiceDialogue(text => answer(text))
  const listening = voice.phase === 'listening'
  const draft = [voice.transcript.confirmed, voice.transcript.interim].filter(Boolean).join(' ')
  const voiceActive = voice.phase !== 'off' && voice.phase !== 'paused'
  const tastes = profile.conversationTastes ?? emptyTastes

  useEffect(() => {
    if (isDemo) return
    let mounted = true
    void catalogRequest<{ available: boolean }>('tastes')
      .then(result => { if (mounted) setAgent(result.available) })
      .catch(() => {
        if (mounted) {
          setAgent(false)
          setError('Impossible de vérifier la connexion au modèle IA.')
        }
      })
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    if (messages.length > 1) bottom.current?.scrollIntoView?.({ block: 'nearest' })
  }, [messages.length, draft, pending])

  function finish() {
    voice.stop()
    setProfile(current => ({ ...current, conversationReady: true }))
    onTonight()
  }

  async function answer(value: string) {
    const text = value.trim().slice(0, 1100)
    if (!text || busy) return
    const command = text.toLocaleLowerCase('fr').replace(/[.!?]+$/, '')
    if (/^(stop|arrête|pause)$/.test(command)) { voice.stop(); return }
    if (/^(c’est bon|c'est bon|ça suffit|choisir un film|passons à ce soir|ce soir)$/.test(command)) {
      finish()
      return
    }
    const history: Message[] = [...messages, { speaker: 'you', text }]
    setInput('')
    setPending(text)
    setBusy(true)
    setError('')
    let turn: TasteTurn
    try {
      turn = !isDemo ? await catalogRequest<TasteTurn>('tastes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ history: history.slice(-6), profile: tastes }),
      }) : localTasteTurn(tastes, text)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'La réponse IA a échoué.')
      setInput(text)
      voice.stop()
      return
    } finally {
      setBusy(false)
      setPending('')
    }
    setProfile(current => ({ ...current, conversationTastes: turn.profile }))
    setMessages([...history, { speaker: 'assistant', text: turn.reply }])
    voice.speak(turn.reply)
  }

  function toggleProvider(provider: Provider) {
    setProfile(current => ({
      ...current,
      providers: current.providers.includes(provider)
        ? current.providers.filter(value => value !== provider)
        : [...current.providers, provider],
    }))
  }

  const question = [...messages].reverse().find(message => message.speaker === 'assistant')?.text ?? opening
  const hasTastes = !!(tastes.likes.length || tastes.avoids.length || tastes.titles.length)

  return <section className="conversation" aria-label="Conversation sur tes goûts">
    <h1>Parle-moi de cinéma</h1>
    {isDemo && <p>Mode démonstration · profil guidé</p>}
    {!isDemo && agent === false && <p>Le modèle IA est indisponible pour le moment.</p>}
    <div className="dialogue" role="log" aria-live="polite">
      {messages.map((message, index) => <p key={index} className={message.speaker === 'you' ? 'request' : 'reply'}>{message.text}</p>)}
      {pending && <p className="request">{pending}</p>}
      {listening && draft && <div className="request live-transcript" aria-label="Transcription en direct" aria-live="off">
        {voice.transcript.confirmed}{voice.transcript.confirmed && voice.transcript.interim ? ' ' : ''}
        <span>{voice.transcript.interim}</span>
      </div>}
      <div ref={bottom} />
    </div>
    <div className="voice-controls">
      {voice.available && <>
        <button className="primary" type="button" disabled={busy && !voiceActive} onClick={() => {
          if (voiceActive) {
            if (listening && draft) setInput(draft.slice(0, 1100))
            voice.stop()
          }
          else if (voice.phase === 'paused') voice.resume()
          else voice.start(question)
        }}>
          {voiceActive ? <Square size={20} /> : <Mic size={20} />}
          {voiceActive ? 'Mettre en pause' : voice.phase === 'paused' ? 'Reprendre au micro' : 'Parler avec CinéMatch'}
        </button>
        {voice.phase === 'speaking' && <p role="status">CinéMatch te parle…</p>}
        {listening && <>
          <p className="mic-status" role="status"><span className={voice.speaking ? 'mic-dot is-speaking' : 'mic-dot'} aria-hidden="true" />
            {voice.finishing ? 'Envoi en cours…' : voice.speaking ? 'Parole détectée' : 'Micro ouvert'}
          </p>
          <button type="button" disabled={!draft || voice.finishing} onClick={voice.finish}>J’ai fini</button>
        </>}
        {voice.notice && <p role="status">{voice.notice}</p>}
      </>}
    </div>
    {busy && <p role="status">Je rassemble ce que tu m’as dit…</p>}
    {error && <p role="alert">{error}</p>}
    <form onSubmit={event => {
      event.preventDefault()
      if (voiceActive) voice.stop()
      void answer(input)
    }}>
      <label htmlFor="conversation-reply">{voice.available ? 'Ou écris ce que tu aimes' : 'Dictée du clavier ou réponse écrite'}</label>
      <div className="entry"><textarea id="conversation-reply" value={input} maxLength={1100} disabled={busy}
        onChange={event => setInput(event.target.value)} />
        <button type="submit" className="primary" aria-label="Envoyer ma réponse" disabled={busy || !input.trim()}><Send size={20} /></button></div>
    </form>
    {hasTastes && <fieldset><legend>Mes plateformes pour ce soir</legend><div className="controls">
      {providers.map(provider => <button key={provider} aria-pressed={profile.providers.includes(provider)}
        onClick={() => toggleProvider(provider)}>{provider}</button>)}
    </div></fieldset>}
    <button disabled={busy} onClick={finish}>{hasTastes ? 'Utiliser ce profil pour ce soir' : 'Choisir un film maintenant'}</button>
  </section>
}
