# Regulars

A shared coffee map for friends. Log the coffees you drink, rank the cafés you drink them in, and see where your friends would go back to.

<p>
  <img src="docs/screenshots/v2/feed-390.png" width="24%" alt="The feed, with coffees from friends and their scores">
  <img src="docs/screenshots/v2/map-390.png" width="24%" alt="The map of Bristol, with a cup for each café and a list below">
  <img src="docs/screenshots/v2/rank-first-390.png" width="24%" alt="A comparison asking which of two cafés you would rather go back to">
  <img src="docs/screenshots/v2/cafe-390.png" width="24%" alt="A café page with your score, your friends' average and a predicted score">
</p>

## What it does

- **Log a coffee:** choose the café, drink and up to four flavours, and say whether you would go back. A photo and a note are optional.
- **Rank cafés:** pick between two cafés at a time. Your answers put them in order, and the order gives each one a score out of 10. Scores appear once you have ranked five.
- **Map:** see everyone's cafés, the ones you have been to, the ones you want to try, and suggestions based on people with similar taste.
- **People:** follow friends, see how closely your tastes match, and compare café counts on a leaderboard.
- **Privacy:** accounts start private. On a public account, people you have not approved see coffees a day or two late, without times or cafés added by hand.

## Status

The demo works in full, with sample data kept in your browser. Accounts and sharing are written and tested against a local database and a simulated Supabase, but have not been run on a real Supabase project yet.

## Run it

You need Node 24.

```sh
npm install
npm run dev
```

Open http://localhost:3000. With no settings it runs as the demo, signed in as a sample person called Jess.

## Connect Supabase

This is the part that has not been tried on a real project.

1. Create a Supabase project and run the SQL file in `supabase/migrations` on it.
2. Copy `.env.example` to `.env.local` and fill in the project URL and publishable key. No secret key is needed.
3. In the sign-in settings, allow redirects to every path on your site, such as `https://your-site.example/**`, so that invite links survive signing in.
4. Add `{{ .Token }}` to the sign-in email templates if you want them to include a 6-digit code as well as a link.
5. Set up your own email service (SMTP) before inviting people.

## Deploy

It runs on Vercel with the default settings. Leave the environment variables out to publish the demo, or add the two from `.env.example` to use Supabase. They are read at build time, so redeploy after changing them.

## Checks

| Command                | What it checks                                            |
| ---------------------- | --------------------------------------------------------- |
| `npm run format:check` | Formatting                                                |
| `npm run lint`         | Code rules                                                |
| `npm run typecheck`    | Types                                                     |
| `npm test`             | Ranking, scores, the demo and the database's access rules |
| `npm run test:e2e`     | The whole app in Chromium, on phone and desktop sizes     |

The browser tests need `npx playwright install chromium` once, and `npm run build` first.

## Built with

Next.js, React, TypeScript, Supabase and MapLibre. Map tiles come from [OpenFreeMap](https://openfreemap.org), café search from [Photon](https://photon.komoot.io), and the map data from [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.

More on the design is in [docs/DESIGN.md](docs/DESIGN.md), and on testing in [docs/QA.md](docs/QA.md).
