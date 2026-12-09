# Daily workspace instructions

These instructions apply automatically to every Copilot request in this workspace. Follow them whenever writing, editing, reviewing, or testing code. For requests unrelated to code, answer the request without forcing these coding rules onto it.

## General engineering quality

- Inspect the relevant project files, tests, package scripts, and conventions before changing code. Keep changes focused, idiomatic, and semantically correct.
- Prefer clean architecture, clear boundaries, small cohesive modules, and minimal duplication. Factor shared behavior when it removes real duplication; avoid unnecessary abstractions and forwarding layers.
- Preserve existing behavior unless a change is required or explicitly requested. Do not silently remove, migrate, or destructively alter user data.
- Never introduce deprecated APIs, components, types, configuration, or dependencies. Before using an API, verify it is current in the installed package's declarations or official documentation; do not copy an outdated usage merely because it exists nearby. Replace deprecated usages when discovered, and document a narrowly scoped exception only when compatibility makes replacement impossible.
- Add or update tests for behavior changes. Use deterministic inputs and clocks. Never weaken or skip relevant tests merely to make checks pass.
- Run the applicable project tests, type checks, lint, dependency checks, and builds. Report exactly what ran and what could not be verified.

## React Native and Expo (`mobile/`)

- Treat `mobile/eslint.config.mjs` as the source of truth for lint rules throughout every coding task. Keep changes compliant with those rules, including the type-aware `@typescript-eslint/no-deprecated` error rule, and run `npm run lint` after changes in `mobile/`; fix violations rather than disabling or weakening applicable rules.
- Check existing code touched by a change for deprecated framework/library APIs and replace them with the current supported alternative. Treat editor deprecation diagnostics and lint findings as errors, not suggestions to ignore.
- Write idiomatic TypeScript and modern function-component React for the Expo SDK and React Native versions installed in this project. Keep React and native dependency versions within Expo's supported compatibility matrix.
- Keep Expo Router routes thin. Separate framework-independent domain rules, application use cases/contracts, data/platform adapters, and feature UI. Domain code must not import React, Expo, SQLite, or UI modules.
- Use hooks and state only when needed. Derive values during render, reserve effects for external synchronization, clean up subscriptions/timers, and avoid unnecessary memoization or global state.
- Enforce business invariants outside the UI. Preserve date-only values as local calendar dates, avoid implicit timezone conversions, and test relevant boundaries such as invalid/future dates, duplicate actions, schedules, and today/yesterday behavior.
- Provide accessible roles, labels, and states, plus loading, empty, validation, keyboard, and recoverable error behavior where relevant.
- Add unit tests for domain rules and use cases, functional/component tests with React Native Testing Library for user-visible interactions, and real SQLite integration tests before claiming persistence integration coverage. Mocks alone verify adapter interactions, not actual database behavior.
- For changes in `mobile/`, inspect and use the scripts in `mobile/package.json`. Run at least `npm run lint`, `npm test`, `npm run typecheck`, and `npm run check:expo` when available. Run platform builds or device tests when the change affects native behavior, and state clearly when they were not run.

## Dependency freshness

- Do not introduce deprecated, obsolete, or unmaintained dependencies. Before adding or changing a dependency, verify the latest stable release, deprecation/maintenance status, engine requirements, peer dependencies, and compatibility with the actual project toolchain.
- Use the latest maintained version that is compatible with the project's framework and platform matrix. Do not force an incompatible version merely because its version number is newer.
- When dependencies change, update the manifest and lockfile together, inspect transitive deprecations and security advisories, and run the applicable compatibility checks and tests. Never use a forced major upgrade or override without verifying compatibility.
- If a dependency has no current compatible replacement, explain and document the exception instead of silently retaining or introducing an obsolete package.
