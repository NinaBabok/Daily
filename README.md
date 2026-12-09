# Daily

Daily est une application de suivi d’habitudes. Le dépôt contient actuellement deux implémentations Android distinctes :

- **Expo / React Native**, dans `mobile/`. C’est le parcours principal documenté ici, avec les commandes de développement, tests et contrôles du projet.
- **Android natif Kotlin / Jetpack Compose**, à la racine (`app/`). C’est un projet séparé, avec son propre identifiant d’application et ses propres dépendances. Ne pas mélanger ses commandes ni ses fichiers de configuration avec ceux de `mobile/`.

## Démarrer l’application Expo en local

### Prérequis

- Node.js LTS et npm.
- Pour exécuter l’application Android : Android Studio, Android SDK et un émulateur configuré ou un appareil Android avec le débogage USB activé. Un JDK compatible avec le wrapper Gradle du projet est nécessaire pour les compilations natives; JDK 17 ou plus récent est recommandé.
- Pour le Web : un navigateur récent.
- Pour iOS : macOS et Xcode. La compilation iOS n’est pas disponible depuis Linux ou Windows.

### Installation et lancement

Depuis la racine du dépôt :

```sh
cd mobile
npm ci
npm run start
```

Le serveur Expo affiche les options disponibles. Pour Android, démarrez d’abord un émulateur dans Android Studio, puis appuyez sur `a` dans le terminal Expo. Vous pouvez aussi lancer directement la compilation et l’installation Android avec :

```sh
npm run android
```

Cette commande utilise le projet natif généré et suivi dans `mobile/android/`; le premier lancement peut être long, le temps que Gradle télécharge les dépendances. Pour démarrer la version Web :

```sh
npm run web
```

Pour arrêter le serveur Expo, utilisez `Ctrl+C` dans son terminal. Pour relancer Metro en vidant son cache après un problème de bundling :

```sh
npm run start -- --clear
```

Pour cette application, l’émulateur Android avec `npm run android` est la méthode recommandée pour vérifier les comportements natifs, notamment les rappels et les permissions. Le rendu ou les fonctions disponibles dans Expo Go peuvent différer de l’application native locale.

### Appareil Android physique

Activez les options développeur et le débogage USB, connectez et autorisez l’appareil, puis vérifiez qu’il est détecté :

```sh
adb devices
```

Avec le serveur Expo en cours, utilisez `npm run android` pour construire et installer l’application. Si plusieurs appareils ou émulateurs sont connectés, sélectionnez la cible voulue dans Android Studio ou déconnectez les autres avant l’installation.

## Configuration et données locales

- L’application Expo n’a pas besoin de fichier `.env`, de clé API ni de service distant pour démarrer.
- Les habitudes et leurs complétions sont stockées localement dans SQLite sur l’appareil. Il n’y a pas de synchronisation de compte ou entre appareils.
- Les rappels demandent les autorisations Android requises. Leur livraison dépend aussi des réglages de notifications et de batterie de l’appareil.
- Les langues disponibles sont le croate, l’anglais, le français, l’espagnol et l’italien. La langue du système peut être utilisée par défaut.
- Les données de l’émulateur restent locales à celui-ci. Désinstaller ou réinitialiser l’application peut les supprimer.

## Vérifications et commandes utiles

Exécuter ces commandes depuis `mobile/` :

- `npm test` : exécuter les tests Jest.
- `npm run test:watch` : exécuter les tests en mode surveillance.
- `npm run lint` : vérifier les règles ESLint.
- `npm run typecheck` : vérifier les types TypeScript.
- `npm run check:expo` : vérifier l’alignement des dépendances avec Expo.
- `npm run format:check` : vérifier le formatage Prettier.
- `npm run test:e2e` : lancer Maestro; nécessite Maestro et un environnement Android adapté.

Avant d’envoyer des changements, lancer au minimum `npm run lint`, `npm test`, `npm run typecheck` et `npm run check:expo`.

## Structure de `mobile/`

- `app/` : routes Expo Router et onglets.
- `src/features/habits/` : parcours, domaine et stockage SQLite des habitudes.
- `src/features/reminders/` : réglages et intégration des rappels.
- `src/features/settings/` : réglages de l’application.
- `src/shared/` : internationalisation, navigation, temps et composants partagés.
- `assets/` : ressources visuelles et polices.
- `android/` : projet natif Android utilisé par Expo.

Les routes doivent rester légères; les règles métier et l’accès aux données résident dans `src/features/`.

## Projet Android natif séparé à la racine

Le dossier racine contient aussi une application Kotlin / Compose indépendante (`app/`). Elle utilise le Gradle configuré par `gradle/libs.versions.toml` et son propre fichier de configuration Android. Son identifiant Android est différent de celui de l’application Expo.

Pour l’ouvrir, importez le dossier racine du dépôt dans Android Studio. Le dépôt contient les propriétés du wrapper Gradle, mais pas de script `gradlew` à la racine; utilisez Android Studio ou une installation locale compatible de Gradle pour ce projet. Le fichier `.env.example` à la racine est prévu pour les secrets Gradle de cette implémentation; il n’est pas requis pour lancer l’application Expo. Ne mettez jamais de clé, mot de passe ou fichier de signature personnel dans Git.

## Dépannage

- **`npm ci` échoue ou les dépendances semblent incohérentes :** vérifiez que la commande est exécutée dans `mobile/`, puis relancez `npm ci` avec une version récente de Node.js LTS.
- **Expo ne trouve pas l’émulateur :** démarrez l’AVD depuis Android Studio et contrôlez `adb devices`.
- **Erreur Android/Gradle :** vérifiez la configuration Android SDK dans Android Studio, le JDK utilisé par Gradle et la connexion réseau nécessaire au téléchargement des dépendances.
- **Écran ou bundle obsolète :** arrêtez Expo, puis relancez `npm run start -- --clear` depuis `mobile/`.
- **Rappels absents :** vérifiez la permission de notifications, l’heure configurée, le mode Ne pas déranger et les restrictions de batterie du système.

Pour les constats et limites de validation UX/UI, voir [UX_UI_AUDIT.md](UX_UI_AUDIT.md).
