import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useStore } from '../store'
import { Spinner, TrackArt, trackMenu, fmt, useMobile } from '../ui'
import { Field } from '../parts/Coat'
import { Icon } from '../icons'
import { playContext, setShuffle, toggle } from '../player'
import { isPro } from '../plan'
import { CHECKOUT, openCheckout } from '../billing'
import { matchTracks, playable, canEdit, formatCode, normalizeCode, collabError, POLL_MS } from '../collab'
import { refreshCollabs, loadCollab, createCollab, joinCollab, renameCollab, deleteCollab, leaveCollab, removeMember, inviteCode, resetInviteCode, removeFromCollab } from '../collabs'

const GONE = collabError({ hint: 'gone' })
const toast = m => useStore.getState().toastMsg(m)

export function Collab({ id }) {
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const { openMenu, go, shuffle } = useStore()
  const { user, planSub, local, liked, playlists, current, playing, ctx } = useStore()
  const listed = useStore(s => s.collabs.find(c => c.id === id))
  const mobile = useMobile()
  const listedName = useRef()
  listedName.current = listed?.name
  const tok = useRef(null)   // one per mounted id: answers from an older screen are ignored

  const load = useCallback(() => {
    const t = tok.current
    return loadCollab(id).then(d => { if (tok.current === t) { setData(d); setErr(''); if (d.playlist.name !== listedName.current) refreshCollabs() } }, e => {
      if (tok.current !== t) return
      setErr(e.message)
      if (e.message === GONE) { setData(null); refreshCollabs() }   // otherwise a failed refresh keeps what's on screen
    })
  }, [id])

  useEffect(() => {
    tok.current = {}
    load()
    const timer = setInterval(load, POLL_MS)
    addEventListener('focus', load)
    return () => { tok.current = null; clearInterval(timer); removeEventListener('focus', load) }
  }, [load])

  const library = useMemo(() => [...local, ...liked, ...playlists.flatMap(p => p.tracks)], [local, liked, playlists])
  const rows = useMemo(() => matchTracks(data?.tracks ?? [], library), [data, library])
  const list = playable(rows)

  if (!data) return err
    ? <div className="view empty"><h2>Couldn't open that</h2><p>{err}</p></div>
    : <div className="view"><Spinner /></div>

  const owner = data.playlist.owner === user?.id
  const pro = isPro(planSub)
  const editable = canEdit({ member: true, pro })
  const name = data.playlist.name
  const item = { kind: 'collab', id, name, sub: 'Shared playlist' }
  const isCtx = ctx?.kind === 'collab' && ctx.id === id
  const active = isCtx && playing
  const total = data.tracks.reduce((a, t) => a + (t.duration || 0), 0)
  const run = (job, done) => async () => { try { await job(); if (done) toast(done); load() } catch (e) { toast(e.message) } }
  const leave = () => go({ name: 'home' })

  const menu = e => openMenu(e, [
    owner && { label: 'Copy invite code', icon: 'share', onClick: async () => {
      let text
      try { text = formatCode(await inviteCode(id)) } catch (x) { return toast(x.message) }
      try { await navigator.clipboard.writeText(text); toast('Invite code copied') } catch { toast(`Couldn't copy. The code is ${text}.`) }
    } },
    owner && { label: 'Reset invite code', icon: 'edit', onClick: async () => {
      if (!confirm('Reset the invite code? The old code will stop working. People already in the playlist stay.')) return
      try { toast(`New invite code: ${formatCode(await resetInviteCode(id))}`) } catch (x) { toast(x.message) }
    } },
    owner && { label: 'Rename', icon: 'edit', onClick: () => useStore.setState({ dialog: { collab: 'rename', id, name } }) },
    owner && data.members.length > 1 && { label: 'Remove member', icon: 'close', sub: data.members.filter(m => m.user_id !== user.id)
      .map(m => ({ label: m.name || 'A member', onClick: () => confirm(`Remove ${m.name || 'this member'} from "${name}"?`) && run(() => removeMember(id, m.user_id), 'Member removed')() })) },
    owner && { label: 'Delete', icon: 'trash', onClick: () => confirm(`Delete "${name}" for everyone? This can't be undone.`) && run(async () => { await deleteCollab(id); leave() }, 'Playlist deleted')() },
    !owner && { label: 'Leave', icon: 'back', onClick: () => confirm(`Leave "${name}"?`) && run(async () => { await leaveCollab(id); leave() }, 'You left the playlist')() },
  ].filter(Boolean))

  const mayRemove = r => editable && (owner || r.added_by === user?.id)
  const rowMenu = (e, r) => {
    const canRemove = mayRemove(r)
    const items = [...(r.match ? trackMenu(r.match) : []), r.match && canRemove && '-',
      canRemove && { label: 'Remove from playlist', icon: 'trash', onClick: run(() => removeFromCollab(id, r.track_key)) }].filter(Boolean)
    if (items.length) openMenu(e, items)
  }
  const play = r => r.match && (current?.id === r.match.id && isCtx ? toggle() : playContext(list, list.indexOf(r.match), item))

  return (
    <div className="view scroll-y coll">
      <header className="coll-head banner">
        <Field seed={'collab:' + id} k="ginger" className="head-ginger" />
        <Field seed={'collab:' + id} k="spot" className="head-spot" />
        <div className="coll-info">
          <h1 className={name.length > 22 ? 'long' : ''}>{name}</h1>
          <p className="coll-meta">
            Shared playlist, {data.members.length} member{data.members.length === 1 ? '' : 's'}, {data.tracks.length} song{data.tracks.length === 1 ? '' : 's'}{total > 0 && `, ${fmtDur(total)}`}
          </p>
        </div>
      </header>
      <div className="deck on-patch">
        <button className={`deck-btn solid${active ? ' down' : ''}`} disabled={!list.length} onClick={() => (isCtx && current ? toggle() : playContext(list, 0, item))}><Icon name={active ? 'pause' : 'play'} size={18} />{active ? 'Pause' : 'Play'}</button>
        <button className={`deck-btn ${shuffle ? 'solid' : ''}`} disabled={!list.length} aria-pressed={shuffle} onClick={() => setShuffle(!shuffle)}><Icon name="shuffle" size={18} />Shuffle</button>
        <button className="icon-btn" aria-label="More options" onClick={menu}><Icon name="dots" size={24} /></button>
      </div>
      {planSub !== undefined && !pro && (
        <div className="set-row collab-note" role="status">
          <span>Calify Pro ended. You can still see this playlist; upgrade to add songs.</span>
          {CHECKOUT && <button className="white-btn" onClick={openCheckout}>Upgrade</button>}
        </div>
      )}
      <div className="coll-body">
        {rows.length > 0 && !list.length && <p className="sub pad">None of these songs are in your library yet, so there is nothing to play.</p>}
        {!rows.length && <div className="empty"><Icon name="note" size={48} /><h2>No songs yet</h2><p>Open any song's menu and choose "Add to playlist" to add it here.</p></div>}
        <div className="tracklist" role="grid">
          {rows.map(r => (
            <div key={r.id} role="row" className={`tl-row${r.match && current?.id === r.match.id && isCtx ? ' current on-patch' : ''}${r.match ? '' : ' gone'}`}
              onClick={() => mobile && play(r)} onDoubleClick={() => play(r)} onContextMenu={e => rowMenu(e, r)}>
              <span className="tl-title">
                <span className="tl-art">
                  <TrackArt track={r.match ?? r} />
                  {r.match && !mobile && <button className="tl-play" aria-label={`Play ${r.title}`} onClick={e => { e.stopPropagation(); play(r) }}><Icon name="play" size={16} /></button>}
                </span>
                <span className="tl-text">
                  <span className="tl-name">{r.title}</span>
                  <span className="tl-artist">{r.match ? r.artist : `${r.artist} · Not in your library`}</span>
                </span>
              </span>
              <span className="tl-dur">
                <span className="d">{fmt(r.duration)}</span>
                {(r.match || mayRemove(r)) && <button className="icon-btn tl-more" aria-label="More options" onClick={e => { e.stopPropagation(); rowMenu(e, r) }}><Icon name="dots" size={16} /></button>}
              </span>
            </div>
          ))}
        </div>
        <div className="view-foot" />
      </div>
    </div>
  )
}

const fmtDur = s => `${Math.round(s / 60)} min`

export const COLLAB_TITLE = { new: 'New shared playlist', join: 'Join a shared playlist', rename: 'Rename' }

// One small form for the three name/code prompts; the host is the app's DialogHost.
export function CollabDialog({ d, close }) {
  const [v, setV] = useState(d.name || '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const join = d.collab === 'join'
  const submit = async e => {
    e.preventDefault()
    setErr(''); setBusy(true)
    try {
      if (join && normalizeCode(v) && !useStore.getState().user) throw new Error('Sign in to join a shared playlist.')
      if (d.collab === 'rename') { await renameCollab(d.id, v); toast('Renamed') }
      else {
        const id = await (join ? joinCollab(v) : createCollab(v))
        useStore.getState().go({ name: 'collection', kind: 'collab', id })
      }
      close()
    } catch (x) { setErr(x.message); setBusy(false) }
  }
  return (
    <form style={{ display: 'contents' }} onSubmit={submit}>
      <label className="field"><span>{join ? 'Invite code' : 'Name'}</span>
        <input autoFocus value={v} maxLength={join ? 20 : 80} placeholder={join ? 'XXXXX-XXXXX' : ''} autoCapitalize={join ? 'characters' : undefined} autoComplete="off" spellCheck={false} onChange={x => setV(x.target.value)} />
      </label>
      {err && <p className="sub" role="alert">{err}</p>}
      <button className="white-btn right" disabled={busy}>{join ? 'Join' : d.collab === 'rename' ? 'Save' : 'Create'}</button>
    </form>
  )
}
