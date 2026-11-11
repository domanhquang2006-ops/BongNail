import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'lenis/dist/lenis.css'
import './index.css'
import { LookbookPage } from './landing/pages/LookbookPage.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LookbookPage />
  </StrictMode>,
)
