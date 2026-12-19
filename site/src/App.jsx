import { useEffect, useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  WindowsOldIcon, AndroidIcon, MusicNote03Icon, QuoteDownIcon, FavouriteIcon, PaintBoardIcon,
  UserGroupIcon, RefreshIcon, Link01Icon, Message01Icon, HeadphonesIcon,
} from '@hugeicons/core-free-icons'
// The app's own coat: the site's first screen is a Calify Now Playing screen.
import { Coat } from '../../src/parts/Coat.jsx'
import { coat } from '../../src/coat.js'

const RELEASES = 'https://github.com/jshmlnd/calify/releases'
const Icon = ({ icon, className = 'size-5' }) => <HugeiconsIcon icon={icon} className={className} strokeWidth={1.8} />
const PHRASES = ['Your files.', 'Your lyrics.', 'Your friends.']

// The latest release's installer and APK; the releases page until GitHub answers (or if it doesn't).
function useRelease() {
  const [rel, setRel] = useState({ win: `${RELEASES}/latest`, apk: `${RELEASES}/latest`, version: null })
  useEffect(() => {
    fetch('https://api.github.com/repos/jshmlnd/calify/releases/latest').then(r => r.ok ? r.json() : null).then(j => {
      if (!j) return
      const url = re => j.assets?.find(a => re.test(a.name))?.browser_download_url
      setRel(r => ({ win: url(/\.exe$/i) || r.win, apk: url(/\.apk$/i) || r.apk, version: String(j.tag_name).replace(/^v/i, '') }))
    }).catch(() => {})
  }, [])
  return rel
}

const useMedia = q => {
  const [on, setOn] = useState(() => matchMedia(q).matches)
  useEffect(() => { const m = matchMedia(q), f = () => setOn(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [q])
  return on
}

// Each phrase wears its own coat; the fields morph as the line changes. Still under reduced motion.
function usePhrase() {
  const still = useMedia('(prefers-reduced-motion: reduce)')
  const [i, setI] = useState(0)
  useEffect(() => { if (still) return; const t = setInterval(() => setI(n => (n + 1) % PHRASES.length), 3400); return () => clearInterval(t) }, [still])
  return i
}

function Downloads({ rel }) {
  return (
    <div className="downloads">
      <a className="btn btn-solid" href={rel.win}><Icon icon={WindowsOldIcon} />Download for Windows</a>
      <a className="btn btn-line" href={rel.apk}><Icon icon={AndroidIcon} />Get it for Android</a>
      <a className="btn btn-line" href="https://play.calify.zjkm.tech"><Icon icon={HeadphonesIcon} />Listen using Web</a>
    </div>
  )
}

// A soft patch stretched over a section, bleeding off whichever edges the CSS puts it past.
const Patch = ({ seed, className }) => (
  <svg className={`patch ${className}`} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={coat(seed, 'band').spot} /></svg>
)

const FEATURES = [
  [MusicNote03Icon, 'Your own files', 'Play the music on your PC or phone. It never leaves your device.'],
  [QuoteDownIcon, 'Synced lyrics', 'Words that follow along with the song, line by line.'],
  [FavouriteIcon, 'Playlists and likes', 'Liked Songs, your own playlists, and a queue you control.'],
  [PaintBoardIcon, 'Make it yours', 'Calico, Midnight or Daylight themes, an accent colour, and a profile with your photo.'],
  [UserGroupIcon, 'Friends', 'Follow people, see what they last played, and share public playlists.'],
  [RefreshIcon, 'Stays up to date', 'New versions install from inside the app.'],
]

const STEPS = [
  [HeadphonesIcon, 'Start a session', 'and get a code.'],
  [Link01Icon, 'Send the link', 'or invite someone you follow.'],
  [Message01Icon, 'Listen live and chat.', "Guests can add songs from the host's library."],
]

const TAGLINE = 'An ad-free music player for the audio files on your phone, on Windows and Android.'

export default function App() {
  const rel = useRelease()
  const phone = useMedia('(max-width: 720px)')
  const i = usePhrase()
  return (
    <>
      <header className="hero">
        <Coat seed={'calify:' + PHRASES[i]} format={phone ? 'tall' : 'wide'} />
        <a href="/" className="brand">Calify</a>
        <nav className="hero-nav">
          <a href="#features">Features</a>
          <a href="#together">Listen together</a>
          <a href="#download">Download</a>
        </nav>
        <div className="hero-art"><img src="/icon.png" alt="" /></div>
        <div className="hero-title">
          <h1>Your music.<span key={i} className="phrase">{PHRASES[i]}</span></h1>
          <p className="tagline">{TAGLINE}</p>
        </div>
        <div className="hero-deck on-patch">
          <Downloads rel={rel} />
          <p className="fine">{rel.version ? `Version ${rel.version}` : 'Latest release'} · Free</p>
          <p className="tagline tagline-phone">{TAGLINE}</p>
        </div>
      </header>

      <main>
        <section id="features" className="block">
          <h2>Everything a player should do</h2>
          <p className="lede">Point Calify at your music and it looks after the rest.</p>
          <ul className="features">
            {FEATURES.map(([icon, title, text]) => (
              <li key={title}><h3><Icon icon={icon} className="size-5 ico" />{title}</h3><p>{text}</p></li>
            ))}
          </ul>
        </section>

        <section id="together" className="block together">
          <div>
            <h2>Listen together</h2>
            <p className="lede">Up to 5 people hear the same moment of the same song, wherever they are.</p>
            <ol className="steps">
              {STEPS.map(([icon, b, rest]) => (
                <li key={b}><Icon icon={icon} className="size-5 ico" /><span><b>{b}</b> {rest}</span></li>
              ))}
            </ol>
          </div>
          <div className="code on-patch">
            <Patch seed="together" className="code-patch" />
            <b>CALI-0000</b>
            <small>Codes look like this</small>
          </div>
        </section>
      </main>

      <section id="download" className="get on-patch">
        <Patch seed="get-calify" className="get-patch" />
        <h2>Get Calify</h2>
        <p>Free for Windows 10 and 11, and Android.</p>
        <Downloads rel={rel} />
        <p className="fine">On Android, allow your browser to install apps when asked.</p>
        <footer>
          <span>© 2026 Calify</span>
          <span className="links">
            <a href="/calify/privacy/">Privacy</a>
            <a href={RELEASES}>All releases</a>
            <a href="https://github.com/jshmlnd/calify/issues">Report a problem</a>
          </span>
        </footer>
      </section>
    </>
  )
}
