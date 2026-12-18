// Game QR codes. GameQR encodes JSON like {"type":"sleuth-join","id":"<uuid>"}.
// Older codes may be a bare UUID, so accept both.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeGameCode(gameId) {
    return JSON.stringify({ type: 'sleuth-join', id: gameId });
}

export function parseGameCode(raw) {
    if (typeof raw !== 'string') return null;
    const text = raw.trim();
    if (UUID_RE.test(text)) return text;
    try {
        const parsed = JSON.parse(text);
        if (parsed?.type === 'sleuth-join' && UUID_RE.test(parsed.id)) return parsed.id;
    } catch {
        // not JSON, so not one of ours
    }
    return null;
}
