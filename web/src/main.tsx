import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { VLibrasAvatar } from './avatar'

// Um avatar para o app inteiro: o widget VLibras é único por página.
const avatar = new VLibrasAvatar()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App avatar={avatar} />
  </StrictMode>,
)
