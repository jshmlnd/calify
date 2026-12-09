const { app, BrowserWindow, ipcMain, Menu, shell, Tray } = require('electron')
const fs = require('fs')
const path = require('path')
const http = require('http')
const { autoUpdater } = require('electron-updater')

let win, normalBounds, tray, quitting
const ICON = path.join(__dirname, '../build/icon.png')
const showWin = () => { if (!win) return; win.show(); if (win.isMinimized()) win.restore(); win.focus() }

// Startup and window behaviour, kept here because it applies before the page loads.
const prefs = { openAtLogin: false, startMinimized: false, closeToTray: false }
const prefsFile = () => path.join(app.getPath('userData'), 'window.json')
function loadPrefs() { try { Object.assign(prefs, JSON.parse(fs.readFileSync(prefsFile(), 'utf8'))) } catch { /* first run */ } }
function syncTray() {
  if (prefs.closeToTray && !tray) {
    tray = new Tray(ICON)
    tray.setToolTip('Calify')
    tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open Calify', click: showWin }, { label: 'Quit', click: () => app.quit() }]))
    tray.on('click', showWin)
  } else if (!prefs.closeToTray && tray) { tray.destroy(); tray = null }
}
ipcMain.handle('prefs', (_, patch) => {
  if (patch) {
    for (const k of Object.keys(prefs)) if (typeof patch[k] === 'boolean') prefs[k] = patch[k]
    fs.writeFileSync(prefsFile(), JSON.stringify(prefs))
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: prefs.openAtLogin })
    syncTray()
  }
  return { ...prefs }
})
app.on('before-quit', () => { quitting = true })
if (!app.requestSingleInstanceLock()) app.quit()

// Listen together links: calify://join/CALI-0000 (the renderer validates the code).
const joinCode = argv => argv.map(a => /^calify:\/\/join\/([^/?#]+)/i.exec(String(a))?.[1]).find(Boolean)
let pendingJoin = joinCode(process.argv)   // started by a link
const sendJoin = code => { if (!code) return; if (win) { showWin(); win.webContents.send('join', code) } else pendingJoin = code }
// Packaged only: in dev this would point calify:// at the bare Electron binary. The NSIS installer registers it too.
if (app.isPackaged) app.setAsDefaultProtocolClient('calify')
app.on('open-url', (e, url) => { e.preventDefault(); sendJoin(joinCode([url])) })   // macOS
ipcMain.handle('join-pending', () => { const c = pendingJoin; pendingJoin = null; return c })

function create() {
  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 820, minHeight: 600,
    backgroundColor: '#000000', title: 'Calify',
    icon: ICON, show: !prefs.startMinimized,
    frame: false,   // Calify draws its own window buttons
    webPreferences: { preload: path.join(__dirname, 'preload.cjs') },
  })
  Menu.setApplicationMenu(null)
  if (prefs.startMinimized && !prefs.closeToTray) win.minimize()   // otherwise it waits in the tray
  const sendMax = () => win.webContents.send('win-max', win.isMaximized())
  win.on('maximize', sendMax); win.on('unmaximize', sendMax)
  win.on('close', e => { if (prefs.closeToTray && !quitting) { e.preventDefault(); win.hide() } })
  const dev = process.env.VITE_DEV_SERVER_URL
  dev ? win.loadURL(dev) : win.loadFile(path.join(__dirname, '../dist/index.html'))
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' } })
}

ipcMain.on('mini', (_, on) => {
  if (on) {
    normalBounds = win.getBounds()
    win.setMinimumSize(280, 280)
    win.setBounds({ width: 340, height: 400 })
    win.setAlwaysOnTop(true, 'floating')
  } else {
    win.setAlwaysOnTop(false)
    win.setMinimumSize(820, 600)
    if (normalBounds) win.setBounds(normalBounds)
  }
})
ipcMain.on('win', (_, a) => { if (a === 'min') win.minimize(); else if (a === 'max') win.isMaximized() ? win.unmaximize() : win.maximize(); else if (a === 'close') win.close() })
ipcMain.on('zoom', (_, f) => win.webContents.setZoomFactor(f))
ipcMain.on('quit', () => app.quit())

// Supabase project URL (same as VITE_SUPABASE_URL; main can't read Vite env). Only its Google sign-in page may be opened.
const AUTH_PREFIX = 'https://yfbfsskdalovjpdbcndq.supabase.co/auth/v1/authorize?'

// Sign-in: catch the redirect on a one-shot 127.0.0.1 server (fixed port 43821, in the Supabase redirect allow-list).
// Resolves with the callback's query ('?code=…' or '?error=…').
ipcMain.handle('auth', (_, url) => new Promise((resolve, reject) => {
  if (typeof url !== 'string' || !url.startsWith(AUTH_PREFIX)) return reject(new Error('Bad sign-in URL'))
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1')
    if (u.pathname !== '/callback') { res.writeHead(404); return res.end() }
    const msg = u.searchParams.has('code') ? 'You’re signed in to Calify. You can close this tab.' : 'Sign-in didn’t finish. You can close this tab and try again in Calify.'
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(`<!doctype html><title>Calify</title><body style="margin:0;height:100vh;display:grid;place-items:center;background:#1a1410;color:#fbf3e6;font:18px system-ui">${msg}</body>`)
    clearTimeout(timer); srv.close()
    showWin()
    resolve(u.search)
  })
  const timer = setTimeout(() => { srv.close(); reject(new Error('Sign-in timed out')) }, 5 * 60 * 1000)
  srv.on('error', e => { clearTimeout(timer); reject(new Error(e.code === 'EADDRINUSE' ? 'Port 43821 is busy, so sign-in cannot finish. Close the app using it and try again.' : e.message)) })
  srv.listen(43821, '127.0.0.1', () => shell.openExternal(url))
}))

// Updates from GitHub Releases (build.publish): download in the background, install on restart or quit.
autoUpdater.autoDownload = true
autoUpdater.autoInstallOnAppQuit = true
let readyVersion = null
autoUpdater.on('error', e => console.error('update:', e.message))   // without a listener an 'error' event would throw
autoUpdater.on('update-downloaded', i => { readyVersion = i.version; win?.webContents.send('update-ready', i.version) })
ipcMain.handle('update-check', async () => {
  if (readyVersion) return 'ready'
  if (!app.isPackaged) return 'none'   // electron-updater skips unpackaged runs
  try { return (await autoUpdater.checkForUpdates())?.isUpdateAvailable ? 'downloading' : 'none' } catch { return 'error' }
})
ipcMain.handle('update-ready', () => readyVersion)
// Close the window first so Calify.exe is gone before the installer removes the old files ("Failed to uninstall old application files: 2").
ipcMain.on('update-install', () => { if (!readyVersion) return; app.removeAllListeners('window-all-closed'); win?.destroy(); setImmediate(() => autoUpdater.quitAndInstall(true, true)) })   // silent install, then relaunch

app.on('second-instance', (_, argv) => { showWin(); sendJoin(joinCode(argv)) })
app.whenReady().then(() => { loadPrefs(); syncTray(); create() })
app.on('window-all-closed', () => app.quit())
