---
name: Calify
description: A player for your own music, worn as a calico coat.
colors:
  ground-ink: "#120d0a"
  patch-cream: "#f6ead8"
  ginger: "#f08a3c"
  text-cream: "#fbf3e6"
  sub-fawn: "#c9b8a3"
  midnight-ground: "#0a0f1a"
  midnight-patch: "#e8eefb"
  daylight-ground: "#f6f3ee"
  daylight-patch: "#161311"
typography:
  display:
    fontFamily: "Bricolage Grotesque Variable, Figtree Variable, system-ui, sans-serif"
    fontSize: "clamp(44px, 6.6vw, 96px)"
    fontWeight: 800
    lineHeight: 0.92
    letterSpacing: "-0.04em"
    fontVariation: "'wdth' 92"
  headline:
    fontFamily: "Bricolage Grotesque Variable, Figtree Variable, system-ui, sans-serif"
    fontSize: "clamp(28px, 9vw, 40px)"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.03em"
    fontVariation: "'wdth' 92"
  lyric:
    fontFamily: "Bricolage Grotesque Variable, Figtree Variable, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    letterSpacing: "-0.015em"
    fontVariation: "'wdth' 92"
  title:
    fontFamily: "Figtree Variable, Segoe UI, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 500
  body:
    fontFamily: "Figtree Variable, Segoe UI, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
  label:
    fontFamily: "Figtree Variable, Segoe UI, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
rounded:
  art: "6px"
  art-sm: "4px"
  panel: "8px"
  control: "10px"
  round: "50%"
spacing:
  xs: "6px"
  sm: "10px"
  md: "14px"
  lg: "18px"
components:
  play-button:
    backgroundColor: "{colors.ground-ink}"
    textColor: "{colors.patch-cream}"
    rounded: "{rounded.round}"
    size: "68px"
  icon-button:
    textColor: "{colors.ground-ink}"
    rounded: "{rounded.round}"
    size: "44px"
  icon-button-mobile:
    textColor: "{colors.ground-ink}"
    rounded: "{rounded.round}"
    size: "48px"
  track-art:
    rounded: "{rounded.art}"
  art-empty:
    backgroundColor: "{colors.patch-cream}"
    textColor: "{colors.ground-ink}"
    rounded: "{rounded.art}"
---

# Design System: Calify

## Overview

**Creative North Star: "Calico Fields"**

The calico coat is the interface. A screen in this world is a ground of one colour with at most three large, soft-edged fields laid over it: a ginger field, a contrast patch, and a small spot. Every song wears its own coat, seeded from its track id, so the composition changes with the music and holds perfectly still while it plays. There is no blurred copy of the cover, no glass, no gradient wash: flat fields of colour carry all the atmosphere.

Content lives on the fields it sits on. The art sits on the ginger field with one soft shadow, the title is set huge and tight in the display face on the ground, and the playback deck lives entirely on the contrast patch, where every control takes the ground's colour. The mascot, CaliCat, perches on the art and keeps its pose.

**Conformance today:** the whole player app is built in this world: Now Playing (Experience) and the shell, home, library, search, collections, side panel, mini player and mobile nav (Operate, where the world shows as restraint and precise details). The website (`site/`, Persuade) is in it too: its hero is a Now Playing coat (`wide`, `tall` on phones) registered to the coat grid with container units, the downloads sit on the patch, and the closing Get section is a patch. The join and privacy pages in `site/public` still use the system font.

**Key Characteristics:**
- One ground, never more than three soft fields over it; flat fill, no gradients, glass or blur.
- The coat is seeded per song and morphs only on song change.
- Controls are plain round shapes coloured by the field beneath them.
- Heavy, tight, slightly condensed display type against a quiet medium sans.
- Stillness while playing: no continuous motion, the cat included. The one exception is the Now Playing record (desktop full screen and the phone sheet), which turns slowly.
- The playback deck always lives on the patch: the desktop player bar, the phone mini player and the Now Playing deck.

## Colors

Three fields over a ground: ink, cream, and a ginger that is the user's own accent; each theme swaps ground and patch, never the structure.

### Primary
- **Ginger** (#f08a3c): the ginger field behind the art, and the accent for selection, caret and focus outline. It is the user's chosen accent (`--accent`), so treat the value as a default, not a constant. The theme code lifts any chosen accent until it clears 3:1 against the theme's panel and raised surfaces.

### Neutral
- **Calico Ink** (#120d0a): the coat ground in the calico theme; also the colour of every control that sits on the patch.
- **Calico Cream** (#f6ead8): the contrast patch and the top spot in the calico theme; the empty-art tile; the fill of the play button's glyph.
- **Bib Cream** (#fbf3e6): primary text on the ground.
- **Fawn** (#c9b8a3): secondary text on the ground (artist line, listener line, times).
- **Midnight Ground / Patch** (#0a0f1a / #e8eefb): the same roles in the midnight theme.
- **Daylight Ground / Patch** (#f6f3ee / #161311): daylight inverts the coat, a pale ground with an ink patch, so controls on the patch turn pale.

### Named Rules
**The Three Fields Rule.** A coat has one ground and at most three fields: ginger, patch, spot. Never add a fourth, never stack a gradient, blur or glass layer on top.

**The Field Owns Its Ink Rule.** Anything sitting on the patch takes the ground's colour as its text and icon colour; secondary text on the patch is the ground mixed 72% into the patch, and tracks are the ground mixed 22% into the patch. Never place accent-coloured controls on the patch.

**The Accent Is Theirs Rule.** Ginger is whatever accent the user picked, passed through the contrast floor. Never hard-code the ginger hex in a surface.

## Typography

**Display Font:** Bricolage Grotesque Variable (with Figtree Variable, system-ui)
**Body Font:** Figtree Variable (with Segoe UI, system-ui)

**Character:** A heavy, tight, slightly condensed grotesque (width axis at 92) for the things you read at a glance, against a clean geometric sans kept at medium weight for everything else.

### Hierarchy
- **Display** (800, clamp(44px, 6.6vw, 96px), 0.92): the song title on desktop Now Playing; balanced, up to three lines. Long titles step down to clamp(34px, 4.4vw, 64px).
- **Headline** (800, clamp(28px, 9vw, 40px), 1): the song title on mobile Now Playing; one line, ellipsised.
- **Lyric** (700, 22px): synced lyric lines in the display face; the current line in full text colour, others at 38% foreground.
- **Title** (500, 22px desktop / 16px mobile): the artist line, in Fawn.
- **Label** (600, 15px): the listener line ("With A, B and N more").
- **Body** (400, 14px base): everything else. Times use tabular numerals.

### Named Rules
**The Loud and Quiet Rule.** The display face is for the one thing read at a glance on each screen: the song title and lyrics in Now Playing, the page title elsewhere (the home greeting, a list's name), and the Calify wordmark. Shelf and section headings, rows and controls are Figtree; nothing in between competes with the title.

## Layout

The coat and the content share one grid. Desktop Now Playing draws on a 160 x 100 box over the whole screen (1 unit = 0.625vw across, 1vh down); mobile draws on 100 x 216 (1 unit = 1vw across, 100dvh/216 down). The coat's fields are placed in those units, and the CSS places art, title and controls in the same units so content and fields stay registered.

- **Desktop:** art at left-centre (left 7.5vw, top 14vh, min(27.5vw, 44vh) square) on the ginger field; title block to its right from 52.5vw; the playback deck (progress, transport, device and volume) on the patch, bottom-right from 60vw, 80vh to 97vh. The progress rule spans the patch, not the screen.
- **Mobile:** art centred near the top on the ginger field; title and artist beneath; progress below; transport, tools and the listener line stacked on the patch, which runs off the sides and bottom.
- **Spacing:** tight and local. Title stack gaps of 18px, control gaps of 10 to 16px, listener faces overlapping by 8px. Fields bleed off the screen edges; content never touches them.

### Named Rules
**The Registered Grid Rule.** Content positions are expressed in the coat's own units, never as free-floating flex layout over a decorative background. If a field moves, the content it holds moves with it.

### App Shell (Operate)
- **One ground:** `--bg` and `--panel` are the coat ground in every theme. Columns (library, page, side panel) are not boxed; a 1px hairline at 8% foreground separates them.
- **Top bar:** the Calify wordmark (display face, takes you home), back and forward, then the search field left-aligned beside them; Listen together, the app menu and the account avatar on the right. No centred home disc.
- **Deck on the patch:** the desktop player bar is a full-bleed strip of the patch colour and the phone mini player a patch-coloured pill; both use the on-patch ink scope.
- **Page headers:** a list's page opens on its coat as a banner, seeded from `kind:id`: a large ginger field off the top-right corner, a patch spot beside it, and the name on clean ground at the bottom left over one plain line ("4 songs, 2 min 58 sec"). No cover and no type-and-owner formula. Under it a patch-coloured deck holds labelled Play and Shuffle buttons and "more"; on desktop the deck stays in reach while the list scrolls.
- **Song lists:** art, title and artist, album only where it differs from the list's name, then length. No index numbers, date column or table header; play and the playing paw sit on the art. The playing row is a patch-coloured pill in the on-patch ink.
- **Coat tiles:** Home and Library show lists as wide tiles, name and song count on the left, two whole fields hung off the other corners so only the tile's edge crops them (on phones the coat takes the top and the name the bottom). The playing list's tile turns patch-coloured. Home shows songs as rows, never as a carousel.
- **Library sidebar:** one filter field, a sort button, and single-line rows: swatch, name, count. The playing list's row is a patch pill.
- **Phones:** every page that is not a tab's root shows a round back button at the top-left.

### Named Rules
**The Own Words Rule.** Calify speaks in its own words: "Library", "New", "See all", "Lately", "On this device", "History", "Search your music", and a time-of-day greeting ("Good evening") with the first name when known. Never borrow another player's stock phrases.

## Elevation & Depth

Depth comes from flat fields overlapping, not shadows. On the coat itself only two things cast a shadow, the art and the cat; the only other shadows belong to layers that float over the page (menus, the search dropdown, dialogs, toasts).

### Shadow Vocabulary
- **Art lift** (`box-shadow: 0 28px 60px -16px rgba(0, 0, 0, .5)`): under the track art only.
- **Cat perch** (`filter: drop-shadow(0 6px 10px rgba(0, 0, 0, .45))`): under CaliCat on the art.
- **Floating layer** (`box-shadow: 0 16px 24px rgba(0, 0, 0, .5)` for the search dropdown; menus, dialogs and toasts use the same dark, soft drop): only on layers above the page, never on fields or controls.
- **Face ring** (`box-shadow: 0 0 0 2px <field colour>`): a solid ring in the colour of the field beneath, separating overlapped listener avatars. Not a shadow; a cut-out.

### Named Rules
**The Flat Fields, Soft Controls Rule.** Coat fields, tiles, rows and pages stay flat. What you press or slide is neumorphic: moulded from the surface it sits on, lit from the top-left, with a light and a shade token per surface (`--hi`, `--lo`; the patch has its own pair).

- **Raised** (`--raise`): transport, Play, deck, pill, chip and avatar buttons. Toolbar icons stay flat until hovered.
- **Pressed in** (`--sink`): while pressed, and latched for shuffle and repeat when on and for Play while music runs. Also search, text fields, toggles, the equalizer well, and the progress and volume grooves with their moulded knobs.
- Raised to pressed is one morph (the four shadow slots always match) with a short spring back; none under reduced motion.
- Shadows are never the only sign of state: latched toggles keep their dot, fill or icon change, and focus keeps its outline.

## Shapes

Fields are soft organic blobs: eight wobbling rim points on a superellipse, smoothed into cubic curves. The ginger field and spot are rounder (exponent 2); the patch is squarer (exponent 4) so it can hold a deck of controls. Every coat uses the same path command structure, which is what lets one song's coat morph into the next. Controls are perfect circles. Art has gently softened corners (6px at card size and up, 4px in rows and the player bar); the search field and the phone mini player are softly rounded (10px).

## Components

### Coat (signature)
The song's three fields over the ground, one SVG stretched over the whole player, seeded from the track id. On song change the paths morph to the new coat in one 700ms move (`cubic-bezier(.16, 1, .3, 1)`), fills cross-fade in 400ms; nothing moves while the song plays. Reduced motion swaps instantly. Not interactive, hidden from assistive tech.

### Buttons
- **Shape:** circles (50%).
- **Play / pause:** the largest control (68px), a ground-coloured disc with a patch-coloured glyph when on the patch.
- **Icon buttons:** transparent circles, 44px desktop and 48px mobile in the transport, 40px for secondary tools; icon in the field's ink. Toggled-on state keeps the same ink (no accent on the patch).
- **Focus:** 2px outline in the accent, 2px offset.

### Progress
A 5px rounded rule spanning the patch on desktop; times in tabular numerals in the patch's secondary ink. On mobile it sits above the patch with the knob always visible.

### Equalizer
Five vertical faders standing in one flat accent field whose top edge is the curve through the knobs, rounded like a coat field. Knobs are text-coloured discs with a ground-coloured ring; dB above, frequency below, "Bass" and "Treble" at the ends. Native range inputs, registered to the same five columns as the field; double-tap a knob to zero it.

### Track Art
Square, 6px corners (4px in rows and the player bar), art lift shadow on the Now Playing cover only. With no artwork, everywhere: a patch-coloured tile with a ground-coloured glyph; on the patch it inverts to a ground tile with a patch glyph. Every list (Liked Songs, Local Files, History, each playlist) wears its own small flat coat on the patch colour, never a cover mosaic; the first three add their glyph on a patch disc. Glyphs on art tiles are never in the accent.

On Now Playing (desktop full screen and the phone sheet) the art is a vinyl record: a black disc in every theme with hard-edged grooves and a thin brown rim (it overhangs the black ground on phones), the cover as its round label (62%), and a spindle hole in the accent. Only the label turns, once every 20s while music plays, and it holds its angle when paused. Still under reduced motion and with animations off.

### Swipe to Skip
The Now Playing record and the phone mini player are a stack of cards: drag left for the next song, right for the previous. The card follows the finger one to one and tilts against the drag (6 degrees; 2 on the mini player), a tint with the next or previous glyph grows with distance (cream on the record, accent on the mini player), and the neighbouring song waits beneath at 92%, growing to full size. Past the threshold it flies off in 180ms; short of it, it springs back. CaliCat stays put. Under reduced motion or with animations off the card still follows the finger, without tilt or flight.

### Listeners
Overlapped cat-head avatars, each with a 2px ring in the colour of the field beneath, then the label line. On desktop it sits on the ground under the title; on mobile it sits on the patch and takes the patch ink.

### CaliCat
The mascot perches on the art's lower-right corner, offset outward, and in empty states. Asleep (empty states, and on the art while paused) it breathes, its z's drift, and now and then the tail or an ear flicks; awake it holds its pose, so it never competes with the turning record. Still under reduced motion and with animations off.

## Do's and Don'ts

### Do:
- **Do** build each new surface as one ground with at most three soft fields, and register its content to the fields.
- **Do** colour anything on the patch with the ground colour, via the on-patch token scope.
- **Do** let the ginger field use the user's accent after the contrast floor.
- **Do** keep the display face for the one thing read at a glance (title, lyric) at 800 weight, tight tracking, width 92.
- **Do** confine motion to change and interaction: the coat morph (700ms) and state transitions; instant under reduced motion.

### Don't:
- **Don't** add gradients, glass, blur or a blurred copy of the cover behind content.
- **Don't** add a fourth field or a continuous animation while music plays, beyond the Now Playing record (the awake cat stays still).
- **Don't** put accent-coloured controls or fills on the patch.
- **Don't** borrow another music player's shell or stock copy: no centred home disc, no duplicate quick-access row on desktop, no table header, no "Jump back in".
