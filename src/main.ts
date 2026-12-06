import { mount } from 'svelte'
import { registerSW } from 'virtual:pwa-register'
import './app.css'
import App from './App.svelte'

const app = mount(App, {
  target: document.getElementById('app')!,
})

// Cache the app for offline use; new versions install themselves on the next visit.
registerSW({ immediate: true })

export default app
