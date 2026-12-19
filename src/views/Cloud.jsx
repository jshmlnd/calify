import { useState, useEffect, useMemo } from 'react'
import { useStore } from '../store'
import { Field } from '../parts/Coat'
import { Icon } from '../icons'
import { refreshCloud, downloadRow, removeRow, restoreRow, cloudVisible } from '../cloud'
import { missingFromDevice, fmtBytes, errorText, usedBytes, QUOTA } from '../librarysync'

const toast = m => useStore.getState().toastMsg(m)

export function Cloud() {
  const { openMenu, local } = useStore()
  const visible = useStore(cloudVisible)
  const rows = useStore(s => s.cloud.rows)
  const deleted = useStore(s => s.cloud.deleted)
  const [busy, setBusy] = useState(new Set())   // row ids downloading now
  const [all, setAll] = useState(false)

  useEffect(() => {
    if (!visible) return
    const load = () => { refreshCloud().catch(() => {}) }   // offline keeps what is on screen
    load()
    addEventListener('focus', load)
    return () => removeEventListener('focus', load)
  }, [visible])

  const missing = useMemo(() => missingFromDevice(rows, local), [rows, local])
  const gone = useMemo(() => new Set(missing.map(r => r.id)), [missing])

  if (!visible) return <div className="view empty"><Icon name="file" size={48} /><h2>No cloud library</h2><p>Your cloud library is part of Calify Pro. Sign in with Pro to sync your songs.</p></div>

  const used = usedBytes(rows)
  const setOne = (id, on) => setBusy(b => { const n = new Set(b); on ? n.add(id) : n.delete(id); return n })
  // Returns the error text, or '' when the song is on the device.
  const get = async r => {
    setOne(r.id, true)
    try { await downloadRow(r); return '' } catch (e) { return errorText(e?.reason) } finally { setOne(r.id, false) }
  }
  const one = async r => { const bad = await get(r); if (bad) toast(bad) }
  const downloadAll = async () => {
    setAll(true)
    try {
      for (const r of missing) { const bad = await get(r); if (bad) return toast(bad) }
      toast('Downloaded')
    } finally { setAll(false) }
  }
  const remove = r => confirm(`Remove "${r.title || r.name}" from your cloud library? The copy on this device and on your other devices is not deleted.`)
    && removeRow(r).then(() => toast('Removed from cloud'), e => toast(e?.message || errorText()))
  const addBack = r => restoreRow(r).then(() => toast('Added back. It will sync again if the song is on this device.'), e => toast(e?.message || errorText()))
  const rowMenu = (e, r) => openMenu(e, [{ label: 'Remove from cloud', icon: 'trash', onClick: () => remove(r) }])

  return (
    <div className="view scroll-y coll">
      <header className="coll-head banner">
        <Field seed="cloud" k="ginger" className="head-ginger" />
        <Field seed="cloud" k="spot" className="head-spot" />
        <div className="coll-info">
          <h1>Cloud library</h1>
          <p className="coll-meta">{rows.length} song{rows.length === 1 ? '' : 's'}, {fmtBytes(used)} of {fmtBytes(QUOTA)}</p>
          <progress className="usage" aria-label="Cloud storage used" value={used} max={QUOTA} />
        </div>
      </header>
      <div className="deck on-patch">
        <button className="deck-btn solid" disabled={!missing.length || all || busy.size > 0} onClick={downloadAll}>{all ? 'Downloading…' : `Download all missing (${missing.length})`}</button>
      </div>
      <div className="coll-body">
        {!rows.length && <div className="empty"><Icon name="file" size={48} /><h2>No songs in the cloud yet</h2><p>Turn on "Sync my library" in Preferences to copy your imported songs here.</p></div>}
        <div className="tracklist" role="grid">
          {rows.map(r => (
            <div key={r.id} role="row" className="tl-row" onContextMenu={e => { e.preventDefault(); rowMenu(e, r) }}>
              <span className="tl-title">
                <span className="tl-text">
                  <span className="tl-name">{r.title || r.name}</span>
                  <span className="tl-artist">{[r.artist, fmtBytes(r.size)].filter(Boolean).join(' · ')}</span>
                </span>
              </span>
              <span className="tl-dur">
                {gone.has(r.id)
                  ? <button className="outline-btn sm" disabled={all || busy.size > 0} onClick={() => one(r)}>{busy.has(r.id) ? 'Downloading…' : 'Download'}</button>
                  : <span className="d">On this device</span>}
                <button className="icon-btn tl-more" aria-label="More options" onClick={e => rowMenu(e, r)}><Icon name="dots" size={16} /></button>
              </span>
            </div>
          ))}
        </div>
        {deleted.length > 0 && <>
          <h2 className="section-title">Removed from cloud</h2>
          <div className="tracklist" role="grid">
            {deleted.map(r => (
              <div key={r.id} role="row" className="tl-row">
                <span className="tl-title">
                  <span className="tl-text">
                    <span className="tl-name">{r.title || r.name}</span>
                    <span className="tl-artist">{r.artist}</span>
                  </span>
                </span>
                <span className="tl-dur"><button className="outline-btn sm" onClick={() => addBack(r)}>Add back</button></span>
              </div>
            ))}
          </div>
        </>}
        <div className="view-foot" />
      </div>
    </div>
  )
}
