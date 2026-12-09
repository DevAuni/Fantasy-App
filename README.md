# Skippr

A Fantasy Premier League (FPL) companion app for iOS and Android, built with **React Native, Expo and TypeScript**.

Skippr connects to your FPL team and puts everything you need for a gameweek in one place: your squad on the pitch, live mini-league standings, transfer planning and fixture difficulty.

## Features
- **Squad view**: your team laid out on a pitch, with captain, vice-captain, prices, form and availability (injured, doubtful, suspended).
- **Live mini-leagues**: league tables that update with live points during a gameweek.
- **Transfers & planning**: plan transfers and see upcoming fixtures for every player.
- **Gameweek helper**: suggestions to help you prepare for the next deadline.
- **Match centre & player profiles**: match details, player stats and season history.
- **Season insights**: a look back at your season and your manager history.
- **Notifications**: background tasks that alert you about your team and gameweeks.
- **Share your squad**: export your team as an image.
- **Secure sign-in**: credentials are kept in the device's secure storage.

## Tech stack
- [Expo](https://expo.dev) and [Expo Router](https://docs.expo.dev/router/introduction/) for file-based navigation
- React Native with TypeScript
- React Native Reanimated and Gesture Handler for animations
- Expo Notifications and Background Task for alerts
- Expo Secure Store for storing sign-in details
- EAS Build for iOS and Android builds

## Project structure
```
src/
  app/          # Screens (Expo Router)
  *.tsx         # UI components: Pitch, LeagueHub, MatchCentre, PlayerProfile, ...
  fpl.ts        # FPL API client and data types
  live.ts       # Live points and league calculations
  notifications.ts, backgroundTasks.ts
scripts/        # Asset and legal-page build scripts
docs/           # Privacy policy and terms
```

## Getting started
```bash
npm install
npx expo start
```
Then open the app in a development build, an Android emulator or the iOS simulator.

## Disclaimer
Skippr is an independent app. It is not affiliated with or endorsed by the Premier League or Fantasy Premier League.

## License
[MIT](LICENSE) © Anik Ahmed
