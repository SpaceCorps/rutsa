import { defineConfig } from "vite-plus";

// The Expo CLI, Metro and Gradle build the app (the mobile-toolchain exception, OR-34 b of obop).
// Vite+ only checks the TypeScript here and runs the tests: `vp check` reports type errors because
// lint.options.typeCheck is on.
export default defineConfig({
  // The spec keeps its tables unpadded, as in obop, where the formatter never reached docs/.
  fmt: { ignorePatterns: ["docs/**"] },
  lint: { options: { typeAware: true, typeCheck: true } },
  test: {
    // Vitest's default of 5 s is too short on a loaded Windows machine for the tests that spawn a
    // shell (the iOS and emulator scripts) or open the native stores; a test that hangs still
    // fails, after 20 s.
    testTimeout: 20_000,
    // `@obop/trip-core` and `@obop/ui-native` ship TypeScript sources (from obop's GitHub
    // Releases), which Node does not load from node_modules: Vite transforms them like the app's.
    server: { deps: { inline: [/@obop\//] } },
  },
});
