# Rutsa: private mileage log app for Android and iOS

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
![Status: prototype](https://img.shields.io/badge/status-prototype-orange)

**Rutsa is a mileage tracker that runs on the phone alone:** start, pause and stop a trip by hand, add one afterwards, and keep every trip encrypted on the phone, never sent. The map's tiles come from OpenFreeMap (OpenStreetMap data), whose server sees the areas shown, along a trip while the map follows or shows it; the search on the map goes to Photon of komoot. The app says so on its first start, before the map loads anything. React Native on Expo SDK 58, for Android and iOS. A prototype (phase 1); the product, its phases and what is built are in [docs/spec.md](docs/spec.md).

Rutsa began as an app of [obop](https://github.com/SpaceCorps/obop) (pull request 142 there) and uses two of its packages, `@obop/trip-core` (the distance rules) and `@obop/ui-native` (the theme and the components), unchanged.

[Start](#start) · [Status](#status) · [Specification](docs/spec.md)

## Start

You need Node, [Vite+](https://viteplus.dev) (`vp`) and pnpm 12.6.0; for a build, the Android SDK (and an emulator) or Xcode on a Mac. JavaScript tooling goes through `vp`, and pnpm is the only package manager.

```sh
vp install            # the dependencies (pnpm)
vp check              # format, lint and type-check
vp test               # the unit tests
```

On the Android emulator (an AVD named `rutsa`):

```sh
vp run android:prebuild     # generates android/ (never checked in)
vp run emulator:ship        # check, test, build the release APK, install and open it
```

On a Mac with Xcode:

```sh
vp run ios:prebuild && vp run ios:pods && vp run ios:build:simulator
```

The other scripts and the commands for trying the app on the emulator are in [docs/spec.md](docs/spec.md) 15.2.

## Status

Built and run on the Android emulator. Not yet run in the iOS Simulator or on a real phone. Not signed for a store: the release build is signed with the debug key. English only.

## Related projects

- [obop](https://github.com/SpaceCorps/obop): open-source business platform: accounting, CRM, sales and more
- [open-accounting-sweden](https://github.com/SpaceCorps/open-accounting-sweden): self-hosted bookkeeping for Swedish companies

Built by [SpaceCorps](https://spacecorps.tech). More projects: [github.com/SpaceCorps](https://github.com/SpaceCorps).

## Licence

Apache-2.0 ([LICENSE](LICENSE), [NOTICE](NOTICE)). Copyright 2026 SpaceCorps contributors.
