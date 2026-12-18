# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

One React codebase, shipped as a Windows app (Electron), an Android app (Capacitor) and a web player (play.calify.zjkm.tech). The design language is the same everywhere; narrow screens get a mobile layout.

## Users

The owner and their friends. A personal music player for a small circle of people who know each other, who play their own music files and often listen together.

## Product Purpose

Calify plays music you already own (imported MP3, M4A, FLAC, WAV, OGG files) with synced lyrics, playlists and a queue, for free. Nothing is uploaded unless you turn on Pro library sync. Playing your own music never needs a subscription; the optional Calify Pro plan ($4 a month) adds bigger Listen together rooms, collaborative playlists and listening stats, and a synced library: your imported songs are stored only for you, never shared, and you can download them on your other devices. Signing in with Google adds a profile, following and Listen together. Success: friends reach for Calify to play their own music and to listen at the same time.

## Positioning

A player for your own files that friends can listen to together: one host plays, up to four friends hear the same moment, chat and add songs to the host's queue. It is not a streaming catalogue, and it should look and feel unmistakably its own, not like Spotify.

## Operating Context

- Local files are imported once and kept in app storage (in the browser on the web).
- Listen together: the host shares a `CALI-0000` code or a join link and approves each joiner; listeners can't control playback.
- Used on Windows desktops, Android phones (including in the background with the screen off) and in desktop browsers.

## Capabilities and Constraints

- Library: Liked Songs, playlists, local files, recent searches; queue, shuffle, repeat; Now Playing, full-screen player, lyrics view; desktop miniplayer; output device picker; OS media controls.
- Pro library sync (optional): imported songs are copied to private cloud storage, 10 GB, only you can play or download them; if Pro ends they stay downloadable for 30 days.
- Accounts (optional, Google only): profile with photo, background image, bio, name, accent colour and theme; public playlists (song list and cover only, not playable); followers and following; last played song.
- Listen together: 2 to 5 people, host approval, chat, queue requests, invites, join links.
- What's New, Report a bug, Check for updates (Windows and Android).
- Every feature must stay reachable after a redesign. Signed-out and offline local playback must keep working.
- Users choose an accent colour and a theme for their whole app, and a background for their profile; visitors see a profile tinted with its owner's accent.

## Brand Commitments

- The name **Calify**.
- **The calico cat**: the mascot (CaliCat, perched on the Now Playing art) and the cat motif, including the cat-head avatar.
- The current ginger and dark-brown colours and the current app icon are not binding.

## Evidence on Hand

- No testimonials, user counts, press or reviews exist. Don't invent any.
- Real assets: `src/Calify.ico`, `src/Calify.png`, `site/public/icon.png`, and the CaliCat component (`src/parts/CaliCat.jsx`).
- Website: calify.zjkm.tech (landing page in progress in `site/`), plus the join and privacy pages.

## Product Principles

1. Your own music first: nothing depends on a catalogue, and playing your music never needs a subscription.
2. Better together: listening with friends is the reason to sign in.
3. Unmistakably Calify: a distinct identity, never a lookalike of another player.
4. Quiet when playing: the interface steps back once the music starts, and stays light on battery.
