import { useEffect, useRef, useState } from 'react'
import { speakFrench, speechRecognition } from './voice'

type VoicePhase = 'off' | 'speaking' | 'listening' | 'thinking' | 'paused'
type Recognition = InstanceType<NonNullable<ReturnType<typeof speechRecognition>>>

export function useVoiceDialogue(onAnswer: (text: string) => Promise<void>) {
  const [phase, setPhase] = useState<VoicePhase>('off')
  const [notice, setNotice] = useState('')
  const [transcript, setTranscript] = useState({ confirmed: '', interim: '' })
  const [speaking, setSpeaking] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const manualFinish = useRef(false)
  const active = useRef(false)
  const generation = useRef(0)
  const recognition = useRef<Recognition | null>(null)
  const answer = useRef(onAnswer)
  const silence = useRef<ReturnType<typeof setTimeout> | null>(null)
  const Recognition = speechRecognition()

  useEffect(() => { answer.current = onAnswer }, [onAnswer])
  useEffect(() => () => {
    active.current = false
    generation.current++
    if (silence.current) clearTimeout(silence.current)
    recognition.current?.abort()
    window.speechSynthesis?.cancel()
  }, [])

  function pause(message: string) {
    active.current = false
    setNotice(message)
    setSpeaking(false)
    setFinishing(false)
    setPhase('paused')
  }

  function listen() {
    if (!active.current || !Recognition) return
    const turn = ++generation.current
    const mic = new Recognition()
    recognition.current = mic
    let confirmed = ''
    let interim = ''
    manualFinish.current = false
    setTranscript({ confirmed, interim })
    setSpeaking(false)
    setFinishing(false)
    mic.lang = 'fr-FR'
    mic.continuous = true
    mic.interimResults = true
    mic.onspeechstart = () => {
      if (turn !== generation.current || !active.current) return
      setSpeaking(true)
      if (silence.current) clearTimeout(silence.current)
    }
    mic.onspeechend = () => {
      if (turn === generation.current) setSpeaking(false)
    }
    mic.onresult = event => {
      if (turn !== generation.current) return
      const results = Array.from(event.results)
      const join = (final: boolean) => results.filter(result => (result.isFinal !== false) === final)
        .map(result => result[0]?.transcript?.trim() ?? '').filter(Boolean).join(' ')
      confirmed = join(true)
      interim = join(false)
      setTranscript({ confirmed, interim })
      if (interim) setSpeaking(true)
      if (silence.current) clearTimeout(silence.current)
      if (confirmed && !interim && !manualFinish.current) {
        silence.current = setTimeout(() => {
          if (turn === generation.current && active.current) mic.stop()
        }, 3800)
      }
    }
    mic.onerror = event => {
      if (turn !== generation.current) return
      pause(event.error === 'not-allowed' || event.error === 'service-not-allowed'
        ? 'Le navigateur bloque la reprise du micro. Tu peux reprendre en touchant le bouton ou utiliser la dictée du clavier.'
        : 'Je n’ai pas entendu ta réponse. Touche Reprendre pour continuer.')
    }
    mic.onend = () => {
      if (turn !== generation.current || !active.current) return
      if (silence.current) clearTimeout(silence.current)
      setSpeaking(false)
      setFinishing(false)
      const text = manualFinish.current ? [confirmed, interim].filter(Boolean).join(' ') : confirmed
      if (!text) {
        pause('Je n’ai pas entendu ta réponse. Touche Reprendre pour continuer.')
        return
      }
      setPhase('thinking')
      setTranscript({ confirmed: '', interim: '' })
      void answer.current(text)
    }
    try {
      mic.start()
      setPhase('listening')
    } catch {
      pause('Touche Reprendre pour réactiver le micro, ou utilise la dictée du clavier.')
    }
  }

  function speak(question: string) {
    if (!active.current) return
    const turn = ++generation.current
    setPhase('speaking')
    speakFrench(question, () => {
      if (turn === generation.current && active.current) listen()
    })
  }

  function start(question: string) {
    active.current = true
    setNotice('')
    speak(question)
  }

  function resume() {
    active.current = true
    setNotice('')
    listen()
  }

  function finish() {
    if (phase !== 'listening' || manualFinish.current || !recognition.current) return
    manualFinish.current = true
    if (silence.current) clearTimeout(silence.current)
    setFinishing(true)
    recognition.current.stop()
  }

  function stop() {
    active.current = false
    generation.current++
    if (silence.current) clearTimeout(silence.current)
    recognition.current?.abort()
    window.speechSynthesis?.cancel()
    setNotice('')
    setTranscript({ confirmed: '', interim: '' })
    setSpeaking(false)
    setFinishing(false)
    setPhase('off')
  }

  return { available: !!Recognition, phase, notice, transcript, speaking, finishing, start, resume, stop, finish, speak }
}
