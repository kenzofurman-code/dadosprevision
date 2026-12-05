import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MestreView } from './components/mestre/MestreView.tsx'

// Link do mestre (/mestre/<obra>/<chave>): abre só a tela de equipes, sem o resto do app nem o tema do painel
// (o tema pinta todos os botões de verde, o que quebra a tela de celular).
const mestre = window.location.pathname.match(/^\/mestre\/([^/]+)\/([^/]+)\/?$/)
const raiz = createRoot(document.getElementById('root')!)

if (mestre) {
  raiz.render(
    <StrictMode>
      <MestreView deviceId={decodeURIComponent(mestre[1])} chave={decodeURIComponent(mestre[2])} />
    </StrictMode>,
  )
} else {
  // Mesma ordem de CSS de antes: index.css, estilos do App, tema.
  await import('./index.css')
  const { default: App } = await import('./App.tsx')
  await import('./styles/piemonte-theme.css')
  raiz.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
