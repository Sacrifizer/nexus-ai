import ReactDOM from 'react-dom/client'
import './index.css'
import './lib/monacoSetup'
import { App } from './App'
import { boot } from './state/store'
import { TooltipProvider } from './components/ui'

async function start() {
  try {
    await boot()
  } catch (err) {
    console.error('[nexus] boot failed', err)
  }
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <TooltipProvider>
      <App />
    </TooltipProvider>,
  )
}

void start()
