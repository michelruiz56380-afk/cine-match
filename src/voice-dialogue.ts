import { useEffect, useRef, useState } from 'react'
import { speakFrench, speechRecognition } from './voice'

type VoicePhase = 'off' | 'speaking' | 'listening' | 'thinking' | 'paused'
type Recognition = InstanceType<NonNullable<ReturnType<typeof speechRecognition>>>

export function useVoiceDialogue(onAnswer: (text: string) => Promise<void>) {
  const [phase, setPhase] = useState<VoicePhase>('off')
  const [notice, setNotice] = useState('')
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
    setPhase('paused')
  }

  function listen() {
    if (!active.current || !Recognition) return
    const turn = ++generation.current
    const mic = new Recognition()
    recognition.current = mic
    let transcript = ''
    mic.lang = 'fr-FR'
    mic.continuous = true
    mic.interimResults = true
    mic.onresult = event => {
      if (turn !== generation.current) return
      const results = Array.from(event.results)
      const final = results.filter(result => result.isFinal !== false)
      transcript = final.map(result => result[0]?.transcript ?? '').join(' ').trim()
      if (silence.current) clearTimeout(silence.current)
      if (transcript && final.length === results.length) {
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
      if (silence.current) clearTimeout(silence.current)
      if (turn !== generation.current || !active.current) return
      if (!transcript) {
        pause('Je n’ai pas entendu ta réponse. Touche Reprendre pour continuer.')
        return
      }
      setPhase('thinking')
      void answer.current(transcript)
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

  function stop() {
    active.current = false
    generation.current++
    if (silence.current) clearTimeout(silence.current)
    recognition.current?.abort()
    window.speechSynthesis?.cancel()
    setNotice('')
    setPhase('off')
  }

  return { available: !!Recognition, phase, notice, start, resume, stop, pause, speak }
}
