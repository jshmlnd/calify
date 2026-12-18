import { useState } from 'react'
import { useStore, useRoute } from '../store'
import { TileCoat } from './Coat'
import { Icon } from '../icons'
import { Art, routeOf, useMobile } from '../ui'
import { pickLocalFiles } from '../commands'
import { playItem } from '../player'
import { isPro } from '../plan'
import { CHECKOUT } from '../billing'
import { cloudVisible } from '../cloud'

export function useLibraryItems(sort, q) {
  const { liked, local, playlists, collabs, recents, pinned } = useStore()
  const songs = n => `${n} song${n === 1 ? '' : 's'}`
  const cloud = useStore(cloudVisible)
  let items = [
    { kind: 'liked', id: 'liked', name: 'Liked Songs', sub: songs(liked.length) },
    ...(local.length ? [{ kind: 'local', id: 'local', name: 'Local Files', sub: songs(local.length) }] : []),
    ...playlists.map(p => ({ kind: 'playlist', id: p.id, name: p.name, sub: songs(p.tracks.length), addedAt: p.createdAt })),
    ...collabs.map(c => ({ kind: 'collab', id: c.id, name: c.name, sub: 'Shared playlist' })),
    ...(cloud ? [{ kind: 'cloud', id: 'cloud', name: 'Cloud library', sub: 'Cloud' }] : []),
  ]
  if (q) items = items.filter(i => i.name.toLowerCase().includes(q.toLowerCase()))
  const recentAt = it => recents.find(r => r.kind === it.kind && r.id === it.id)?.at || it.addedAt || 0
  const by = {
    recents: (a, b) => recentAt(b) - recentAt(a),
    added: (a, b) => (b.addedAt || 0) - (a.addedAt || 0),
    alpha: (a, b) => a.name.localeCompare(b.name),
  }[sort]
  return items.sort((a, b) => (pinned.includes(b.id) - pinned.includes(a.id)) || by(a, b))
}

// Without a checkout there is no way to get Pro, so shared playlists stay out of the menu (unless already Pro).
export const createMenu = () => [
  { label: 'Playlist', icon: 'note', onClick: () => useStore.getState().createPlaylist() },
  ...(CHECKOUT || isPro(useStore.getState().planSub) ? [
    { label: 'New shared playlist', icon: 'friends', onClick: () => openShared('new') },
    { label: 'Join a shared playlist', icon: 'friends', onClick: () => openShared('join') },
  ] : []),
  { label: 'Import local files', icon: 'file', onClick: pickLocalFiles },
]

// Creating needs Pro (the server checks again); joining only needs the code, so its dialog opens for anyone.
function openShared(mode) {
  const s = useStore.getState()
  if (mode === 'new' && !s.user) return s.toastMsg('Sign in to make a shared playlist')
  if (mode === 'new' && s.planSub === undefined) return s.toastMsg('Checking your plan… try again in a moment.')
  if (mode === 'new' && !isPro(s.planSub)) { s.toastMsg('Collaborative playlists are part of Calify Pro.'); return CHECKOUT && s.go({ name: 'preferences' }) }
  useStore.setState({ dialog: { collab: mode } })
}

export function itemMenu(it) {
  const s = useStore.getState()
  const pinned = s.pinned.includes(it.id)
  return [
    it.kind !== 'collab' && it.kind !== 'cloud' && { label: 'Play', icon: 'play', onClick: () => playItem(it) },   // a shared playlist's songs load on its own screen
    { label: pinned ? 'Unpin' : 'Pin playlist', icon: 'pin', onClick: () => s.togglePin(it.id) },
    it.kind === 'playlist' && { label: 'Delete', icon: 'trash', onClick: () => s.deletePlaylist(it.id) },
  ].filter(Boolean)
}

const SORTS = { recents: 'Recent', added: 'Recently Added', alpha: 'Alphabetical' }

// A list as a wide tile wearing its own coat.
export function CoatTiles({ items }) {
  const { go, openMenu } = useStore()
  const ctx = useStore(s => s.ctx)
  return (
    <div className="tiles">
      {items.map(it => (
        <button key={it.kind + it.id} className={`tile${ctx?.kind === it.kind && String(ctx?.id) === String(it.id) ? ' on-patch playing' : ''}`}
          onClick={() => go(routeOf(it))} onContextMenu={e => openMenu(e, itemMenu(it))}>
          <TileCoat seed={it.kind + ':' + it.id} />
          <span className="tile-text"><b>{it.name}</b><small>{it.sub}</small></span>
        </button>
      ))}
    </div>
  )
}

export function LibraryList({ tiles }) {
  const { libSort, go, openMenu, pinned } = useStore()
  const ctx = useStore(s => s.ctx)
  const r = useRoute()
  const [q, setQ] = useState('')
  const items = useLibraryItems(libSort, q)
  const set = useStore.setState
  return (
    <>
      <div className="lib-tools">
        <input id="lib-filter" placeholder="Find a playlist" aria-label="Find a playlist" value={q} onChange={e => setQ(e.target.value)} />
        <button className="icon-btn" title={`Sorted: ${SORTS[libSort]}`} aria-label={`Sort library, now ${SORTS[libSort]}`}
          onClick={e => openMenu(e, Object.entries(SORTS).map(([k, label]) => ({ label, checked: libSort === k, onClick: () => set({ libSort: k }) })))}>
          <Icon name="list" size={16} />
        </button>
      </div>
      {tiles ? <CoatTiles items={items} /> : (
        <div className="lib-list">
          {items.map(it => {
            const active = r.name === 'collection' && r.kind === it.kind && String(r.id) === String(it.id)
            const isCtx = ctx?.kind === it.kind && String(ctx?.id) === String(it.id)
            return (
              <div key={it.kind + it.id} className={`lib-item${active ? ' active' : ''}${isCtx ? ' playing on-patch' : ''}`} role="link" tabIndex={0}
                onClick={() => go(routeOf(it))} onKeyDown={e => e.key === 'Enter' && go(routeOf(it))}
                onContextMenu={e => openMenu(e, itemMenu(it))}>
                <Art item={it} />
                <span className="lib-name">{it.name}</span>
                {pinned.includes(it.id) && <Icon name="pin" size={13} />}
                <span className="lib-sub">{it.sub.split(' ')[0]}</span>
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}

export function Library() {
  const { libCollapsed, go, openMenu } = useStore()
  const items = useLibraryItems(useStore(s => s.libSort))
  const mobile = useMobile()
  const set = useStore.setState
  if (libCollapsed && !mobile) return (
    <nav className="panel library rail" aria-label="Library">
      <button className="icon-btn" title="Expand library" aria-label="Expand library" onClick={() => set({ libCollapsed: false })}><Icon name="library" /></button>
      <button className="icon-btn rail-create" title="New playlist or import" aria-label="New" onClick={e => openMenu(e, createMenu())}><Icon name="plus" size={20} /></button>
      <div className="rail-list">
        {items.map(it => (
          <button key={it.kind + it.id} className="rail-item" title={it.name} aria-label={it.name} onClick={() => go(routeOf(it))} onContextMenu={e => openMenu(e, itemMenu(it))}>
            <Art item={it} />
          </button>
        ))}
      </div>
    </nav>
  )
  return (
    <nav className="panel library" aria-label="Library">
      <header className="lib-head">
        <button className="lib-title" title="Collapse library" onClick={() => set({ libCollapsed: true })}>
          <Icon name="collapse" size={20} className="lib-collapse-ico" />Library
        </button>
        <span className="grow" />
        <button className="icon-btn" title="New playlist or import" aria-label="New" onClick={e => openMenu(e, createMenu())}><Icon name="plus" size={18} /></button>
        <button className="icon-btn" title="Open library" aria-label="Open library" onClick={() => go({ name: 'library' })}><Icon name="library" size={16} /></button>
      </header>
      <LibraryList />
    </nav>
  )
}
