// Game QR codes.
//
// New codes are app links (e.g. exp://192.168.1.7:8081/--/join?id=<uuid> in Expo Go,
// sleuth://join?id=<uuid> in a built app), so the phone's own Camera app can open
// them straight into the join screen. The in-app scanner also accepts the older
// JSON payload {"type":"sleuth-join","id":"<uuid>"} and bare UUIDs.
import * as Linking from 'expo-linking';

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const UUID_ONLY_RE = new RegExp(`^${UUID_RE.source}$`, 'i');

export function encodeGameCode(gameId) {
    return Linking.createURL('join', { queryParams: { id: gameId } });
}

export function parseGameCode(raw) {
    if (typeof raw !== 'string') return null;
    const text = raw.trim();
    if (UUID_ONLY_RE.test(text)) return text;

    // App link: .../join?id=<uuid>
    if (/join/i.test(text) && /[?&]id=/.test(text)) {
        const match = text.match(new RegExp(`[?&]id=(${UUID_RE.source})`, 'i'));
        if (match) return match[1];
    }

    // Older JSON payload
    try {
        const parsed = JSON.parse(text);
        if (parsed?.type === 'sleuth-join' && UUID_ONLY_RE.test(parsed.id)) return parsed.id;
    } catch {
        // not JSON, so not one of ours
    }
    return null;
}
