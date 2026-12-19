import { useState } from 'react'
import { useStore } from '../store'
import { supabase } from '../supabase'
import { Spinner, useAsync } from '../ui'
import { isPro, PRICE } from '../plan'
import { CHECKOUT, openCheckout, refreshPlan } from '../billing'

const RANGES = [['week', 'This week'], ['month', 'This month'], ['year', 'This year'], ['all', 'All time']]
const plays = n => `${n} ${n === 1 ? 'play' : 'plays'}`
const span = s => s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} hours`
const who = a => a || 'Unknown artist'

function List({ title, rows, sub }) {
  if (!rows?.length) return null
  return (
    <section>
      <h2>{title}</h2>
      <ol className="stat-list">
        {rows.map((r, i) => (
          <li key={i} className="set-row">
            <b className="stat-n">{i + 1}</b>
            <span>{r.title || r.album || r.artist || 'Unknown'}{sub(r) && <small>{sub(r)}</small>}</span>
            <span className="stat-plays">{plays(r.plays)}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Body({ range }) {
  const [tries, setTries] = useState(0)
  const user = useStore(s => s.user), planSub = useStore(s => s.planSub)
  const pro = isPro(planSub)
  const res = useAsync(async () => {
    if (!user || !pro || !supabase) return null
    const { data, error } = await supabase.rpc('my_stats', { p_range: range })
    if (error) throw error
    return data
  }, [range, pro, user?.id, tries])
  if (planSub === undefined) return (
    <section>
      <Spinner />
      <p className="sub">Checking your plan…</p>
      <button className="outline-btn sm" onClick={refreshPlan}>Try again</button>
    </section>
  )
  if (!pro) return (
    <section>
      <div className="set-row">
        <span>Stats are part of Calify Pro.<small>Your listening is still being counted, so they'll be waiting when you upgrade.</small></span>
        {CHECKOUT && <button className="white-btn" onClick={openCheckout}>Upgrade</button>}
      </div>
      {CHECKOUT && <p className="sub">{PRICE}</p>}
    </section>
  )
  if (res.loading) return <Spinner />
  if (res.error || !res.data) return <section><p className="sub">Couldn't load your stats.</p><button className="outline-btn sm" onClick={() => setTries(t => t + 1)}>Try again</button></section>
  const d = res.data
  if (!d.plays) return <p className="sub">Play some music and your stats will show up here.</p>
  return (
    <>
      <p className="stat-sum"><b>{span(d.secs)}</b> listened · {plays(d.plays)}</p>
      <List title="Top songs" rows={d.tracks} sub={r => who(r.artist)} />
      <List title="Top artists" rows={d.artists.map(r => ({ ...r, artist: who(r.artist) }))} sub={() => ''} />
      <List title="Top albums" rows={d.albums.map(r => ({ ...r, album: r.album || 'Unknown album' }))} sub={r => who(r.artist)} />
    </>
  )
}

export function Stats() {
  const user = useStore(s => s.user)
  const [range, setRange] = useState('month')
  return (
    <div className="view scroll-y pad-view settings">
      <h1 className="section-title">Listening stats</h1>
      {!user ? <p className="sub">Sign in to see your stats.</p> : <>
        <span className="set-btns">
          {RANGES.map(([k, l]) => <button key={k} className={`chip ${range === k ? 'on' : ''}`} aria-pressed={range === k} onClick={() => setRange(k)}>{l}</button>)}
        </span>
        <Body range={range} />
      </>}
      <div className="view-foot" />
    </div>
  )
}
