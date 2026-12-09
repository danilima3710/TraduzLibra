import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { VLibrasAvatar, VLIBRAS_DOCK_BOTTOM_ON_MOBILE } from './avatar'
import { WebSpeechToText } from './speech'

// Um avatar para o app inteiro: o widget VLibras é único por página.
// No celular ele vai para o rodapé, onde o layout reserva espaço (index.css).
const avatar = new VLibrasAvatar({ widgetStyles: VLIBRAS_DOCK_BOTTOM_ON_MOBILE })
const speech = new WebSpeechToText()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App avatar={avatar} speech={speech} camera={navigator.mediaDevices} />
  </StrictMode>,
)
