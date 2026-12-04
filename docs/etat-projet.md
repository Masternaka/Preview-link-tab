# État du projet

**Version locale 1.0.2 — 4 décembre 2026.** Les 17 correctifs de la revue
sont inclus dans les ZIP Chrome et Firefox préparés dans `dist/packages`.
Le lot comprend aussi la simplification des paramètres et la modification
des thèmes personnels. La publication GitHub et la signature Firefox
restent en attente.
[Revue de code](../REVUE_DE_CODE.md) · [Vérifications](verifications.md#version-locale-102--4-décembre-2026)

**Recette complémentaire Chrome — 4 décembre 2026.** Chrome ouvre les
paramètres d’un onglet privé dans une fenêtre normale en conservant cet onglet
comme source. Le conflit sur une préférence, les gestes de redimensionnement
et la reprise du worker dans une fenêtre compacte ont été vérifiés dans
l’extension chargée.
[Vérifications](verifications.md#mode-privé-conflits-et-reprise-du-worker-dans-chrome--4-décembre-2026)

**Extensions chargées — 4 décembre 2026.** Les essais avec Chrome et Firefox
sur des profils temporaires confirment l’aperçu, le retour du focus après Échap,
les alternatives en cas de refus d’iframe, le filtrage d’un hôte exclu et
l’annulation de la réinitialisation.
[Vérifications](verifications.md#extensions-chargées-dans-chrome-et-firefox--4-décembre-2026)

**Archives et mutations par lot — 4 décembre 2026.** Le script prépare les
deux ZIP et leurs empreintes avant leur mise en place. Une mise en place
interrompue peut être restaurée. Le réducteur de règles indexe les domaines
une fois par lot et garde la règle initiale comme référence de conflit.
[Vérifications](verifications.md#reprise-des-archives-et-mutations-par-lot--4-décembre-2026)

**Dépendances de CI — 4 décembre 2026.** Les trois dépendances transitives
signalées dans S-02 ont été mises à jour. Le workflow audite le verrouillage
de l’outillage avant son installation. Voir [Vérifications](verifications.md#audit-des-dépendances-de-ci--4-décembre-2026).

**Confirmation de réinitialisation — 4 décembre 2026.** La fenêtre de
paramètres affiche les nombres de thèmes et de règles concernés et permet
d’exporter une sauvegarde avant de confirmer. Une modification concurrente
des réglages demande une nouvelle confirmation.

**Retour de copie de l’URL — 4 décembre 2026.** L’aperçu annonce la réussite
ou l’échec du presse-papiers. En cas d’échec, le bouton **Copier manuellement**
ouvre une boîte de dialogue native pour sélectionner l’adresse.

**Dialogue d’aperçu — 4 décembre 2026.** Le panneau et sa barre d’actions
font partie du même dialogue accessible, y compris les boutons Paramètres,
Nouvel onglet et Fermer.

**Fermeture après passage en fenêtre compacte — 4 décembre 2026.** Le bouton
de la barre et celui proposé après un chargement non confirmé respectent la
préférence enregistrée. Lorsque la fermeture est activée, l’aperçu se ferme
après confirmation de l’ouverture.

**Échap depuis une iframe compacte — 4 décembre 2026.** Le raccourci atteint
le document principal du même onglet et suit la préférence **Fermer avec
Échap**. La composition de texte et les événements réservés par la page
restent prioritaires.

**Noms d’hôte avec un point final — 4 décembre 2026.** Les règles, les listes
et la pause traitent les variantes avec et sans point final de la même façon.
Les pauses de session déjà enregistrées restent applicables dans leur
contexte normal ou privé.

**Liste d’autorisation vide — 4 décembre 2026.** Une liste sans domaine
valide ne donne aucune autorisation. Les règles explicites gardent leur
priorité et l’import signale une liste d’autorisation vide.

**Modification des thèmes personnels — 4 décembre 2026.** Le bouton
**Modifier ce thème** ouvre la palette et permet de renommer le thème choisi.
La sauvegarde met à jour la même entrée et le bouton d’annulation restaure la
palette enregistrée. Voir [Thèmes](themes.md#bibliothèque-personnelle).

**Contexte des règles rapides — 4 décembre 2026.** Le worker vérifie que
l’onglet source affiche toujours la page qui a déclenché l’enregistrement.
Une réponse retardée ne remplace pas l’état d’un nouvel aperçu.
L’ancienne commande de pause vérifie le domaine avant d’écrire.

**Règles importées en double — 4 décembre 2026.** La lecture et l’import des
préférences conservent la première règle effective pour chaque domaine. Les
sous-domaines gardent leur priorité et les notes du fichier restent conservées.

**Deuxième lot de la revue du 4 décembre 2026.** Les déclencheurs d’aperçu
attendent la lecture des réglages et de la pause. Une ouverture compacte
est liée à l’aperçu qui l’a demandée et ne modifie pas la destination d’un
autre aperçu. Voir le [guide d’utilisation](utilisation.md).

**Premier lot de la revue du 4 décembre 2026.** Les URL de navigation d’iframe
circulent par la messagerie de l’extension, les paramètres d’un onglet privé
Chrome s’ouvrent dans une fenêtre normale et l’export s’interrompt si la lecture
échoue. Suivre les autres constats dans les [travaux restants](travaux-restants.md).

**Simplification des paramètres — 4 décembre 2026.** La fenêtre présente
Utilisation, Apparence et Données, et se ferme avec Échap. L’onglet Sites et
le volet Exceptions par site ont été retirés. Les règles et listes déjà
enregistrées restent actives et compatibles avec les sauvegardes JSON.
La règle rapide est disponible depuis l’aperçu intégré.
Voir le [guide d’utilisation](utilisation.md#règles-par-domaine).

**Sauvegarde du panneau intégré — 18 novembre 2026.** Les corrections C1 et C2
de la [revue du 6 novembre](revue-code-2026-11-06.md) sont en place localement.
Le panneau préserve les saisies concurrentes, signale les conflits et garde les
modifications en attente en mémoire. Les préférences sont enregistrées par le
worker dans le stockage de l’extension. Voir les
[vérifications](verifications.md#sauvegarde-du-panneau-intégré--18-novembre-2026).
Les essais avec l’extension chargée restent à faire.

Au début de l’automatisation du 21 octobre 2026, les sources portaient la version `1.0.1`. `npm run package` actualise les dossiers chargeables et les archives en une commande. `npm run dev` maintient ces sorties à jour tant que le terminal reste actif. Recharger l’extension dans le navigateur reste nécessaire. Les sections suivantes conservent les résultats historiques du même jour.


## Fonctionnement et décisions

### Retrait de la vue partagée — 6 novembre 2026

À la demande de l’utilisateur, la vue partagée est retirée de toute l’extension :
bouton, choix du mode global, règles par domaine, icône et code du worker.
Les deux modes conservés sont l’aperçu intégré et la fenêtre compacte.
Les anciens réglages et règles `split`, enregistrés ou importés, sont repris
en `overlay` sans perdre les autres préférences. Les tests de concurrence
restent couverts avec les modes et positions conservés.
Le [diagnostic antérieur](archives/diagnostic-vue-partagee-2026-11-06.md) est
archivé; il ne décrit plus une fonctionnalité disponible ni un chantier actif.
Voir [Vérifications](verifications.md#retrait-de-la-vue-partagée--6-novembre-2026).

### Défilement de l’aperçu — 6 novembre 2026

Le défilement est réservé au contenu de l’aperçu intégré jusqu’à sa fermeture.
La page principale reste bloquée sous et hors du panneau, y compris lorsque
l’aperçu est épinglé. À sa fermeture, ses règles normales de défilement
reprennent en conservant sa position. Le verrouillage CSS est conditionné par
la visibilité de l’aperçu, sans écriture dans les styles en ligne du site.
Les fenêtres compactes restent hors de ce verrouillage.
Les contrôles Chrome utilisent des API simulées; la validation réelle dans
Vivaldi et Firefox reste à faire. Voir
[Vérifications](verifications.md#défilement-contenu-dans-laperçu--6-novembre-2026).

### Fenêtres compactes sans barre — 6 novembre 2026

À la demande de l’utilisateur, la barre flottante et ses réglages sont retirés
uniquement des fenêtres compactes. Les commandes du navigateur restent
utilisables et la fermeture par Échap conserve sa préférence. La barre de
l’aperçu intégré est conservée. Les corrections de placement et de restauration
de la barre compacte réalisées plus tôt le même jour sont remplacées par ce
retrait. Le contexte compact est toujours récupéré après navigation pour Échap.
Les tests et leurs limites figurent dans
[Vérifications](verifications.md#retrait-de-la-barre-compacte--6-novembre-2026).

La protection contre les exceptions d’ouverture après invalidation du contexte
est conservée. Le message exact de l’erreur signalée après mise à jour n’ayant
pas été fourni, cette invalidation reste une hypothèse pour ce signalement.

Les hooks sont activés dans ce clone : génération après chaque commit et avant
chaque push, sans terminal de surveillance. Le hook `pre-push` a été exécuté
avec `git hook run pre-push`, sans envoi distant, et a régénéré les ZIP `1.0.1`.
Les autres clones nécessitent `npm run hooks:install`.

La distribution locale conserve au maximum trois versions de ZIP : celle générée
et les deux autres numériquement les plus récentes. La suppression des anciennes
archives intervient après génération réussie et écriture des empreintes, sans
nettoyage des dossiers chargeables ni des fichiers étrangers aux archives.

Preview link tab permet de consulter un lien sans perdre sa page de départ. Le code commun Chrome/Chromium et Firefox propose l’aperçu intégré, la fenêtre compacte, les règles par domaine, la pause, les thèmes et la reprise de lecture en session. Les tests, builds et workflows de préparation des ZIP et de publication sont présents.

Conserver le déclenchement explicite sans aperçu automatique au survol et le respect des protections d’intégration des sites. Les idées non retenues restent des propositions dans [Travaux restants](travaux-restants.md).

## Taille relative par défaut

Le nouveau format **75 % du navigateur** est le défaut en l’absence de taille enregistrée. Il suit la largeur et la hauteur de la zone de page pour l’aperçu intégré, et celles de la fenêtre source pour la fenêtre compacte, avec les limites d’espace existantes. Les cinq formats antérieurs et les dimensions personnalisées sauvegardées ou importées sont conservés. Les paramètres et le menu de l’aperçu intégré proposent ce choix. Validation de cet ajout : 158 tests Node.js réussis, builds et ZIP Chrome/Firefox `0.2.3` régénérés et `git diff --check` réussi. Le contrôle Playwright dans Chrome avec API simulées confirme les proportions après ouverture et redimensionnement; les essais des extensions réellement chargées restent à effectuer. Voir [les résultats détaillés](verifications.md#taille-relative--21-octobre-2026).

## Centrage et cadres

Sans position enregistrée, le placement est désormais centré; les positions
existantes et importées sont conservées. Les sept cadres partagent avec la
miniature un calcul de rayon intérieur qui tient compte des bordures et de
l’espacement. Le contour de focus automatique du conteneur est supprimé, avec
un indicateur explicite sur les commandes au clavier. Les palettes et la priorité
du choix d’ombre sont conservées. Ces changements restent locaux. Les 159 tests
Node.js et le contrôle Chrome avec API simulées réussissent; les sept cadres ont
aussi été contrôlés avec des palettes sombre et claire, le plein écran et les
paramètres sur ordinateur et fenêtre étroite. Les builds et ZIP `0.2.3` sont
régénérés. Les [vérifications détaillées](verifications.md#centrage-et-cadres--21-octobre-2026)
restent distinctes des essais des extensions réellement chargées.

## Corrections implémentées localement

### Test du focus clavier en CI — 21 octobre 2026

L’échec Ubuntu fourni par l’utilisateur signale une hypothèse incorrecte du
contrôle navigateur : une première touche Tab depuis le panneau ne cible pas
nécessairement un bouton, car l’iframe participe à l’ordre natif de tabulation.
Le test place désormais le focus sur Nouvel onglet, vérifie cet ancrage, puis
appuie réellement sur Tab et attend le focus visible sur Fermer avant de
contrôler son contour. Le code applicatif et les styles restent inchangés.
Les 159 tests Node.js et le contrôle Playwright complet passent localement sous
Node.js 24.10.0, avec Chrome et des API d’extension simulées. La CI distante
n’a pas été relancée ni son échec vérifié directement sur GitHub pour cette
correction; le résultat navigateur local est détaillé dans
[Vérifications](verifications.md#stabilisation-du-test-de-focus-clavier--21-octobre-2026).

### Corrections applicatives antérieures

Les quatre lots initiaux sont présents : contexte privé des fenêtres compactes, paramètres accessibles depuis un onglet privé, redimensionnement et sauvegardes concurrentes. Les six défauts et deux recommandations de la revue locale ont ensuite été traités :

- Références de conflit distinctes de la dernière version stockée, par réglage, domaine et thème.
- Un seul envoi par fenêtre; réponses et notifications réconciliées en conservant les saisies ultérieures, les noms et les éditeurs.
- Réapplication construite depuis le formulaire courant; protection des thèmes recréés ailleurs.
- Statut explicite lorsqu’une sauvegarde laisse des modifications à enregistrer.
- Contexte du site source effacé à sa fermeture ou navigation, actions désactivées et réponses tardives ignorées.
- Réducteur partagé entre worker et tests, avec suppression de la branche inaccessible.

Les contrôles significatifs ont été effectués avec Sol 6.1 Moyen et l’extraction cadrée avec Sol 6.1 Léger. Le [plan initial](archives/corrections-revue-2026-10-21.md), la [revue générale](archives/revue-generale-2026-10-21.md) et la [revue locale](archives/revue-locale-2026-10-21.md) sont archivés; ils ne sont plus le backlog actif.

## Vérifications connues

| Contrôle | Dernier résultat documenté |
| --- | --- |
| Tests Node.js | 155 tests réussis avec Node.js 24.10.0 après les corrections. |
| Builds et archives | Chrome/Firefox et ZIP `0.2.2` vérifiés contre les dernières sources et leurs empreintes SHA-256. |
| Lint Firefox | Aucune erreur ni notice; trois avertissements préexistants : deux `innerHTML` et une compatibilité Android. |
| Contrôles Chrome avec API simulées | Parcours existants et scénarios ciblés réussis; captures inspectées sur ordinateur et fenêtre étroite, aucune erreur applicative dans le contrôle ciblé. |

Les commandes, scénarios, preuves et limites sont regroupés dans [Vérifications](verifications.md#résultats-des-corrections--21-octobre-2026). Aucun essai avec l’extension réellement chargée dans Chrome ou Firefox ni exécution distante de la matrice CI Node.js 22/24 n’a été effectué. Un build local, un ZIP, une release GitHub et une signature Firefox sont des étapes distinctes.

## Ménage du 21 octobre 2026

Suppression de `.DS_Store` et du marqueur redondant `icons/.gitkeep`. L’ancienne image d’icône a été conservée sous `icons/sources/`; les trois documents de travaux réalisés ont été déplacés dans `docs/archives/`, avec correction de leurs liens. Les dossiers documentaires devenus vides ont été retirés.

Les fichiers applicatifs, tests, manifestes, ressources utilisées, dépendances optionnelles, configurations locales des outils et builds existants ont été préservés. L’état du projet est recentré sur la situation actuelle; les détails de validation sont dans le guide correspondant et le journal dans [Résumé de session](resume-session.md).

Contrôles exécutés après ce ménage : 155 tests Node.js réussis, aucun échec ni test ignoré; builds Chrome/Firefox et deux ZIP `0.2.2` régénérés; 87 liens locaux et ancres valides; `git diff --check` réussi. Les empreintes des fichiers applicatifs, tests, scripts, configurations locales et icônes confirment leur préservation; l’image déplacée est identique à l’original.

Aucun essai navigateur supplémentaire n’a été exécuté pour ce ménage. Les résultats Chrome et lint détaillés dans le guide restent ceux de la correction précédente, distincts de ces contrôles. Aucun changement de code, de version, commit, push ou publication effectué.

## Prochaine étape

Valider l’extension chargée dans Chrome et Firefox, notamment les modifications
concurrentes entre deux panneaux, la navigation privée, le focus et les gestes.
Reprendre ensuite les autres sujets ouverts du [suivi](travaux-restants.md).

## Hooks locaux de génération

`npm run hooks:install` prépare une activation propre à chaque clone pour générer
après commit et avant push sans surveillance active. Les hooks utilisent le
répertoire de travail, pas nécessairement le commit envoyé, et ne lancent pas les
tests. Un échec bloque le push; après commit, il annonce que le commit existe déjà.
Voir [Distribution](distribution.md#génération-après-commit-et-avant-push).
