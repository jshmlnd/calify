import { useEffect, useState } from 'react'
import { useStore, displayName } from '../store'
import { Shelf, TrackList, useMobile } from '../ui'
import { CoatTiles, useLibraryItems } from '../parts/Library'
import { playContext } from '../player'
import { Avatar, mobileAvatarMenu } from '../parts/TopBar'
import { CaliCat } from '../parts/CaliCat'
import { Icon } from '../icons'
import { pickLocalFiles } from '../commands'

const trackCard = t => ({ kind: 'track', id: t.id, track: t, name: t.title, sub: t.artist, art: t.art })

// Every shelf on Home; reused by "See all" pages. Built only from your library: local files and Calify playlists.
export function useShelves() {
  const { recents, history, local, liked } = useStore()
  const tracksShelf = (list, ctx) => ({ items: (list || []).map(trackCard), play: i => playContext(list, i, { ...ctx, art: list.find(t => t.art)?.art }) })
  return {
    recents: { title: 'Lately', type: 'playlists', items: recents.slice(0, 20) },
    history: { title: 'History', type: 'music', ...tracksShelf(history, { kind: 'history', id: 'history', name: 'History' }) },
    local: { title: 'On this device', type: 'music', ...tracksShelf(local, { kind: 'local', id: 'local', name: 'Local Files' }) },
    liked: { title: 'From your Liked Songs', type: 'music', ...tracksShelf(liked, { kind: 'liked', id: 'liked', name: 'Liked Songs' }) },
  }
}

// Songs as rows, not a carousel: what you own is a list.
function Songs({ shelf, limit }) {
  const tracks = shelf.items.map(it => it.track)
  return <TrackList tracks={tracks} limit={limit} showAlbum={false} onPlay={shelf.play} />
}

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening' }

let opened = false // the welcome plays once per app open, not every time you come back to Home

export function Home() {
  const [first] = useState(() => !opened)
  const [cat, setCat] = useState(first ? 'asleep' : undefined) // undefined: follows the music
  const [hops, setHops] = useState(0)
  useEffect(() => {
    opened = true
    if (!first) return
    const t = setTimeout(() => setCat('awake'), 700)
    return () => clearTimeout(t)
  }, [first])
  const last = useStore(s => s.history[0])
  const go = useStore(s => s.go)
  const name = useStore(displayName)
  const mobile = useMobile()
  const sh = useShelves()
  const lists = useLibraryItems('recents')
  const songs = ['history', 'local'].filter(k => sh[k].items.length)
  const empty = !songs.length && !lists.some(it => it.kind === 'playlist') && !sh.liked.items.length
  return (
    <div className={`view scroll-y home${first ? ' first' : ''}`}>
      <header className="home-head">
        <div className="home-hello">
          <h1 className="greeting">{greeting()}{name && name !== 'You' ? `, ${name.split(' ')[0]}` : ''}</h1>
          {last && !empty && <button className="resume" onClick={() => playContext(useStore.getState().history, 0, { kind: 'history', id: 'history', name: 'History' })}><Icon name="play" size={14} /><span>Pick up <b>{last.title}</b></span></button>}
        </div>
        <button className="home-cat" aria-label="Pet the cat" onClick={() => { setCat(c => (c === 'awake' ? 'asleep' : 'awake')); setHops(n => n + 1) }}>
          <span key={hops} className={hops ? 'hop' : undefined}><CaliCat size={56} state={cat} /></span>
        </button>
        {mobile && <button className="chip x" onClick={() => useStore.setState({ panel: 'together' })} aria-label="Listen together"><Icon name="friends" size={16} /></button>}
        {mobile && <button className="chip-av" onClick={e => useStore.getState().openMenu(e, mobileAvatarMenu())} aria-label="Account"><Avatar /></button>}
      </header>
      {empty ? <Welcome /> : (
        <>
          <CoatTiles items={lists.slice(0, 6)} />
          <div className="home-songs">
            {songs.map(k => (
              <Shelf key={k} title={sh[k].title} items={sh[k].items} onShowAll={() => go({ name: 'section', key: k })}>
                <Songs shelf={sh[k]} limit={6} />
              </Shelf>
            ))}
          </div>
        </>
      )}
      <div className="view-foot" />
    </div>
  )
}

// First run: nothing in the library yet, so point at how music gets in.
function Welcome() {
  return (
    <section className="welcome">
      <h2>Let's fill up your library</h2>
      <p>Calify plays your own music files.</p>
      <div className="welcome-actions">
        <button className="welcome-card" onClick={pickLocalFiles}><Icon name="file" size={28} /><b>Import music files</b><small>MP3, M4A, FLAC, WAV or OGG from this device</small></button>
      </div>
    </section>
  )
}

export function Section({ k }) {
  const sh = useShelves()
  const shelf = sh[k]
  if (!shelf) return null
  return (
    <div className="view scroll-y pad-view">
      <h1 className="section-title">{shelf.title}</h1>
      {k === 'recents' ? <CoatTiles items={shelf.items} /> : <Songs shelf={shelf} />}
      <div className="view-foot" />
    </div>
  )
}
