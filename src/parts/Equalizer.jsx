import { useStore } from '../store'
import { EQ_BANDS, eqPath } from '../playback'

const hz = f => f < 1000 ? `${f} Hz` : `${f / 1000} kHz`
const db = g => `${g > 0 ? '+' : ''}${g} dB`

// Five faders standing in one field of the coat: the ginger shape's top edge is the sound you've set.
export function Equalizer() {
  const eq = useStore(s => s.eq)
  const set = (i, g) => useStore.setState({ eq: eq.map((v, k) => k === i ? g : v) })
  return (
    <section>
      <div className="eqz-head">
        <h2>Equalizer</h2>
        <button className="outline-btn sm" disabled={eq.every(g => !g)} onClick={() => useStore.setState({ eq: EQ_BANDS.map(() => 0) })}>Reset</button>
      </div>
      <div className="eqz">
        {eq.map((g, i) => <b key={i} className="eqz-db">{db(g)}</b>)}
        <div className="eqz-plot">
          <svg viewBox="0 0 500 100" preserveAspectRatio="none" aria-hidden="true">
            {EQ_BANDS.map((f, i) => <line key={f} x1={100 * i + 50} x2={100 * i + 50} y1="0" y2="100" />)}
            <path d={eqPath(eq)} />
          </svg>
          {EQ_BANDS.map((f, i) => (
            <input key={f} type="range" min="-12" max="12" step="1" value={eq[i]} aria-label={`${hz(f)} gain`} aria-orientation="vertical" aria-valuetext={db(eq[i])}
              onChange={e => set(i, +e.target.value)} onDoubleClick={() => set(i, 0)} />
          ))}
        </div>
        {EQ_BANDS.map((f, i) => <span key={f} className="eqz-hz">{hz(f)}<small>{i === 0 ? 'Bass' : i === EQ_BANDS.length - 1 ? 'Treble' : ''}</small></span>)}
      </div>
    </section>
  )
}
