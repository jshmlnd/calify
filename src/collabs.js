// Collaborative playlists: thin Supabase calls. The rules (and error text) live in collab.js; the database re-checks Pro on every write.
import { supabase } from './supabase'
import { useStore } from './store'
import { isPro } from './plan'
import { collabRow, collabError, normalizeCode, cleanName } from './collab'

const fail = err => { throw new Error(collabError(err)) }
const need = () => { if (!supabase || !useStore.getState().user) fail({}) }

let seq = 0
export async function refreshCollabs() {
  const { user } = useStore.getState()
  const mine = ++seq
  if (!supabase || !user) return useStore.setState({ collabs: [] })
  const { data, error } = await supabase.from('collab_members').select('playlist_id, collab_playlists(id, name, owner)').eq('user_id', user.id)
  // Offline keeps what we have; a newer refresh or a different user means this answer is stale.
  if (error || mine !== seq || useStore.getState().user?.id !== user.id) return
  const collabs = data.filter(r => r.collab_playlists).map(({ collab_playlists: p }) => ({ id: p.id, name: p.name, role: p.owner === user.id ? 'owner' : 'member' }))
  if (JSON.stringify(collabs) !== JSON.stringify(useStore.getState().collabs)) useStore.setState({ collabs })
}

export async function loadCollab(id) {
  need()
  const [p, m, t] = await Promise.all([
    supabase.from('collab_playlists').select('id,owner,name').eq('id', id).maybeSingle(),
    supabase.from('collab_members').select('user_id, profiles(name)').eq('playlist_id', id),
    supabase.from('collab_tracks').select('id,track_key,title,artist,album,duration,added_by,added_at').eq('playlist_id', id).order('added_at').order('id'),
  ])
  const err = p.error || m.error || t.error
  if (err) fail(err)
  if (!p.data) fail({ hint: 'gone' })   // removed, or deleted
  return { playlist: p.data, tracks: t.data, members: m.data.map(r => ({ user_id: r.user_id, name: r.profiles?.name ?? '' })) }
}

// Runs a mutation, then refreshes the list. Refresh failures never fail the mutation.
async function mutate(run) {
  need()
  const { data, error } = await run()
  if (error) fail(error)
  refreshCollabs().catch(() => {})
  return data
}
const rpc = (fn, args) => mutate(() => supabase.rpc(fn, args))

const nameOf = n => { const c = cleanName(n); if (!c) fail({ hint: 'name' }); return c }
export const createCollab = async name => rpc('create_collab', { p_name: nameOf(name) })
export function joinCollab(codeText) {
  const code = normalizeCode(codeText)
  if (!code) fail({ hint: 'code' })
  return rpc('join_collab', { p_code: code })
}
export const renameCollab = async (id, name) => rpc('rename_collab', { p_id: id, p_name: nameOf(name) })
export const deleteCollab = id => rpc('delete_collab', { p_id: id })
export const leaveCollab = id => rpc('leave_collab', { p_id: id })
export const removeMember = (id, userId) => rpc('remove_collab_member', { p_id: id, p_uid: userId })
export const inviteCode = id => rpc('collab_invite_code', { p_id: id })
export const resetInviteCode = id => rpc('reset_collab_code', { p_id: id })

export async function addToCollab(id, tracks) {
  need()
  const rows = tracks.filter(t => !t.fromHost).map(t => ({ ...collabRow(t), playlist_id: id }))
  if (!rows.length) return { added: 0 }
  let added = rows.length
  const { error } = await supabase.from('collab_tracks').insert(rows)
  if (error) {
    if (error.code !== '23505') fail(error)
    added = 0   // a duplicate somewhere: go one by one, as flushPlays does
    for (const r of rows) {
      const { error: e } = await supabase.from('collab_tracks').insert(r)
      if (!e) added++
      else if (e.code !== '23505') fail(e)
    }
  }
  refreshCollabs().catch(() => {})
  return { added }
}

export async function removeFromCollab(id, trackKey) {
  // The delete policy silently deletes nothing when the caller isn't allowed, so an empty result means refused.
  const data = await mutate(() => supabase.from('collab_tracks').delete().eq('playlist_id', id).eq('track_key', trackKey).select('id'))
  if (!data.length) {
    // Refused for a lapsed plan, or the song is simply gone already (someone else removed it).
    const { planSub } = useStore.getState()
    if (planSub !== undefined && !isPro(planSub)) fail({ code: '42501' })
    throw new Error('That song is already gone.')
  }
}
