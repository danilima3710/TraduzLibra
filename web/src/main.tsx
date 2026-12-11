import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { VLibrasAvatar, VLIBRAS_DOCK_BOTTOM_ON_MOBILE } from './avatar'
import { MediaPipeHandTracker } from './hands/MediaPipeHandTracker'
import { OnnxSignClassifier } from './recognition/SignClassifier'
import { WebSpeechToText, WebTextToSpeech } from './speech'

// Um avatar para o app inteiro: o widget VLibras é único por página.
// No celular ele vai para o rodapé, onde o layout reserva espaço (index.css).
const avatar = new VLibrasAvatar({ widgetStyles: VLIBRAS_DOCK_BOTTOM_ON_MOBILE })
const speech = new WebSpeechToText()
// O MediaPipe, o ONNX Runtime e o modelo de sinais só são baixados quando a câmera liga.
const handTracker = new MediaPipeHandTracker({ withPose: true })
const signClassifier = new OnnxSignClassifier()
// Voz dos sinais reconhecidos (R9): síntese do próprio navegador.
const voice = new WebTextToSpeech()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App avatar={avatar} speech={speech} camera={navigator.mediaDevices} handTracker={handTracker}
      signClassifier={signClassifier}
      voice={voice}
    />
  </StrictMode>,
)
