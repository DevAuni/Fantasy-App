# Skippr

Skippr is a Fantasy Premier League app for Android and iOS. You sign in with your FPL account and it shows your team, your mini-leagues and the upcoming fixtures in one place, so you don't have to jump between pages on the official site.

It's built with React Native and Expo, written in TypeScript.

## What it does

- Shows your squad on a pitch with captain, prices, form and injury news
- Live mini-league tables that update while matches are being played
- Transfer planning with each player's upcoming fixtures
- A gameweek helper with suggestions before the deadline
- Match details, player profiles and your past seasons
- Notifications about your team and gameweek deadlines
- Lets you share your squad as an image

## Running it locally

```bash
npm install
npx expo start
```

Then open it in a development build, an Android emulator or the iOS simulator.

## Code layout

- `src/app` has the screens (Expo Router)
- `src/fpl.ts` talks to the FPL API
- `src/live.ts` and `src/liveLeague.ts` work out live points and league positions
- `src/notifications.ts` and `src/backgroundTasks.ts` handle alerts
- `docs` has the privacy policy and terms

## Note

Skippr is not affiliated with the Premier League or Fantasy Premier League.

## License

MIT
