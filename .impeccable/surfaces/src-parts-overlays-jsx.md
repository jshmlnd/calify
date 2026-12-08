---
version: 1
slug: "src-parts-overlays-jsx"
primary_target: "src/parts/Overlays.jsx"
related_targets: []
---

# Now Playing

Scope: the full-screen player (desktop FullScreen) and the mobile Now Playing sheet. Mode: Experience. First surface of the Calico Fields world; the rest of the app and the website extend it afterwards.

Audience and job: the owner and friends, playing their own music, often listening together. Glance at what's playing, control it, read the lyrics, see who's here.

Constraints: every existing control and state stays reachable (play/pause, next/previous, seek, shuffle, repeat, like, volume, lyrics, queue, devices, Listen together, exit). Listeners can't control playback. User accent colour and theme (calico, midnight, daylight) stay user choices. Quiet while playing: no continuous animation; motion only on song change and interaction. Must not look like Spotify, must not read as retro or as a costume, must feel polished.

## Direction contract

THESIS: The calico coat is the interface. Every song has its own coat: three colour fields (white, ginger, black) in soft organic patches that reshape when the song changes. Refuses the category default of a centred cover over a blurred copy of itself.

OWN-WORLD: White field (#f6f3ee in daylight; theme surface otherwise), a ginger field in the user's accent, an ink-black field (#161311). Large soft-edged patches, never more than three; no gradients, glass or blur. Clean geometric sans, heavy tight display for titles, quiet medium for everything else. Controls are plain round shapes on the field they sit on.

STORY: The listener sees what's playing at a glance, reads the lyric, controls playback, sees who's listening with them, and notices each song wears its own coat.

FIRST VIEWPORT: Desktop: art 420px at left-centre with a soft shadow, the title huge to its right, artist below; a ginger patch upper left behind the art, a black patch lower right holding the controls, a small black patch at top. The progress rule sits on the controls patch, spanning the patch rather than the screen, because the patch owns the whole playback deck (amended after the finish review); play/pause is the largest round control. Mobile: the art on top, patches behind, title, progress and controls stacked.

FORM: Calico Fields, IMPECCABLE'S PICK, rank 1 of the grounded list; seed:48c0f40091e4c435. Signature interaction: on song change the patches morph into the new song's coat (shape derived from the track id), one orchestrated 700ms move, nothing moving while the song plays. Motion respects reduced motion (instant swap).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
