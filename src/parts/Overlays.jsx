import { useEffect } from 'react'
import { useStore, isDesktopApp } from '../store'
import { Icon } from '../icons'
import { LikeButton, TrackArt } from '../ui'
import { Controls, Progress, Volume } from './PlayerBar'
import { useLyrics, LyricsLines } from './Lyrics'
import { usePos, toggle } from '../player'
import { SwipeCard } from './SwipeCard'
import { CaliCat } from './CaliCat'
import { createMenu } from './Library'
import { Coat } from './Coat'
import { Avatar, WinControls } from './TopBar'
import { AnimatePresence, motion, fade, soft, spring } from '../motion'

// Who's listening, when a Listen together session is on.
function Listeners() {
  const t = useStore(s => s.together), me = useStore(s => s.user?.id)
  if (!t?.members?.length) return null
  const others = t.members.filter(m => m.id !== me)
  return (
    <div className="np-listeners">
      <span className="np-faces">{t.members.slice(0, 5).map(m => <Avatar key={m.id} p={m} size={28} />)}</span>
      <span>{others.length ? `With ${others.map(m => m.name).slice(0, 2).join(others.length > 2 ? ', ' : ' and ')}${others.length > 2 ? ` and ${others.length - 2} more` : ''}` : 'Waiting for friends'}</span>
    </div>
  )
}

// The big cover as a record: the label turns while music plays.
function Vinyl({ track }) {
  const playing = useStore(s => s.playing)
  return <div className={`vinyl ${playing ? 'playing' : ''}`}><TrackArt track={track} /></div>
}

// Mobile: full-screen "Now Playing" sheet.
export function MobileNowPlaying() {
  const { current, ctx, npOpen, go, setPanel } = useStore()
  const lyrics = useLyrics(npOpen ? current : null)
  const close = () => useStore.setState({ npOpen: false })
  return <AnimatePresence>{npOpen && current && (
    <motion.div key="np" className="m-np coat-ground scroll-y" initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%', transition: { duration: .22, ease: [.5, 0, .75, 0] } }} transition={soft}>
      <div className="m-np-screen">
        <Coat seed={current.id} format="tall" />
        <header className="m-np-head">
          <button className="icon-btn" aria-label="Close" onClick={close}><Icon name="down" /></button>
          <b>{ctx?.name || 'Your library'}</b>
          <span />
        </header>
        <div className="m-np-art cat-perch"><SwipeCard>{t => <Vinyl track={t} />}</SwipeCard><CaliCat size={84} /></div>
        <div className="m-np-meta">
          <div><h2>{current.title}</h2><p>{current.artist}</p></div>
          <LikeButton track={current} size={28} always />
        </div>
        <div className="m-np-progress"><Progress /></div>
        <div className="m-np-deck on-patch">
          <Controls big />
          <div className="m-np-tools">
            {isDesktopApp && <button className="icon-btn" aria-label="Choose a speaker" onClick={() => { close(); setPanel('devices') }}><Icon name="devices" size={20} /></button>}
            <button className="icon-btn" aria-label="Listen together" onClick={() => { close(); setPanel('together') }}><Icon name="friends" size={20} /></button>
            <button className="icon-btn" aria-label="Queue" onClick={() => { close(); setPanel('queue') }}><Icon name="queue" size={20} /></button>
          </div>
        </div>
        <Listeners />
      </div>
      {lyrics.status === 'ok' && (
        <section className="np-card np-lyrics m-lyrics" onClick={() => go({ name: 'lyrics' })}>
          <header><h4>Lyrics</h4><span className="mini-pill">Show lyrics</span></header>
          <div className="np-lyrics-box scroll-y"><LyricsLines lyrics={lyrics.data} /></div>
        </section>
      )}
    </motion.div>
  )}</AnimatePresence>
}

// Mobile: floating mini player above the bottom nav.
export function MobileMini() {
  const { current, playing } = useStore()
  return (
    <AnimatePresence>{current && (
    <motion.div key="mini" className="m-mini on-patch" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16, transition: fade }} transition={spring} onClick={() => useStore.setState({ npOpen: true })}>
      <SwipeCard tilt={2}>{(t, top) => <>
        <TrackArt track={t} size={40} />
        <div className="m-mini-text"><b>{t?.title}</b><small>{t?.artist}</small></div>
        <LikeButton track={t} size={24} always />
        <button className="icon-btn" aria-label={playing ? 'Pause' : 'Play'} onClick={e => { e.stopPropagation(); toggle() }}>
          <Icon name={playing ? 'pause' : 'play'} size={24} />
        </button>
        {top && <MiniProgress />}
      </>}</SwipeCard>
    </motion.div>
    )}</AnimatePresence>
  )
}
function MiniProgress() {
  const { t, d } = usePos()
  return <div className="m-mini-bar"><i style={{ width: `${d ? (t / d) * 100 : 0}%` }} /></div>
}

export function MobileNav() {
  const { go, nav, navI, openMenu } = useStore()
  const r = nav[navI].name
  const tab = (name, label, icon, iconOn, route) => (
    <button className={r === name ? 'on' : ''} onClick={() => go(route)}><Icon name={r === name ? iconOn : icon} size={24} /><span>{label}</span></button>
  )
  return (
    <nav className="m-nav">
      {tab('home', 'Home', 'homeO', 'home', { name: 'home' })}
      {tab('search', 'Search', 'search', 'searchF', { name: 'search', q: '' })}
      {tab('library', 'Library', 'library', 'libraryF', { name: 'library' })}
      <button onClick={e => openMenu(e, createMenu())}><Icon name="plus" size={24} /><span>New</span></button>
    </nav>
  )
}

// Phones: a back button on every page that isn't a tab's root (phone browsers have no back key).
export function MobileBack() {
  const { nav, navI, back } = useStore()
  if (navI === 0 || ['home', 'search', 'library'].includes(nav[navI].name)) return null
  return <button className="m-back icon-btn" aria-label="Go back" onClick={back}><Icon name="back" size={22} /></button>
}

// Desktop: compact always-on-top window (Electron).
export function MiniWindow() {
  const current = useStore(s => s.current)
  const art = useStore(s => current && (current.art || s.localArt[current.id]))
  return (
    <div className="miniwin" style={{ backgroundImage: art ? `url(${art})` : undefined }}>
      <div className="miniwin-shade">
        <div className="miniwin-top drag" />
        <div className="miniwin-ctl"><WinControls /></div>
        <button className="icon-btn miniwin-exit nodrag" title="Exit Miniplayer" aria-label="Exit Miniplayer" onClick={() => { useStore.setState({ mini: false }); window.calify?.mini(false) }}>
          <Icon name="exitFull" size={18} />
        </button>
        <div className="miniwin-bottom">
          {current && <div className="miniwin-meta"><b>{current.title}</b><small>{current.artist}</small></div>}
          <Progress /><Controls />
        </div>
      </div>
    </div>
  )
}

// Desktop: full screen player.
export function FullScreen() {
  const current = useStore(s => s.current)
  const lyrics = useLyrics(current)
  const exit = () => { useStore.setState({ fullscreen: false }); document.fullscreenElement && document.exitFullscreen() }
  useEffect(() => {
    const f = () => !document.fullscreenElement && useStore.setState({ fullscreen: false })
    document.addEventListener('fullscreenchange', f)
    return () => document.removeEventListener('fullscreenchange', f)
  }, [])
  return (
    <div className="fs coat-ground">
      <Coat seed={current?.id} />
      <div className="fs-art cat-perch">{current && <SwipeCard>{t => <Vinyl track={t} />}</SwipeCard>}<CaliCat size={100} /></div>
      <div className="fs-meta">
        {current ? <><h1 className={current.title.length > 24 ? 'long' : ''}>{current.title}</h1><p>{current.artist}</p></> : <h1>Nothing playing</h1>}
        <Listeners />
        {lyrics.status === 'ok' && lyrics.data.synced && <div className="fs-lyrics scroll-y"><LyricsLines lyrics={lyrics.data} /></div>}
        {current && <LikeButton track={current} size={28} always />}
      </div>
      <div className="fs-bar on-patch">
        <Progress />
        <div className="fs-ctrl">
          <Controls big />
          <div className="fs-right">
            <button className="icon-btn" aria-label="Listen together" title="Listen together" onClick={() => { exit(); useStore.setState({ panel: 'together' }) }}><Icon name="friends" size={20} /></button>
            <Volume />
            <button className="icon-btn" aria-label="Exit full screen" title="Exit full screen" onClick={exit}><Icon name="exitFull" size={20} /></button>
          </div>
        </div>
      </div>
    </div>
  )
}

