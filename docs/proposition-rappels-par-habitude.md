# Proposition : rappels par habitude

## Synthèse

Ajouter, dans la création et la modification d’une habitude, un rappel **facultatif et désactivé par défaut** : une heure locale, envoyée uniquement les jours où l’habitude est prévue. Conserver un réglage simple — pas de récurrences complexes, de répétition automatique ni de mécanisme de culpabilisation — et laisser le rappel quotidien général comme une option distincte.

La décision retenue est l’option B : planifier des occurrences ponctuelles sur sept jours, puis réconcilier au démarrage, au retour au premier plan et après les changements d’habitude ou de complétion. Le comportement est implémenté dans l’application; la validation sur appareil Android reste à faire, notamment après un redémarrage, une révocation d’autorisation et un changement d’heure.

## État actuel du projet

- [Les rappels globaux](../src/features/reminders/domain/reminderPreferences.ts) sont un seul rappel quotidien, activable, à une heure choisie. La configuration et son identifiant de notification sont conservés dans `reminder_preferences`.
- [Le planificateur](../src/features/reminders/data/AndroidReminderScheduler.ts) conserve le rappel quotidien général et réconcilie séparément les rappels d’habitude, avec des notifications ponctuelles `bestEffort`. Les rappels par habitude sont actuellement limités à Android.
- [Une habitude](../src/features/habits/domain/types.ts) a des jours programmés, un moment de journée, une date de début, une date d’inactivité et un historique de fréquences datées. [Les règles métier](../src/features/habits/domain/rules.ts) savent déterminer si elle est prévue et active à une date donnée, et si elle est terminée.
- [L’éditeur d’habitude](../src/features/habits/ui/HabitEditorDialog.tsx) est déjà le point de configuration des jours et du moment de la journée. [La page Réglages](../src/features/reminders/ui/ReminderSettingsScreen.tsx) héberge le rappel général et le choix de langue.
- [Le schéma SQLite](../src/features/habits/data/migrations.ts) est en version 8. L’heure de rappel facultative est enregistrée dans `habits`; le rappel général reste distinct.

L’application exprime déjà une intention de sobriété : le rappel actuel est décrit comme « un rappel discret par jour » dans les traductions, les habitudes sont locales à l’appareil, et leur planning peut changer dans le temps. Les rappels par habitude doivent prolonger ces choix, pas devenir un système de notifications omniprésent.

## Principes UX proposés

1. **L’utilisateur choisit chaque rappel.** Aucun rappel n’est activé automatiquement lors de la création d’une habitude. L’autorisation système n’est demandée qu’au moment où la personne active un rappel, avec une explication juste avant.
2. **Une configuration par habitude.** Pour la première version : un interrupteur et une heure, pas plusieurs heures ou règles avancées. Les jours du rappel suivent les jours déjà choisis pour l’habitude.
3. **Pas de pression.** Le texte ne parle ni de série perdue, ni de retard, ni d’échec. Pas de relance répétée ni de badge de culpabilisation.
4. **Une notification utile, pas une surprise.** L’heure est en heure locale; l’interface prévient que la livraison Android peut varier légèrement. La configuration peut être modifiée ou désactivée sans toucher à l’habitude ni à son historique.
5. **Ne pas rappeler une action déjà faite.** Si l’utilisateur termine l’habitude avant l’heure prévue, l’occurrence du jour est annulée lors de la réconciliation.
6. **Respecter le cycle de vie de l’habitude.** Aucun rappel avant `startsOn`, après `inactiveFrom`, ou un jour non prévu selon la fréquence effective à cette date.
7. **Rester prévisible et privé.** Le contenu doit être localisé dans les cinq langues disponibles. Le nom de l’habitude sur l’écran verrouillé peut révéler une information personnelle : ce choix mérite une décision produit explicite.

## Parcours et emplacement

### 1. Éditeur d’habitude — point d’entrée principal

Ajouter, sous les jours et le moment de la journée, une petite section facultative « Rappel » :

- état initial : « Aucun rappel »;
- interrupteur accessible « Activer un rappel »;
- quand il est activé, afficher une heure modifiable avec un sélecteur d’heure adapté à la plateforme, plutôt qu’un champ texte libre;
- aide courte : « Les jours du rappel suivent le planning de cette habitude. »
- sauvegarder le rappel avec l’habitude; ne pas augmenter la longueur du formulaire quand le rappel est désactivé.

L’heure est proposée à 09:00, sans activer le rappel. Elle ne reste pas liée au rappel quotidien général et ne change pas si celui-ci est modifié.

Si l’autorisation est refusée, l’habitude et ses autres modifications sont enregistrées, mais sans son rappel. Un message explique comment autoriser les notifications dans Android; l’application ne présente pas le rappel comme actif.

### 2. Liste principale — indicateur discret uniquement

Ne pas ajouter une commande ou une cloche à chaque carte. Pour les habitudes qui ont un rappel, l’heure apparaît à la suite des métadonnées existantes. Rien n’est ajouté aux habitudes sans rappel. La modification continue de passer par le parcours d’édition déjà existant.

### 3. Détails et Réglages — consultation et gestion

- Dans les détails de l’habitude, afficher l’heure du rappel si celui-ci est actif; garder la section absente sinon.
- Dans Réglages, séparer visuellement « Rappel quotidien » et « Rappels par habitude ». Une synthèse du nombre d’habitudes configurées et des occurrences prévues sur les sept prochains jours aide à comprendre le volume sans créer un centre de notification complexe.
- Garder le rappel quotidien général indépendant dans la première version. Ne pas le désactiver automatiquement à l’activation d’un rappel par habitude. En revanche, montrer clairement que les deux peuvent coexister et permettre de désactiver facilement le rappel général.

## Sémantique recommandée

Pour chaque date à venir, le rappel est admissible si :

```text
date >= startsOn
date < inactiveFrom (s’il y en a une)
la fréquence effective ce jour-là inclut son jour de semaine
l’habitude n’est pas déjà terminée ce jour-là
le rappel est activé et autorisé
```

Modifier la fréquence depuis une date sélectionnée conserve la logique métier actuelle : le nouveau planning s’applique à partir de cette date, et les rappels futurs sont recalculés en conséquence. La modification de l’heure de rappel, elle, est une préférence prospective : elle ne crée jamais de notifications pour le passé. Supprimer une habitude désactive immédiatement ses rappels futurs, sans modifier son historique.

Un appui sur la notification ouvre « Aujourd’hui », sélectionne sa date et fait défiler la liste jusqu’à l’habitude concernée.

## Options de planification

### Option A — notification hebdomadaire répétée

Planifier une notification répétée par jour de semaine choisi, à l’heure de l’habitude. Expo expose un déclencheur `WEEKLY`; il attend un jour numéroté de 1 à 7 où 1 signifie dimanche, tandis que Daily représente dimanche par 0. Il faudra convertir explicitement ces valeurs.

**Avantages :** peu de notifications en attente; le rappel continue même si l’application n’est pas ouverte pendant plusieurs semaines.

**Limites :** la répétition ne représente pas directement les bornes `startsOn`/`inactiveFrom` ni les périodes de fréquence futures. Elle ne permet pas simplement de supprimer l’occurrence du jour après une complétion tout en conservant les répétitions suivantes. La réconciliation après modification ou suppression doit également être fiable.

### Option B — occurrences ponctuelles sur un horizon glissant — retenue

Calculer les occurrences admissibles à venir avec les règles métier, programmer des notifications ponctuelles pour un horizon limité, puis reconstruire ce planning au démarrage, au retour au premier plan et après toute modification pertinente (habitude, fréquence, rappel ou complétion). Lorsqu’une habitude est terminée avant l’heure prévue, son occurrence est exclue du nouveau planning.

**Avantages :** suit précisément le calendrier daté et permet d’éviter les rappels déjà accomplis; facilite l’annulation après suppression ou changement de fréquence.

**Limites :** nécessite une réconciliation robuste et un nombre de notifications en attente proportionnel aux habitudes. Si l’application reste inactive au-delà de l’horizon, les rappels peuvent s’interrompre jusqu’à sa réouverture. La taille de l’horizon et les limites Android/Expo doivent être vérifiées sur appareil avant décision.

**État :** l’application planifie aujourd’hui sept jours d’occurrences, supprime celles devenues invalides ou déjà terminées et évite les doublons en réconciliant les métadonnées stables. Si l’application reste inactive au-delà de cet horizon, les rappels peuvent s’interrompre jusqu’à sa réouverture. Ce comportement doit être validé sur appareil avant de promettre une continuité illimitée.

### Option C — rappel quotidien général seulement

Le rappel général reste une seule notification quotidienne, sans horaire individuel. Cette option est la plus simple et la moins bruyante, mais ne répond pas au besoin de contexte par habitude; elle ne devrait pas remplacer les options A ou B si les rappels individualisés sont l’objectif.

## Proposition d’architecture et de données

### Domaine et persistance

- Ajouter à `Habit` et `HabitDraft` une configuration facultative, par exemple `reminderTime: { hour, minute } | null`. `null` signifie clairement « aucun rappel »; éviter deux états redondants `enabled` et `time`.
- Pour une seule heure par habitude, stocker `reminder_hour` et `reminder_minute` nullable dans `habits`, avec une contrainte garantissant qu’ils sont tous deux nuls ou tous deux valides. Une table distincte serait justifiée si le produit évoluait vers plusieurs règles par habitude.
- Le schéma SQLite v8 ajoute les colonnes aux bases neuves et migre les bases v7; les historiques de fréquence et les complétions restent inchangés.
- Valider l’heure dans le domaine, avec les mêmes bornes que le rappel général (0–23 heures, 0–59 minutes). Garder les rappels et leur logique hors des routes Expo.

### Planificateur

- Ajouter un contrat applicatif dédié à la réconciliation des rappels d’habitude; l’interface ne devrait pas manipuler Expo Notifications directement.
- Étendre l’adaptateur Android local existant, mais séparer clairement le rappel général des rappels individualisés, leurs identifiants et leurs contenus.
- Avec l’option B, identifier une notification par des données stables (`type`, `habitId`, date locale) et réconcilier les notifications en attente avec l’état SQLite. Ne pas supposer qu’un seul identifiant de notification suffit à représenter les rappels d’une habitude.
- La sauvegarde en base reste la source de vérité. Si la planification système échoue, afficher une erreur récupérable et proposer une nouvelle tentative; ne pas prétendre qu’un rappel est actif alors qu’il n’est pas planifié. Réconcilier à l’ouverture et au retour au premier plan pour récupérer les interruptions.
- Le rappel quotidien existant conserve son `notificationId` et son parcours tant qu’il reste distinct des rappels par habitude.

## Risques à traiter avant livraison

| Risque                                | Décision ou vérification proposée                                                                                                             |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Trop de notifications sur une journée | L’horizon limite le volume, mais le nombre d’occurrences reste proportionnel aux habitudes. Tester plusieurs habitudes sur appareil Android.  |
| Notification après complétion         | Exiger la suppression de l’occurrence du jour dans le prototype; comparer les options A et B sur ce critère.                                  |
| Fréquence modifiée avec date d’effet  | Reconstruire uniquement les dates futures à partir du planning effectif; conserver intact l’historique.                                       |
| Permission refusée ou révoquée        | Ne pas bloquer l’habitude; afficher l’état, proposer les réglages système et réessayer au retour dans l’application.                          |
| Changement de fuseau ou heure d’été   | Stocker une heure locale, pas un timestamp UTC; recalculer les occurrences et tester les transitions d’heure.                                 |
| Vie privée sur l’écran verrouillé     | Le contenu des notifications reste générique et ne révèle pas le nom ou l’emoji de l’habitude.                                                |
| Plateformes différentes               | La capacité actuelle est Android seulement. Ne pas afficher un contrôle actif sur une plateforme sans adaptateur et tests correspondants.     |
| Langues                               | Ajouter et vérifier toutes les chaînes de l’éditeur, des permissions, de la synthèse, des notifications et des erreurs dans les cinq locales. |

## État de réalisation et validations restantes

- **Implémenté :** modèle optionnel et validation de l’heure, migration SQLite v8 depuis v7 (et chemin v6 pré-release), occurrences locales sur sept jours, réconciliation idempotente Android, permissions non bloquantes, synchronisation au démarrage/reprise et après les changements de données.
- **Implémenté :** réglage facultatif dans l’éditeur, heure visible dans la liste et les détails uniquement si elle est configurée, contenu de notification générique pour protéger la vie privée, et ouverture de « Aujourd’hui » sur la date et l’habitude concernées.
- **Implémenté :** résumé dans Réglages du nombre d’habitudes actives avec un rappel et du nombre d’occurrences prévues sur les sept prochains jours; les occurrences tiennent compte du planning daté et des complétions.
- **Vérifié automatiquement :** tests unitaires du domaine et du planificateur, intégration avec SQLite réel, lint, typecheck et build Android debug x86_64.
- **À valider sur appareil :** livraison après redémarrage, permissions refusées puis réactivées, changement de fuseau/heure d’été, plusieurs rappels simultanés et reprise après plus de sept jours sans ouvrir l’application. Les rappels peuvent s’interrompre après l’horizon si l’application ne revient pas au premier plan.

## Critères d’acceptation

- Un nouveau rappel est désactivé par défaut et n’est planifié qu’après une action explicite et l’autorisation nécessaire.
- Il n’arrive que les jours futurs où l’habitude est active et prévue; une habitude terminée ne reçoit plus le rappel correspondant ce jour-là.
- Changer ou supprimer une habitude met à jour ses notifications futures sans altérer l’historique des complétions ni des fréquences.
- L’heure affichée, enregistrée et planifiée correspond à l’heure locale du téléphone; l’incertitude de livraison Android est expliquée.
- Refuser l’autorisation n’empêche pas de créer ou modifier une habitude, et l’interface n’indique jamais à tort qu’un rappel est actif.
- Le rappel quotidien général reste compréhensible et contrôlable séparément; Réglages indique les habitudes concernées et le volume d’occurrences prévu sur les sept prochains jours.
- Le contenu est neutre, localisé, accessible et ouvre un parcours utile dans Daily.

## Références dans le dépôt

- [Règles métier des habitudes](../src/features/habits/domain/rules.ts)
- [Modèle d’habitude](../src/features/habits/domain/types.ts)
- [Éditeur d’habitude](../src/features/habits/ui/HabitEditorDialog.tsx)
- [Persistance et migrations SQLite](../src/features/habits/data/SQLiteHabitRepository.ts) · [migrations](../src/features/habits/data/migrations.ts)
- [Préférences du rappel général](../src/features/reminders/domain/reminderPreferences.ts)
- [Planificateur Android actuel](../src/features/reminders/data/AndroidReminderScheduler.ts)
- [Écran Réglages des rappels](../src/features/reminders/ui/ReminderSettingsScreen.tsx)
- [Traductions françaises](../src/shared/i18n/locales/fr.json)
