// Replaced at build time by vite `define`; tests set globalThis.__APP_VERSION__.
export const APP_VERSION = __APP_VERSION__

export const CHANGELOG = [
  {
    version: '1.6.0', date: '2026-12-19',
    new: [
      'The big cover is now a vinyl record that spins slowly while music plays, on phones and in full screen',
      'Swiping to skip is animated: the cover or mini player follows your finger, with the next song waiting underneath',
      'Full screen on Windows: drag the record left or right to skip songs',
      'Upgrade to Calify Pro, or manage it, from Settings',
    ],
    fixed: [
      'Android: "Sync my library" now uploads the songs you already imported',
      'Library sync says when it is waiting for Wi-Fi, and one unreadable song no longer holds up the rest',
    ],
  },
  {
    version: '1.5.0', date: '2026-12-19',
    new: ['Swipe the mini player or the big cover left or right to skip songs'],
    fixed: [],
  },
  {
    version: '1.4.0', date: '2026-12-09',
    new: ['Sound boost: play louder than full volume (Preferences, Playback)'],
    fixed: ["Android: songs play at full volume, so the phone's volume keys are all you need"],
  },
  {
    version: '1.3.1', date: '2026-12-09',
    new: ['Windows: Calify draws its own window buttons in the calico style'],
    fixed: [
      'The cover in the side panel is square instead of stretching to the photo',
      'Space between the About text and "Check for updates" in Settings',
    ],
  },
  {
    version: '1.3.0', date: '2026-12-09',
    new: [
      'Menus, dialogs, toasts and the player sheet now slide and fade in and out smoothly',
      "Changing a song's cover also saves it inside the file (MP3, M4A, FLAC, Ogg)",
      'Sharper Calify icon on Windows and Android',
    ],
    fixed: [
      'Buttons keep one line and a touch-sized height on phones',
      'The back button, New menu and volume knob no longer overlap other controls',
      'Spacing and animation timing are consistent across the app',
    ],
  },
  {
    version: '1.2.0', date: '2026-12-09',
    new: [
      'A new calico look: every song and list wears its own coat',
      'Soft, pressable controls, and the sleeping cat moves',
      'Preferences: light or dark, animations, autoplay, crossfade and an equalizer (crossfade and equalizer on Windows and web)',
      'Windows: open at login, close to tray, start minimized',
      'Rename your songs and change their covers',
      'A web player at play.calify.zjkm.tech',
    ],
    fixed: [
      'The speaker button only appears where it can switch speakers (Windows)',
      "Listen together: listeners' audio is no longer blocked from the join page",
    ],
  },
  {
    version: '1.1.2', date: '2026-11-18',
    new: [],
    fixed: ['Windows: updates install again (if one failed, uninstall Calify and install this version once)'],
  },
  {
    version: '1.1.1', date: '2026-11-18',
    new: [],
    fixed: ["Listen together: the screen no longer goes blank when someone joins or sends a message"],
  },
  {
    version: '1.1.0', date: '2026-11-17',
    new: [
      'Accounts with Google sign-in',
      'Profiles you can customise: photo, background, bio, theme and accent colour',
      'Followers and public playlists',
      'Listen together: up to 5 people, the host controls the music, and you can chat',
      "What's New page",
      'Report a bug',
      'Check for updates',
    ],
    fixed: [
      'Removing an imported file now removes only that file',
      'Longer battery life: animations pause when Calify is hidden, and the full-screen view is lighter',
      'Spotify login and CSV import removed',
    ],
  },
  {
    version: '1.0.0', date: '2026-11-15',
    new: [
      'First release: a Spotify-style player for Windows and Android',
      'Play your own music files',
      'Synced lyrics',
      'A calico look, with the cat',
    ],
    fixed: [],
  },
]
