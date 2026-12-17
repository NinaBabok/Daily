# Daily

Daily est une application de suivi d’habitudes construite avec Expo et React Native. Le projet de l’application est à la racine du dépôt.

## Prérequis

- Node.js 26 et npm.
- Pour Android : Android Studio, Android SDK et un émulateur configuré ou un appareil avec le débogage USB activé.
- Pour iOS : macOS et Xcode.

La version de Node.js est indiquée dans [`.nvmrc`](./.nvmrc).
Avec `nvm`, exécutez `nvm use` à la racine pour activer cette version.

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

L’icône du lanceur et l’écran de démarrage ont des arrière-plans distincts. Après une modification de l’icône, régénérez les ressources avec `npx expo prebuild --platform android --no-install`, puis reconstruisez l’application. Recharger Metro ne suffit pas pour l’icône du lanceur.

Pour le Web, utilisez `npm run web`. La compilation iOS nécessite macOS et Xcode. Après un problème de bundling, redémarrez Expo avec `npm run start -- --clear`.

Sous Linux, une erreur Metro `ENOSPC` qui mentionne `watch` indique que la limite de surveillance des fichiers est atteinte, et non que le disque est plein. Metro ignore les dossiers de compilation Android générés ; si l’erreur persiste, arrêtez les autres serveurs de développement inutilisés avant de relancer Expo.

## Données et fonctionnalités

- Les habitudes et leurs complétions sont stockées localement sur l’appareil avec SQLite.
- Saisissez un objectif quotidien de 1 à 50 ou ajustez-le avec les boutons − et +. Un objectif supérieur à 1 affiche un compteur sur l’écran du jour. Seuls les jours où l’objectif est atteint comptent dans les séries. Les jours précédents restent modifiables, et un changement d’objectif ne modifie pas l’historique des jours passés.
- Une habitude peut apparaître dans plusieurs filtres horaires (matin, après-midi, soir) tout en conservant une seule progression par jour. Sans sélection, elle apparaît dans tous les filtres.
- L’application fonctionne sans compte, service distant ni fichier `.env`.
- Les rappels sont des notifications locales. Un rappel par habitude affiche « C’est le moment de » suivi du nom de l’habitude et ouvre sa fiche ; le rappel général ouvre Aujourd’hui. La visibilité des noms sur l’écran verrouillé dépend des réglages Android.
- La liste Aujourd’hui affiche la dernière heure de rappel enregistrée pour chaque habitude au format 24 heures, comme la fiche, l’éditeur et les réglages.
- Le rappel général est enregistré automatiquement lorsque vous actionnez l’interrupteur ou confirmez une heure.
- Les statistiques affichent les records pour toutes les habitudes prévues et pour une seule habitude, ainsi que les séries en cours de chaque habitude dans une section séparée.
- Balayer le calendrier fait défiler les dates horizontalement, sans rebond ni changement de la journée ouverte. Touchez une date pour l’ouvrir.
- Les langues disponibles sont le croate, l’anglais, le français, l’espagnol et l’italien.
- Désinstaller ou réinitialiser l’application peut supprimer les données locales.
- Android peut sauvegarder ou transférer ces données selon les réglages système. La politique de confidentialité est consultable dans les réglages de Daily.
- Android renouvelle en arrière-plan les rappels par habitude. Le système peut différer ce travail si le réseau est indisponible ou si l’activité en arrière-plan est restreinte.

Pour préparer le bundle signé, la déclaration de sécurité des données et les essais sur appareil, consultez la [checklist de publication Android](./docs/android-release.md).

## Notes pour les prochaines versions

- À développer : permettre d’ajouter des notes personnelles à une habitude. Envisager de proposer cette fonctionnalité dans une offre payante ; décision à prendre.

## Vérifications

Depuis la racine :

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run check:expo
```

`npm run test:e2e` lance les parcours utilisateur Maestro sur une version Android de production. Utilisez un appareil de test dédié : ces parcours effacent les données de Daily. `npm run test:e2e:sqlite` valide séparément SQLite sur une version de développement. Le workflow GitHub Actions exécute les contrôles et construit un APK debug, pas le bundle de publication.

## Organisation

- `app/` : routes Expo Router.
- `src/features/` : fonctionnalités, règles métier et accès aux données.
- `src/shared/` : composants et services partagés.
- `assets/` : ressources visuelles.

Les routes restent légères; les règles métier et l’accès aux données résident dans `src/`.
