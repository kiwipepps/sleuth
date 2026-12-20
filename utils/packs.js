import { supabase } from '../supabase';

// games.pack_id has no foreign key to mission_packs, so the pack can't be embedded
// in a games query. This looks the names up separately and adds
// game.mission_packs = { name } to each game.
export async function attachPackNames(games) {
    const list = (Array.isArray(games) ? games : [games]).filter(Boolean);
    const ids = [...new Set(list.map(g => g.pack_id).filter(Boolean))];
    if (!ids.length) return games;
    const { data } = await supabase.from('mission_packs').select('id, name').in('id', ids);
    const names = Object.fromEntries((data || []).map(p => [p.id, p.name]));
    list.forEach(g => { g.mission_packs = g.pack_id && names[g.pack_id] ? { name: names[g.pack_id] } : null; });
    return games;
}
