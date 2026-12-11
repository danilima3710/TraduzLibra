import { useEffect, useRef } from 'react'
import type { SignAvatar } from './avatar'
import type { HandTracker } from './hands/HandTracker'
import type { SignClassifier } from './recognition/SignClassifier'
import type { CameraDevices } from './recognition/useCamera'
import type { SpeechToText } from './speech'
import { About } from './ui/About'
import { BackIcon, HandIcon, InfoIcon, SpeakerIcon } from './ui/icons'
import { SignerPanel } from './ui/SignerPanel'
import { TextToSign } from './ui/TextToSign'
import { useHashView } from './useHashView'

interface AppProps {
  avatar: SignAvatar
  speech?: SpeechToText
  camera?: CameraDevices
  handTracker?: HandTracker
  signClassifier?: SignClassifier
}

/**
 * Tela única de conversa (ADR-0012): de um lado quem sinaliza, do outro quem fala.
 * O avatar VLibras flutua fora do fluxo da página; o layout reserva o lugar dele
 * (coluna à direita no desktop, rodapé no celular).
 *
 * "Sobre e privacidade" (`#sobre`) substitui a conversa: sair dela desmonta o painel
 * da câmera, que desliga a câmera (ADR-0011).
 */
export default function App({ avatar, speech, camera, handTracker, signClassifier }: AppProps) {
  const view = useHashView()
  const heading = useRef<HTMLHeadingElement>(null)
  const firstRender = useRef(true)

  // Ao trocar de tela, leva o foco para o título dela (leitores de tela anunciam a mudança).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    heading.current?.focus()
  }, [view])

  return (
    <div className="app">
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

      {view === 'about' ? (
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
          <section className="panel panel--signer" aria-labelledby="signer-title">
            <h2 id="signer-title" className="panel-title">
              <HandIcon />
              <span>Libras → português</span>
            </h2>
            <SignerPanel devices={camera} handTracker={handTracker} signClassifier={signClassifier} />
          </section>

          <section className="panel panel--speaker" aria-labelledby="speaker-title">
            <h2 id="speaker-title" className="panel-title">
              <SpeakerIcon />
              <span>Português → Libras</span>
            </h2>
            <TextToSign avatar={avatar} speech={speech} />
          </section>
        </main>
      )}
    </div>
  )
}
