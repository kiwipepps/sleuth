// The "Case closed" rule: finished games stay on Home for 7 days, 3 at most
// (newest first). Everything else is in Profile > Case files.
export const CASE_CLOSED_DAYS = 7;
export const CASE_CLOSED_MAX = 3;

// When a game finished: the time its results were recorded, or its deadline.
export function closedAt(game, result) {
    const t = result?.recordedAt || game.end_time;
    return t ? new Date(t).getTime() : 0;
}

export function splitCases(completedGames, resultsByGame, now = Date.now()) {
    const sorted = [...completedGames].sort(
        (a, b) => closedAt(b, resultsByGame[b.id]) - closedAt(a, resultsByGame[a.id]));
    const cutoff = now - CASE_CLOSED_DAYS * 24 * 60 * 60 * 1000;
    const recent = sorted.filter(g => closedAt(g, resultsByGame[g.id]) >= cutoff).slice(0, CASE_CLOSED_MAX);
    const ids = new Set(recent.map(g => g.id));
    return { recent, archive: sorted.filter(g => !ids.has(g.id)), all: sorted };
}

export function ordinal(n) {
    const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function closedLine(r) {
    if (r?.mine) {
        const c = r.mine.catches || 0;
        return `You placed ${ordinal(r.mine.place)} · ${c} ${c === 1 ? 'catch' : 'catches'}`;
    }
    if (r?.winner) return `Won by ${r.winner.display_name}`;
    return 'Case closed';
}
