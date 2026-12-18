import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { Slider } from '../ui'
import { setVolume, canFx, BOOSTS } from '../player'
import { Equalizer } from '../parts/Equalizer'
import { effectiveTheme } from '../theme'
import { Toggle } from './Misc'
import { isPro } from '../plan'
import { CHECKOUT, openCheckout, openPortal } from '../billing'

const set = useStore.setState

const Row = ({ label, hint, children }) => (
  <div className="set-row"><span>{label}{hint && <small>{hint}</small>}</span>{children}</div>
)
const Range = ({ label, value, max, onChange, text }) => (
  <span className="set-range"><Slider label={label} value={value} max={max} onChange={onChange} /><b>{text}</b></span>
)

const PRO_PERKS = ['Listen together rooms of 5', 'Your library synced across devices (coming soon)', 'Collaborative playlists (coming soon)', 'Listening stats (coming soon)']

function Pro() {
  const planSub = useStore(s => s.planSub), signedIn = useStore(s => !!s.user)
  if (!signedIn || !CHECKOUT || planSub === undefined) return null
  const pro = isPro(planSub)
  return (
    <section>
      <h2>Calify Pro</h2>
      {pro
        ? <Row label="You're on Pro" hint={`Active until ${new Date(planSub.pro_until).toLocaleDateString()}`}>
            {planSub.portal_url && <button className="outline-btn sm" onClick={openPortal}>Manage</button>}
          </Row>
        : <Row label="$4 a month" hint="Playing your own music is always free. Pro adds the extras below."><button className="white-btn" onClick={openCheckout}>Upgrade</button></Row>}
      <ul className="set-perks">{PRO_PERKS.map(p => <li key={p}>{p}</li>)}</ul>
    </section>
  )
}

export function Preferences() {
  const { volume, muted, autoplay, crossfade, motion, boost } = useStore()
  const light = useStore(s => effectiveTheme(s.themePref, s.user && s.profile?.theme) === 'daylight')
  return (
    <div className="view scroll-y pad-view settings">
      <h1 className="section-title">Preferences</h1>
      <section>
        <h2>Appearance</h2>
        <Row label="Theme">
          <span className="set-btns">
            {[['dark', 'Dark'], ['light', 'Light']].map(([k, l]) => (
              <button key={k} className={`chip ${light === (k === 'light') ? 'on' : ''}`} aria-pressed={light === (k === 'light')} onClick={() => set({ themePref: k })}>{l}</button>
            ))}
          </span>
        </Row>
        <Row label="Animations" hint="Turn off to make everything change instantly.">
          <Toggle label="Animations" on={motion} onClick={() => set({ motion: !motion })} />
        </Row>
      </section>
      <section>
        <h2>Playback</h2>
        {canFx && <Row label="Volume level">
          <Range label="Volume level" value={muted ? 0 : volume} max={1} onChange={setVolume} text={`${Math.round((muted ? 0 : volume) * 100)}%`} />
        </Row>}
        <Row label="Sound boost" hint={canFx ? 'Plays louder than full volume. High can sound harsher on loud songs.' : 'Plays louder than full volume. If music stops when the screen is off, turn this off.'}>
          <span className="set-btns">
            {BOOSTS.map(([l, db]) => <button key={l} className={`chip ${boost === db ? 'on' : ''}`} aria-pressed={boost === db} onClick={() => set({ boost: db })}>{l}</button>)}
          </span>
        </Row>
        <Row label="Autoplay" hint="When your queue ends, keep playing other songs from your library.">
          <Toggle label="Autoplay" on={autoplay} onClick={() => set({ autoplay: !autoplay })} />
        </Row>
        {canFx && <Row label="Crossfade songs" hint="Blend the end of one song into the next.">
          <Range label="Crossfade seconds" value={crossfade} max={12} onChange={v => set({ crossfade: Math.round(v) })} text={crossfade ? `${crossfade} s` : 'Off'} />
        </Row>}
      </section>
      <Pro />
      {canFx && <Equalizer />}
      {window.calify?.prefs && <WindowPrefs />}
      <div className="view-foot" />
    </div>
  )
}

// Windows app only: these live in the Electron main process, which needs them before the page loads.
function WindowPrefs() {
  const [p, setP] = useState(null)
  useEffect(() => { window.calify.prefs().then(setP) }, [])
  if (!p) return null
  const flip = k => window.calify.prefs({ [k]: !p[k] }).then(setP)
  return (
    <section>
      <h2>Startup and window</h2>
      {[
        ['openAtLogin', 'Open at Windows login', 'Start Calify when you sign in to Windows.'],
        ['startMinimized', 'Start minimized', 'Open in the background.'],
        ['closeToTray', 'Close to tray', 'The close button keeps the music playing. Quit from the tray icon.'],
      ].map(([k, label, hint]) => (
        <Row key={k} label={label} hint={hint}><Toggle label={label} on={p[k]} onClick={() => flip(k)} /></Row>
      ))}
    </section>
  )
}
