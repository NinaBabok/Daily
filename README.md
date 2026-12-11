# Daily

Daily est une application de suivi d’habitudes construite avec Expo et React Native. Le projet de l’application est à la racine du dépôt.

## Prérequis

- Node.js 26 et npm.
- Pour Android : Android Studio, Android SDK et un émulateur configuré ou un appareil avec le débogage USB activé.
- Pour iOS : macOS et Xcode.

La version de Node.js est indiquée dans [`.nvmrc`](./.nvmrc).

## Installer et lancer

Depuis la racine du dépôt :

```sh
npm ci
npm run start
```

Démarrez un émulateur dans Android Studio, puis appuyez sur `a` dans le terminal Expo. Pour construire et installer directement l’application Android :

```sh
npm run android
```

Cette commande génère le projet Android local si nécessaire. Pour l’ouvrir dans Android Studio, générez-le avec `npx expo prebuild --platform android`, puis ouvrez `android/`. Les fichiers natifs générés ne sont pas suivis dans Git : les modifications de l’application doivent être faites dans le projet Expo.

Pour le Web, utilisez `npm run web`. La compilation iOS nécessite macOS et Xcode. Après un problème de bundling, redémarrez Expo avec `npm run start -- --clear`.

## Données et fonctionnalités

- Les habitudes et leurs complétions sont stockées localement sur l’appareil avec SQLite.
- L’application fonctionne sans compte, service distant ni fichier `.env`.
- Les rappels utilisent les permissions et notifications locales de la plateforme.
- Les langues disponibles sont le croate, l’anglais, le français, l’espagnol et l’italien.
- Désinstaller ou réinitialiser l’application peut supprimer les données locales.

## Vérifications

Depuis la racine :

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run check:expo
```

`npm run test:e2e` lance les parcours Maestro et nécessite Maestro ainsi qu’un environnement Android configuré. Le workflow GitHub Actions exécute les contrôles et construit l’application Android.

## Organisation

- `app/` : routes Expo Router.
- `src/features/` : fonctionnalités, règles métier et accès aux données.
- `src/shared/` : composants et services partagés.
- `assets/` : ressources visuelles.

Les routes restent légères; les règles métier et l’accès aux données résident dans `src/`.
