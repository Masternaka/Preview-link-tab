# Preview link tab — Travail restant

Objectif : une extension rapide, stable et discrète pour consulter un lien sans perdre sa page de départ.

**Mise à jour du 21 octobre 2026 :** les tâches et idées historiques ci-dessous sont conservées. Des corrections des quatre problèmes de la revue générale sont déjà présentes dans la copie de travail, et les six défauts ainsi que les deux recommandations de la [revue locale](archives/revue-locale-2026-10-21.md) ont été corrigés localement. Lire [l’état actuel](etat-projet.md) avant de traiter les anciennes priorités.

**Priorités :** P1 = prochain chantier, P2 = ensuite, P3 = plus tard.
Les tâches terminées ont été retirées. Le fonctionnement courant des améliorations récentes a été confirmé par l’utilisateur le 1er octobre 2026. Les vérifications ci-dessous concernent des cas complémentaires ; elles ne signalent pas des bugs confirmés.

## Prochaines étapes conseillées

Les deux premiers lots de la revue du 4 décembre couvrent la confidentialité
des URL d’iframe (S-01), l’ouverture des paramètres dans Chrome privé (B-01),
l’export en erreur (B-02), les exclusions au démarrage (B-03) et les ouvertures
compactes concurrentes (B-04). Les doublons importés (B-05) sont traités en
conservant la première règle de chaque domaine. La règle rapide vérifie
la page d’origine avant l’écriture (B-06). Une liste d’autorisation
vide n’autorise aucun domaine par la liste (B-07), et les règles et pauses
reconnaissent les hôtes avec un point final (B-08). Échap est maintenant
relayé depuis les iframes de fenêtres compactes (B-09). Les deux boutons de
fenêtre compacte respectent le réglage de fermeture de l’aperçu (F-01).
Le dialogue englobe l’iframe et sa barre d’actions (F-02). La copie d’URL
annonce son résultat et propose un secours manuel (F-03). La réinitialisation
demande une confirmation et propose un export (F-04). Les trois dépendances
signalées ont été mises à jour et le workflow contrôle le verrouillage
avant installation (S-02). La génération des archives reprend un lot
interrompu (Q-01) et le réducteur indexe les règles une fois par lot (P-01).

La [revue du 6 novembre](revue-code-2026-11-06.md) a identifié six défauts.
La concurrence du panneau intégré (C1) et le secours dans le stockage du site
(C2) ont été corrigés localement le 18 novembre. La règle rapide de la
fenêtre principale (C3) et son éditeur de règles (C5) ont été retirés de
cette interface. L’export en erreur (C4) et les doublons importés (C5) ont
été corrigés. Échap depuis une iframe compacte est traité dans B-09 (C7).
La liste d’autorisation vide est traitée dans B-07 (C6).

1. Compléter les [essais avec les extensions chargées](verifications.md#mode-privé-conflits-et-reprise-du-worker-dans-chrome--4-décembre-2026), notamment le parcours au lecteur d’écran et la fermeture d’une fenêtre compacte privée.
2. Vérifier l’audit du verrouillage et les archives générées par GitHub Actions.
3. Rendre reproductibles les essais avec l’extension chargée pour les conflits entre fenêtres de paramètres et la reprise du worker.

Les suppressions de thèmes peuvent être annulées pendant 10 secondes.
La reprise de lecture en session et le bouton Réessayer sont disponibles ;
Nouvel onglet ferme immédiatement l’aperçu au clic, avant la demande d’ouverture.
Les workflows génèrent les ZIP après validation et publient une release après
un push sur main lorsque les numéros de version sont augmentés. Les essais avec les extensions chargées et
la signature Firefox restent à effectuer.
Les profils ne font pas partie du chantier retenu ; leur utilité reste à réévaluer.

## Fonctionnalités à ajouter

- [ ] **P3 — Profils de réglages (à réévaluer).** Enregistrer, nommer, modifier et supprimer des configurations complètes : thème, taille, position, animations, cadres, ombres et comportements. Permettre de passer d’un profil à l’autre en un clic et de les inclure dans l’export/import. Exemples : Lecture, Travail, Minimaliste.
- [ ] **P2 — Réinitialiser une rubrique.** Rétablir uniquement les réglages d’Utilisation ou d’Apparence, sans effacer les autres préférences ni la bibliothèque de thèmes personnels.
- [ ] **P2 — Raccourcis des actions personnalisables.** Permettre de modifier ou désactiver les touches pour actualiser, épingler, copier l’URL et ouvrir dans un onglet, en signalant les conflits. Étudier le relais des actions dans l’iframe en préservant la saisie et les raccourcis du site intégré. Le raccourci global est déjà configurable dans le navigateur.
- [ ] **P2 — Validation Firefox.** La base commune, le manifeste Firefox, les API d'arrière-plan et la génération des deux versions sont en place (`npm run build`). Les tests avec API simulées couvrent Firefox. Confirmer dans Firefox les aperçus, les fenêtres, le stockage, la pause par site, le presse-papiers et les raccourcis, puis tester les fonctions natives selon les API disponibles.

## Améliorations techniques et de l’interface

- [ ] **P2 — Tests avec un vrai navigateur.** Le contrôle `tests/browser/check-browser.cjs` couvre déjà la reprise de lecture, la fermeture lors de l’ouverture d’un onglet, les redirections, les changements d’URL sans rechargement, les pages lentes, les refus d’intégration et l’annulation des suppressions dans Chromium avec API d’extension simulées. Compléter avec l’extension réellement chargée dans Chrome et Firefox, et approfondir le focus.
- [ ] **P2 — Interface cohérente.** Harmoniser le panneau de réglages intégré à l’aperçu et le menu compact avec la fenêtre principale de paramètres.
- [ ] **P2 — Code plus facile à maintenir.** Séparer progressivement la navigation, le placement, les réglages et les événements de `content.js`, en conservant les tests existants.
- [ ] **P2 — Isolation visuelle.** Évaluer un Shadow DOM pour limiter les conflits avec les styles des sites. Valider le focus, les boutons et les thèmes sur un prototype.
- [ ] **P3 — Performance.** Mesurer le coût au repos et lors d’ouvertures répétées ; vérifier le nettoyage des minuteries et observateurs avant d’optimiser.
- [ ] **P3 — Langues.** Centraliser les textes et proposer une interface française et anglaise cohérente.

## Vérifications complémentaires

- [ ] **P1 — Chargement et navigation.** Tester une page lente, une redirection, un site refusant l’intégration et une confirmation de chargement tardive. Vérifier précédent/suivant, les liens internes et les changements d’URL sans rechargement ; Copier et Ouvrir dans un onglet doivent viser la page réellement affichée.
- [ ] **P1 — Fenêtres et contexte de site.** Tester les ouvertures/fermetures rapides des fenêtres compactes et le redémarrage du service worker. Vérifier aussi les paramètres depuis un onglet fermé ou une fenêtre privée, et leur placement sur plusieurs écrans.
- [ ] **P2 — Clavier et accessibilité.** Parcourir les interfaces avec Tab et Maj + Tab, entrer/sortir de l’iframe et vérifier le retour du focus à la fermeture. Tester les champs éditables, la composition IME, les contrastes et la réduction des animations.
- [ ] **P2 — Petits écrans et zoom.** Vérifier les huit directions de redimensionnement, les fenêtres étroites et le zoom à 125 % et 150 %. Le panneau, la miniature des paramètres et les commandes doivent rester accessibles.
- [ ] **P2 — Réglages et cas d’erreur.** Vérifier import, export, réinitialisation, erreur de sauvegarde et fermeture/réouverture des paramètres. Confirmer la persistance des thèmes personnels, des règles et des intensités de flou et d’assombrissement.
- [ ] **P2 — Icônes.** Vérifier la lisibilité à 16/32 px en thème clair et sombre. Le damier des images sources fait partie du dessin ; décider si un vrai fond transparent est souhaité.

Pour chaque anomalie, noter : navigateur/version, URL si partageable, réglages utiles, étapes, résultat attendu et résultat observé.

## Préparer les versions à distribuer

- [ ] **P2 — Version et notes de publication.** Mettre à jour ensemble la version du manifeste et celle de `package.json`, puis rédiger les changements de chaque version.
- [ ] **P2 — Licence et stockage.** Ajouter une licence et une description claire du stockage des préférences et des connexions réalisées lors d’un aperçu.
- [ ] **P2 — Préparation finale.** Terminer les vérifications prioritaires, documenter les limites restantes dans les guides de docs/ et vérifier que les permissions du manifeste correspondent aux fonctions conservées.

**Décisions produit à conserver :** la vue partagée est retirée depuis le 6 novembre 2026, à la demande de l’utilisateur; ne pas la réintroduire sans nouvelle demande. Ne pas réintroduire l’ouverture automatique au survol.
