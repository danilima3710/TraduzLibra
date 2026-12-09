import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { VLibrasAvatar } from './avatar'
import { WebSpeechToText } from './speech'

// Um avatar para o app inteiro: o widget VLibras é único por página.
const avatar = new VLibrasAvatar()
const speech = new WebSpeechToText()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App avatar={avatar} speech={speech} />
  </StrictMode>,
)
