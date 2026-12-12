import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import { MediaPipeHandTracker } from '../hands/MediaPipeHandTracker'
import { SUPABASE_KEY, SUPABASE_URL } from './config'
import { SupabaseTeachingApi } from './SupabaseTeachingApi'
import { TeachApp } from './TeachApp'

const api = SUPABASE_URL && SUPABASE_KEY ? new SupabaseTeachingApi(SUPABASE_URL, SUPABASE_KEY) : undefined

// O MediaPipe só é baixado quando a câmera liga.
const handTracker = new MediaPipeHandTracker({ withPose: true })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TeachApp api={api} handTracker={handTracker} />
  </StrictMode>,
)
