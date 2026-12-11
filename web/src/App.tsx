import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { SignAvatar } from './avatar'
import type { HandTracker } from './hands/HandTracker'
import type { SignClassifier } from './recognition/SignClassifier'
import type { CameraDevices } from './recognition/useCamera'
import type { SpeechToText, TextToSpeech } from './speech'
import type { SentenceApi } from './sentence/SentenceApi'
import { About } from './ui/About'
import { BackIcon, CameraIcon, HandIcon, InfoIcon, SpeakerIcon } from './ui/icons'
import { RecordingPanel } from './ui/RecordingPanel'
import { SignerPanel } from './ui/SignerPanel'
import { TextToSign } from './ui/TextToSign'
import { useHashView } from './useHashView'

interface AppProps {
  avatar: SignAvatar
  speech?: SpeechToText
  camera?: CameraDevices
  handTracker?: HandTracker
  signClassifier?: SignClassifier
  voice?: TextToSpeech
  sentenceApi?: SentenceApi
}

/** As duas guias da conversa: quem sinaliza e quem fala. */
type Side = 'signer' | 'speaker'

const SIDES: Side[] = ['signer', 'speaker']

const TABS: Record<Side, { icon: ReactNode; label: string; lead: string }> = {
  signer: {
    icon: <HandIcon />,
    label: 'Libras → português',
    lead: 'Faça os sinais para a câmera e veja as palavras em português.',
  },
  speaker: {
    icon: <SpeakerIcon />,
    label: 'Português → Libras',
    lead: 'Digite ou fale uma frase e o avatar a sinaliza em Libras.',
  },
}

/**
 * Tela de conversa (ADR-0012) em duas guias: Libras → português (câmera) e
 * português → Libras (avatar VLibras).
 *
 * Nada carrega à toa: a guia de Libras abre primeiro, com a câmera desligada, e o avatar
 * só é baixado na primeira vez que a guia de português abre. Sair da guia de Libras
 * desmonta o painel da câmera, que desliga a câmera (ADR-0011); a guia de português
 * continua montada depois de aberta, para não perder a última frase.
 *
 * O avatar flutua fora do fluxo da página e só aparece na guia de português; o layout
 * reserva o lugar dele (coluna à direita no desktop, rodapé no celular).
 *
 * "Sobre e privacidade" (`#sobre`) substitui a conversa e também desliga a câmera.
 * "Gravar sequências" (`#gravar`, fora da navegação) é o modo de gravação da fase 3 (#51).
 */
export default function App({ avatar, speech, camera, handTracker, signClassifier, voice, sentenceApi }: AppProps) {
  const view = useHashView()
  const heading = useRef<HTMLHeadingElement>(null)
  const firstRender = useRef(true)
  const [side, setSide] = useState<Side>('signer')
  const [speakerOpened, setSpeakerOpened] = useState(false)
  const tabs = useRef<Record<Side, HTMLButtonElement | null>>({ signer: null, speaker: null })

  const avatarVisible = view === 'conversation' && side === 'speaker'

  // Ao trocar de tela, leva o foco para o título dela (leitores de tela anunciam a mudança).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    heading.current?.focus()
  }, [view])

  // A janela do VLibras é do widget, fora do React: o CSS a esconde fora da guia de português.
  useEffect(() => {
    const root = document.documentElement
    root.toggleAttribute('data-avatar-hidden', !avatarVisible)
    return () => root.removeAttribute('data-avatar-hidden')
  }, [avatarVisible])

  const select = (next: Side) => {
    setSide(next)
    if (next === 'speaker') setSpeakerOpened(true)
  }

  // Ativação manual (padrão de abas da WAI-ARIA): as setas só movem o foco, e Enter, Espaço
  // ou o clique trocam de guia. Trocar desliga a câmera ou baixa o avatar, então não acontece
  // só de passar o foco.
  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, current: Side) => {
    const index = SIDES.indexOf(current)
    const targets: Partial<Record<string, Side>> = {
      ArrowRight: SIDES[(index + 1) % SIDES.length],
      ArrowLeft: SIDES[(index - 1 + SIDES.length) % SIDES.length],
      Home: SIDES[0],
      End: SIDES[SIDES.length - 1],
    }
    const target = targets[event.key]
    if (!target) return
    event.preventDefault()
    tabs.current[target]?.focus()
  }

  return (
    <div className={`app${avatarVisible ? ' app--avatar' : ''}`}>
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <HandIcon />
          </span>
          <div>
            <h1>TraduzLibra</h1>
            <p>Conversa entre Libras e português.</p>
          </div>
        </div>
        {view === 'conversation' ? (
          <a className="header-link" href="#sobre">
            <InfoIcon />
            <span>Sobre e privacidade</span>
          </a>
        ) : (
          <a className="header-link" href="#">
            <BackIcon />
            <span>Voltar para a conversa</span>
          </a>
        )}
      </header>

      {view === 'record' ? (
        <main aria-labelledby="record-title">
          <section className="panel">
            <h2 id="record-title" className="panel-title" ref={heading} tabIndex={-1}>
              <CameraIcon />
              <span>Gravar sequências</span>
            </h2>
            <RecordingPanel devices={camera} handTracker={handTracker} />
          </section>
        </main>
      ) : view === 'about' ? (
        <main aria-labelledby="about-title">
          <section className="panel">
            <h2 id="about-title" className="panel-title" ref={heading} tabIndex={-1}>
              <InfoIcon />
              <span>Sobre e privacidade</span>
            </h2>
            <About />
          </section>
        </main>
      ) : (
        <main className="conversation">
          <h2 className="visually-hidden" ref={heading} tabIndex={-1}>
            Conversa
          </h2>

          <div className="tabs" role="tablist" aria-label="Direção da tradução">
            {SIDES.map((id) => (
              <button
                key={id}
                ref={(el) => {
                  tabs.current[id] = el
                }}
                type="button"
                role="tab"
                id={`tab-${id}`}
                className="tab"
                aria-selected={side === id}
                aria-controls={`panel-${id}`}
                tabIndex={side === id ? 0 : -1}
                onClick={() => select(id)}
                onKeyDown={(event) => onTabKeyDown(event, id)}
              >
                {TABS[id].icon}
                <span>{TABS[id].label}</span>
              </button>
            ))}
          </div>

          <div
            role="tabpanel"
            id="panel-signer"
            aria-labelledby="tab-signer"
            className="panel panel--signer"
            hidden={side !== 'signer'}
          >
            {side === 'signer' && (
              <>
                <p className="panel-lead">{TABS.signer.lead}</p>
                <SignerPanel devices={camera} handTracker={handTracker} signClassifier={signClassifier} voice={voice} sentenceApi={sentenceApi} />
              </>
            )}
          </div>

          <div
            role="tabpanel"
            id="panel-speaker"
            aria-labelledby="tab-speaker"
            className="panel panel--speaker"
            hidden={side !== 'speaker'}
          >
            {speakerOpened && (
              <>
                <p className="panel-lead">{TABS.speaker.lead}</p>
                <TextToSign avatar={avatar} speech={speech} active={side === 'speaker'} />
              </>
            )}
          </div>
        </main>
      )}
    </div>
  )
}
