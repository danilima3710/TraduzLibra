import type { SignAvatar } from './avatar'
import type { SpeechToText } from './speech'
import { TextToSign } from './ui/TextToSign'

interface AppProps {
  avatar: SignAvatar
  speech?: SpeechToText
}

// A tela de conversa completa (câmera + avatar, por ícones) entra na issue #8 (ADR-0012).
export default function App({ avatar, speech }: AppProps) {
  return (
    <main className="app">
      <header className="app-header">
        <h1>TraduzLibra</h1>
        <p>Digite ou fale em português e veja em Libras.</p>
      </header>
      <TextToSign avatar={avatar} speech={speech} />
    </main>
  )
}
