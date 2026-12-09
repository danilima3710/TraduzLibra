import type { SignAvatar } from './avatar'
import type { HandTracker } from './hands/HandTracker'
import type { CameraDevices } from './recognition/useCamera'
import type { SpeechToText } from './speech'
import { HandIcon, SpeakerIcon } from './ui/icons'
import { SignerPanel } from './ui/SignerPanel'
import { TextToSign } from './ui/TextToSign'

interface AppProps {
  avatar: SignAvatar
  speech?: SpeechToText
  camera?: CameraDevices
  handTracker?: HandTracker
}

/**
 * Tela única de conversa (ADR-0012): de um lado quem sinaliza, do outro quem fala.
 * O avatar VLibras flutua fora do fluxo da página; o layout reserva o lugar dele
 * (coluna à direita no desktop, rodapé no celular).
 */
export default function App({ avatar, speech, camera, handTracker }: AppProps) {
  return (
    <div className="app">
      <header className="app-header">
        <h1>TraduzLibra</h1>
        <p>Conversa entre Libras e português.</p>
      </header>

      <main className="conversation">
        <section className="panel panel--signer" aria-labelledby="signer-title">
          <h2 id="signer-title" className="panel-title">
            <HandIcon />
            <span>Libras → português</span>
          </h2>
          <SignerPanel devices={camera} handTracker={handTracker} />
        </section>

        <section className="panel panel--speaker" aria-labelledby="speaker-title">
          <h2 id="speaker-title" className="panel-title">
            <SpeakerIcon />
            <span>Português → Libras</span>
          </h2>
          <TextToSign avatar={avatar} speech={speech} />
        </section>
      </main>
    </div>
  )
}
