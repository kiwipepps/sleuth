# Sleuth

A real-world social deduction game. Each player gets secret missions to pull off in plain sight; other players can call them out. The player who completes the most missions before the deadline wins.

Built with Expo (SDK 58) + expo-router, backed by Supabase (auth, Postgres, realtime, storage).

## Run it

```bash
npm install
cp .env.example .env      # then paste your Supabase anon key
npx expo start
```

## Game modes

- **Online:** the host creates an Operation and invites friends, or has them scan the lobby QR code. Each player uses their own phone.
- **Local:** pass-and-play on one device. The host enters player names, and each player privately reveals their missions.

## Database

The schema lives in `supabase/migrations/`:

| File | What it is |
| --- | --- |
| `20260304000000_baseline.sql` | Snapshot of the schema as originally built in the dashboard |
| `20261218031441_harden_rls.sql` | Locks down row-level security and adds the game RPCs |
| `20261220004025_game_rules_v2.sql` | No duplicate missions, game results, pack ownership, live feed switch, account deletion |

Game actions go through Postgres functions, so the rules are enforced server-side:

| Function | Used by |
| --- | --- |
| `start_game(game_id)` | Lobby: host starts the game; deals missions to accepted players only |
| `create_local_game(...)` | Setup: creates a local game, its players and missions in one transaction |
| `join_game(game_id)` | Home: QR-code join |
| `file_callout(game, caller, target, text)` | Play: report an agent (checks the callout limit) |
| `get_game_stats(game_id)` | Play: Intel dashboard counts |
| `complete_game_if_expired(game_id)` | Ends a game past its deadline. A pg_cron job also runs this every minute |
| `username_available(name)` | Signup handle check |
| `delete_my_account()` | Profile: in-app account deletion |

When a game ends, a trigger writes `game_results` (place, missions completed, catches, failed): most missions wins, ties go to most catches, then fewest failed. Missions are dealt without duplicates while the pack lasts. Paid packs: `mission_packs.is_free` + `pack_purchases`; only the host needs to own a pack.

Privacy rules: during a game, players can see only their own missions (local-game hosts see all of them). Once a game is completed, everyone in it can see everything.

To work with the database from the CLI:

```bash
npx supabase login
npx supabase link --project-ref uyfgnfrnbcrabwdboqic
npx supabase migration new <name>   # write SQL, then:
npx supabase db push
```

## Builds (TestFlight)

App ID `nz.sleuth.app`. Builds use EAS (`eas.json`):

```bash
npm install -g eas-cli
eas login
eas build --platform ios --profile production
eas submit --platform ios
```

Supabase settings to keep in step with the app (Authentication > URL Configuration): Site URL `sleuth://`, Redirect URLs `sleuth://**` and `exp://**` (password reset links).

The `Supabase keep-alive` GitHub Action pings the database every 3 days so the Free plan doesn't pause it.
