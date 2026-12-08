import { useState } from 'react'
import { useStore } from '../store'
import { Art, BigPlay, Card, Eq, Shelf, routeOf, useMobile } from '../ui'
import { playContext } from '../player'
import { Avatar } from '../parts/TopBar'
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

export function ShelfCards({ shelf, wrap }) {
  return (
    <div className={wrap ? 'card-grid' : 'card-row'}>
      {shelf.items.map((it, i) => <Card key={it.kind + it.id + i} item={it} onClick={shelf.play && (() => shelf.play(i))} />)}
    </div>
  )
}

function Shortcut({ item }) {
  const go = useStore(s => s.go)
  const playing = useStore(s => s.playing && s.ctx?.kind === item.kind && String(s.ctx?.id) === String(item.id))
  return (
    <div className="shortcut" role="link" tabIndex={0} onClick={() => go(routeOf(item))} onKeyDown={e => e.key === 'Enter' && go(routeOf(item))}>
      <Art item={item} />
      <span className="sc-name">{item.name}</span>
      {playing && <span className="sc-eq"><Eq /></span>}
      <BigPlay item={item} size={32} className="sc-play" />
    </div>
  )
}

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening' }

export function Home() {
  const [filter, setFilter] = useState('all')
  const go = useStore(s => s.go)
  const recents = useStore(s => s.recents)
  const name = useStore(s => s.name)
  const mobile = useMobile()
  const sh = useShelves()
  const shortcuts = [{ kind: 'liked', id: 'liked', name: 'Liked Songs' }, ...recents.filter(r => r.kind !== 'liked')]
    .filter((it, i, all) => all.findIndex(x => x.kind === it.kind && x.id === it.id) === i).slice(0, 8)
  const show = key => (filter === 'all' || sh[key].type === filter) && sh[key].items.length > 0
  const order = ['recents', 'local', 'history', 'liked']
  const empty = !order.some(k => sh[k].items.length)
  return (
    <div className="view scroll-y home">
      <div className="chips home-chips">
        {mobile && <button className="chip-av" onClick={() => go({ name: 'settings' })} aria-label="Settings"><Avatar /></button>}
        {mobile && <button className="chip x" onClick={() => useStore.setState({ panel: 'together' })} aria-label="Listen together"><Icon name="friends" size={16} /></button>}
        {[['all', 'All'], ['music', 'Music'], ['playlists', 'Playlists']].map(([k, l]) => (
          <button key={k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>
      <h1 className="greeting">{greeting()}{name && name !== 'You' ? `, ${name.split(' ')[0]}` : ''}</h1>
      {filter === 'all' && mobile && <div className="shortcuts">{shortcuts.map(it => <Shortcut key={it.kind + it.id} item={it} />)}</div>}
      {empty && <Welcome />}
      {order.filter(show).map(key => (
        <Shelf key={key} title={sh[key].title} items={sh[key].items} onShowAll={() => go({ name: 'section', key })}>
          <ShelfCards shelf={sh[key]} />
        </Shelf>
      ))}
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
      <ShelfCards shelf={shelf} wrap />
      <div className="view-foot" />
    </div>
  )
}
