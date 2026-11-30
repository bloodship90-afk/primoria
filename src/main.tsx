import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { APP_NAME, TRIBE_NAME } from './lib/model'
import type { Store } from './lib/store'
import './style.css'

const root = createRoot(document.getElementById('root')!)
document.title = `${TRIBE_NAME} | ${APP_NAME}`

async function start() {
  const demo = import.meta.env.DEV && import.meta.env.MODE === 'demo'
  let store: Store | null = null
  let startupError = 'Firebase 설정이 필요합니다. 서비스 운영자에게 문의해 주세요.'
  try {
    store = import.meta.env.DEV && import.meta.env.MODE === 'demo'
      ? (await import('./lib/demo')).demoStore()
      : (await import('./lib/firebase')).firebaseStore()
  } catch {
    startupError = '앱을 시작할 수 없습니다. 페이지를 새로고침하거나 운영자에게 문의해 주세요.'
  }
  root.render(<StrictMode><App store={store} demo={demo} startupError={startupError} /></StrictMode>)
}

void start()
