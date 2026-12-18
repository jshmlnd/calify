import { useEffect, useState } from 'react'
import { lapse } from './librarysync'
import { applyTheme, effectiveTheme } from './theme'
import { Preferences } from './views/Preferences'
import { Stats } from './views/Stats'
import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { useStore, useRoute } from './store'
import { MenuHost, Toast, useMobile } from './ui'
import { onKey, checkUpdates, installAndroid } from './commands'
import { loadLocal } from './local'
import { APP_VERSION } from './changelog'
import { supabase, initAuth, finishSignIn } from './supabase'
import { isWeb, stashJoin, takeJoin } from './web'
import { TopBar } from './parts/TopBar'
import { Library } from './parts/Library'
import { PlayerBar } from './parts/PlayerBar'
import { RightPanel } from './parts/RightPanel'
import { InvitePrompt, join } from './parts/Together'
import { normalizeCode } from './together/codes'
import { FullScreen, MiniWindow, MobileBack, MobileMini, MobileNav, MobileNowPlaying } from './parts/Overlays'
import { Home, Section } from './views/Home'
import { Search } from './views/Search'
import { Collection } from './views/Collection'
import { Collab } from './views/Collab'
import { Cloud } from './views/Cloud'
import { Profile, PublicPlaylist } from './views/Profile'
import { People } from './views/People'
import { AnimatePresence, motion as m, Layer, fade } from './motion'
import { DialogHost, LibraryPage, LyricsView, Settings, WhatsNew } from './views/Misc'

// Links never join without asking.
const joinFromLink = code => { const c = normalizeCode(code); if (!c || confirm(`Join the Listen together session ${c}?`)) join(code) }
const session = () => { try { return sessionStorage } catch { return undefined } }   // blocked in strict privacy modes

// Web player: pick up ?join= before initAuth rewrites the address, and tell a signed-out visitor to sign in.
function webJoin() {
  const returning = new URLSearchParams(location.search).has('code')
  const rest = stashJoin(location.search, session())
  if (rest !== location.search) history.replaceState(null, '', location.pathname.replace(/^\/+/, '/') + rest)
  let code
  try { code = session().getItem('calify.join') } catch {}
  if (!code || returning || !supabase) return
  supabase.auth.getSession().then(({ data }) => {
    if (data.session) return
    useStore.setState({ panel: 'together' })
    useStore.getState().toastMsg(`Sign in with Google to join ${code}`)
  })
}

function View() {
  const r = useRoute()
  switch (r.name) {
    case 'search': return <Search q={r.q} />
    case 'collection': return r.kind === 'collab' ? <Collab key={r.id} id={r.id} /> : <Collection key={r.kind + r.id} kind={r.kind} id={r.id} />
    case 'lyrics': return <LyricsView />
    case 'whatsnew': return <WhatsNew />
    case 'settings': return <Settings />
    case 'library': return <LibraryPage />
    case 'preferences': return <Preferences />
    case 'stats': return <Stats />
    case 'cloud': return <Cloud />
    case 'profile': return <Profile key={r.id} id={r.id} />
    case 'pplaylist': return <PublicPlaylist key={r.id} id={r.id} />
    case 'people': return <People key={r.id + r.which} id={r.id} which={r.which} />
    case 'section': return <Section k={r.key} />
    default: return <Home />
  }
}

// Desktop: "Calify X is ready — Restart to update". Android (startup check): "Calify X is available — Update".
function UpdateBar() {
  const u = useStore(s => s.update)
  if (!u) return null
  const desk = !u.apkUrl
  return (
    <div className="update-bar" role="status">
      <span>Calify {u.version} is {desk ? 'ready' : 'available'}</span>
      <button className="outline-btn sm" onClick={() => useStore.setState({ update: null })}>Later</button>
      <button className="white-btn" onClick={() => desk ? window.calify.updates.install() : installAndroid(u)}>{desk ? 'Restart to update' : 'Update'}</button>
    </div>
  )
}

// Pro ended, files still in the cloud: say how long they stay. Dismissed until the app restarts.
function LapseNotice() {
  const [hidden, setHidden] = useState(false)
  const planSub = useStore(s => s.planSub), files = useStore(s => s.cloud.rows.length), signedIn = useStore(s => !!s.user)
  const lap = lapse(planSub, Date.now())
  const days = Math.max(1, lap.daysLeft)
  if (hidden || !signedIn || lap.state !== 'grace' || !files) return null
  return (
    <div className="update-bar" role="status">
      <span>Calify Pro ended. Your cloud files stay for {days} more day{days === 1 ? '' : 's'}, then they're deleted.</span>
      <button className="outline-btn sm" onClick={() => setHidden(true)}>Dismiss</button>
    </div>
  )
}

function Resizer() {
  const move = e => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const w = e.clientX - 8
    if (w < 200) useStore.setState({ libCollapsed: true })
    else useStore.setState({ libCollapsed: false, libWidth: Math.min(600, Math.max(280, w)) })
  }
  return <div className="resizer" role="separator" aria-label="Resize library" onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={move} />
}

export default function App() {
  const { mini, fullscreen, libCollapsed, libWidth, panel, navI } = useStore()
  const mobile = useMobile()
  const profile = useStore(s => s.profile), user = useStore(s => s.user)
  // Persisted profile applies at boot (before any network); signed out is Calico + ginger, or Daylight if chosen in Preferences.
  const themePref = useStore(s => s.themePref), motion = useStore(s => s.motion)
  useEffect(() => {
    const p = (user && profile) || {}
    applyTheme({ ...p, theme: effectiveTheme(themePref, p.theme) })
  }, [profile, user, themePref])
  useEffect(() => { document.documentElement.classList.toggle('no-motion', !motion) }, [motion])
  // Android checks quietly on start at most once a day (desktop: 10 s after start, below). A failed check doesn't count.
  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android') return
    const KEY = 'calify-update-check'
    try { if (Date.now() - (+localStorage.getItem(KEY) || 0) < 864e5) return } catch {}
    checkUpdates(true).then(ok => { try { ok && localStorage.setItem(KEY, Date.now()) } catch {} })
  }, [])

  useEffect(() => {
    // Show What's New once per version; a fresh install (nothing stored, empty library) just records it.
    const welcome = () => {
      const s = useStore.getState()
      if (s.lastSeenVersion === APP_VERSION) return
      const fresh = !s.lastSeenVersion && !s.playlists.length && !s.liked.length && !s.local.length
      useStore.setState({ lastSeenVersion: APP_VERSION })
      if (!fresh) s.go({ name: 'whatsnew' })
    }
    loadLocal().then(({ tracks, art }) => useStore.setState({ local: tracks, localArt: art })).catch(() => {}).then(welcome)
    window.calify?.zoom(useStore.getState().zoom)
    if (isWeb()) webJoin()
    initAuth()
    const offJoin = window.calify?.onJoin?.(joinFromLink)   // calify://join/CODE handed over by the Electron main process
    const offUpdate = window.calify?.updates?.onReady(version => useStore.setState({ update: { version } }))
    const updTimer = window.calify?.updates && setTimeout(() => checkUpdates(true), 10000)
    addEventListener('keydown', onKey)
    const vis = () => document.documentElement.classList.toggle('is-hidden', document.visibilityState === 'hidden')
    document.addEventListener('visibilitychange', vis)
    if (Capacitor.isNativePlatform()) {
      CapApp.addListener('backButton', () => {
        const s = useStore.getState()
        if (s.menu || s.dialog) useStore.setState({ menu: null, dialog: null })
        else if (s.panel) useStore.setState({ panel: null })
        else if (s.npOpen) useStore.setState({ npOpen: false })
        else if (s.navI > 0) s.back()
        else CapApp.minimizeApp()
      })
      const joinUrl = url => url?.startsWith('calify://join/') && joinFromLink(url.slice(14).split(/[/?#]/)[0])
      CapApp.addListener('appUrlOpen', ({ url }) => {
        if (url.startsWith('calify://auth')) finishSignIn(url).catch(e => useStore.getState().toastMsg(e.message))
        else joinUrl(url)
      })
      CapApp.getLaunchUrl().then(r => joinUrl(r?.url), () => {})   // appUrlOpen only covers links that arrive while Calify runs
    }
    return () => { removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', vis); offJoin?.(); offUpdate?.(); clearTimeout(updTimer) }
  }, [])

  // Declared after the startup effect so a join link is stored before it is read.
  useEffect(() => {
    const code = user && isWeb() && takeJoin(session())
    if (code) joinFromLink(code)
  }, [user])

  if (mini) return <MiniWindow />

  if (mobile) return (
    <div className="app mobile">
      <m.main className="m-main" key={navI} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fade}><View /></m.main>
      <MobileBack />
      <MobileMini />
      <MobileNav />
      <MobileNowPlaying />
      <AnimatePresence>{panel && <Layer key="panel" className="m-panel"><RightPanel /></Layer>}</AnimatePresence>
      <MenuHost /><Toast /><DialogHost /><InvitePrompt /><UpdateBar /><LapseNotice />
    </div>
  )

  return (
    <div className={`app ${window.calify ? 'desktop' : ''}`} style={{ '--lib': libCollapsed ? '72px' : libWidth + 'px' }}>
      <TopBar />
      <div className="main">
        <Library />
        <Resizer />
        <m.main className="panel center" key={navI} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fade}><View /></m.main>
        <RightPanel />
      </div>
      <PlayerBar />
      {fullscreen && <FullScreen />}
      <MenuHost /><Toast /><DialogHost /><InvitePrompt /><UpdateBar /><LapseNotice />
    </div>
  )
}
