# Vérifications

## Version locale 1.0.2 — 4 décembre 2026

- `npm test` réussit avec 199 tests sous Node.js 24.14.0. `npm run build`
  et `npm run package` génèrent les dossiers chargeables et les deux
  ZIP 1.0.2. Les contrôles d’intégrité et des empreintes SHA-256 réussissent.
- Le lint du build Firefox 1.0.2 relève deux avertissements connus et
  aucune erreur. Les contrôles GitHub Actions et la signature Firefox
  restent en attente.
- Les deux ZIP décompressés ont été chargés dans Chrome 158.0.8127.108
  et Firefox 161.0.1 avec des profils temporaires. Les essais de l’aperçu,
  du retour du focus, du refus d’iframe, de l’exclusion d’hôte et de
  l’annulation de la réinitialisation réussissent dans les deux navigateurs.
  Chrome confirme aussi la fenêtre compacte et la sauvegarde de deux
  préférences indépendantes. Firefox confirme les paramètres ouverts
  depuis un onglet privé.

## Mode privé, conflits et reprise du worker dans Chrome — 4 décembre 2026

L’extension locale 1.0.1 a été chargée sur macOS dans des profils
temporaires de Chrome 158.0.8127.108 et, pour le premier essai privé,
de Chrome for Testing 156.0.8078.4. Les essais utilisaient des pages
locales et les API d’extension de production.

| Parcours | Résultat observé |
| --- | --- |
| Paramètres depuis Chrome privé | Dans les deux versions, l’action de l’extension déclenchée depuis un onglet privé ouvre le formulaire dans une fenêtre normale et conserve l’identifiant de l’onglet privé source. |
| Conflit sur la position | Dans Chrome 158, deux fenêtres choisissent des positions différentes. La seconde sauvegarde affiche le conflit, conserve le brouillon et laisse la première valeur en place. **Réappliquer mes modifications** sauvegarde le brouillon et actualise l’autre fenêtre. |
| Déplacement et redimensionnement | Dans Chrome 158, le glisser du panneau et les poignées de bord changent sa position et ses dimensions. Les dimensions manuelles sont enregistrées. Après passage de 1 040 × 760 à 520 × 640, le panneau et sa barre d’actions restent dans la zone visible. |
| Reprise du worker | Dans Chrome 158, le worker est arrêté depuis la page interne de Chrome. La navigation dans une fenêtre compacte déjà ouverte le relance, puis Échap ferme encore la fenêtre compacte. |

Le test de reprise couvre un arrêt explicite du worker et une navigation
compacte. Les essais au lecteur d’écran, la fermeture d’une fenêtre
compacte privée et la validation de GitHub Actions restent à effectuer.

## Extensions chargées dans Chrome et Firefox — 4 décembre 2026

Les builds locaux 1.0.1 ont été chargés dans Chrome 158.0.8127.108 et
Firefox 161.0.1 sur macOS, dans des profils temporaires. Les pages de test
étaient servies sur la boucle locale. Les navigateurs exécutaient les
manifestes et les API d’extension de production.

| Parcours | Résultat observé |
| --- | --- |
| Aperçu intégré et focus | Dans les deux navigateurs, Alt + clic ouvre la page dans l’iframe, Échap ferme l’aperçu et le focus revient au lien. Le contenu et la barre d’actions sont visibles dans les captures. |
| Refus d’intégration et exclusion | Dans les deux navigateurs, une réponse `X-Frame-Options: DENY` affiche les alternatives. Une fois l’hôte ajouté à la liste d’exclusion, l’extension laisse le clic suivre son comportement natif. |
| Réinitialisation | Dans les deux navigateurs, le formulaire ouvre la confirmation. Échap ferme le dialogue et rend le focus au bouton de réinitialisation. |
| Navigation et fenêtre compacte | Dans Chrome, une redirection est suivie à l’ouverture d’un nouvel onglet. Échap depuis une iframe ferme la fenêtre compacte et l’aperçu d’origine reste ouvert avec l’option de fermeture désactivée. |
| Paramètres concurrents | Dans Chrome, deux fenêtres sauvegardent chacune une préférence différente et les deux valeurs sont conservées. |
| Paramètres depuis une fenêtre privée | Dans Firefox, l’appel au gestionnaire des paramètres depuis un onglet de test privé ouvre une fenêtre de paramètres privée et conserve l’identifiant de l’onglet source. |

La première tentative dans Chrome privé s’arrêtait avant l’appel au
gestionnaire de l’extension. Le parcours a depuis été confirmé dans
[l’essai complémentaire](#mode-privé-conflits-et-reprise-du-worker-dans-chrome--4-décembre-2026).

Le refus d’iframe attendu est journalisé par Firefox. Aucun autre message
d’erreur JavaScript n’a été relevé dans le scénario Firefox.

## Reprise des archives et mutations par lot — 4 décembre 2026

- Les 199 tests Node.js réussissent. Ils couvrent un échec pendant le
  remplacement des empreintes, un arrêt brutal après le premier ZIP, la
  restauration au lancement suivant et le refus d’une publication concurrente.
- Un test sur 1 000 règles contrôle le nombre d’analyses d’URL pour détecter
  tout nouveau parcours répété. Les scénarios vérifient aussi l’ordre des
  règles, les notes importées et les conflits sur la référence initiale.
- Les builds Chrome et Firefox, l’intégrité des ZIP et leurs empreintes ont
  été vérifiés dans un dossier temporaire. Le lint Firefox relève deux
  avertissements connus et aucune erreur. Les essais avec les extensions
  chargées restent à faire.

## Audit des dépendances de CI — 4 décembre 2026

- L’audit npm du verrouillage passe de trois dépendances signalées à zéro.
  Le verrouillage passe à `cross-spawn` 7.1.2, `fast-uri` 3.1.9 et
  `node-forge` 1.4.4. `npm ci` réussit dans un dossier temporaire.
- Le workflow vérifie le verrouillage avant l’installation. Le YAML a été
  validé localement. L’exécution du workflow sur GitHub reste à vérifier.
- Les 194 tests Node.js réussissent. Les deux builds et les empreintes des ZIP
  ont été vérifiés. Le lint Firefox relève deux avertissements connus et aucune
  erreur. Le scénario Playwright sous Chrome réussit avec les outils installés
  dans le dossier temporaire et des API d’extension simulées. Les essais avec
  les extensions chargées restent à faire.

## Confirmation de réinitialisation — 4 décembre 2026

- Les 194 tests Node.js réussissent. Ils couvrent le décompte des thèmes et
  des règles, l’export, l’annulation, la confirmation et le refus d’écraser
  des réglages modifiés pendant que le dialogue était ouvert.
- Les builds Chrome et Firefox et les empreintes SHA-256 des deux ZIP ont
  été vérifiés dans un dossier temporaire. Le lint Firefox relève deux
  avertissements connus et aucune erreur.
- Le test Playwright sous Chrome avec API d’extension simulées vérifie le
  téléchargement de la sauvegarde, l’annulation avec Échap, le retour du
  focus au bouton de réinitialisation et la suppression du thème après
  confirmation. Les essais avec les extensions chargées restent à faire.

## Retour de copie de l’URL — 4 décembre 2026

- Les 192 tests Node.js réussissent. Les tests ajoutés couvrent le
  presse-papiers indisponible ou refusé, le résultat de la copie et une
  réponse retardée après navigation vers un autre lien.
- Le scénario Chromium simule un refus d’écriture et vérifie le message
  dans le dialogue, l’adresse proposée dans la boîte de dialogue native et
  la confirmation d’une copie réussie.
- Les builds Chrome et Firefox et les empreintes des deux ZIP ont été
  vérifiés dans un dossier temporaire. Le lint Firefox relève les deux
  avertissements connus et aucune erreur. Les essais avec les extensions
  chargées restent à faire.

## Commandes dans le dialogue d’aperçu — 4 décembre 2026

- Les 190 tests Node.js réussissent. Les builds Chrome et Firefox et les
  empreintes de leurs ZIP sont vérifiés. Le lint Firefox signale les deux
  avertissements connus et aucune erreur.
- Playwright sous Chrome avec API d’extension simulées retrouve l’iframe
  et les boutons Paramètres, Nouvel onglet et Fermer dans le dialogue
  modal. Une touche Tab depuis l’iframe atteint la barre d’actions. À la
  fermeture, le focus revient au lien d’origine.
- Les essais avec les extensions chargées et un lecteur d’écran restent à faire.

## Fermeture après passage en fenêtre compacte — 4 décembre 2026

- Les 190 tests Node.js réussissent. Le scénario ajouté vérifie que l’aperçu
  reste visible et qu’aucune transition de sortie ne démarre quand la
  fermeture est désactivée.
- Playwright sous Chrome avec API d’extension simulées vérifie la fermeture
  après confirmation depuis la barre d’outils et la conservation de l’aperçu
  depuis le bouton de secours lorsque l’option est désactivée. Le contrôle
  couvre aussi la fermeture immédiate avec **Nouvel onglet**.
- Les builds Chrome et Firefox et les empreintes des deux ZIP ont été
  vérifiés dans un dossier temporaire. Le lint Firefox relève les deux
  avertissements connus et aucune erreur. Les essais avec les extensions
  chargées restent à faire.

## Échap depuis une iframe compacte — 4 décembre 2026

- Les 189 tests Node.js réussissent. Ils couvrent le relais dans le même
  onglet, la vérification de la fenêtre à fermer, la préférence Échap, la
  composition de texte et la distinction entre une iframe ordinaire et
  l’iframe de l’aperçu intégré.
- Le contrôle Playwright sous Chrome avec API d’extension simulées confirme
  qu’une pression réelle sur Échap produit la demande de fermeture depuis
  le document principal et depuis une iframe de la fenêtre compacte.
- Les builds Chrome et Firefox et les empreintes des deux ZIP ont été
  vérifiés dans un dossier temporaire. Le lint Firefox relève les deux
  avertissements connus et aucune erreur. Les essais avec les extensions
  chargées restent à effectuer.

## Noms d’hôte avec un point final — 4 décembre 2026

- Les 185 tests Node.js réussissent. Les nouveaux scénarios couvrent les
  règles exactes et héritées, les listes d’exclusion et d’autorisation, le
  repli compact, la lecture des anciennes clés de pause, le badge et la
  séparation des contextes normal et privé.
- Les builds Chrome et Firefox et les empreintes des deux ZIP ont été
  vérifiés dans un dossier temporaire. Le lint Firefox relève les deux
  avertissements connus et aucune erreur. Les essais en navigateur n’ont
  pas été relancés pour ce changement.

## Liste d’autorisation vide — 4 décembre 2026

- Les 182 tests Node.js réussissent. Les nouveaux scénarios couvrent les
  listes vides ou invalides, les clics natifs et la priorité des règles
  explicites, ainsi que le message affiché après l’import.
- Les builds Chrome et Firefox et les empreintes des deux ZIP ont été
  vérifiés dans un dossier temporaire. Le lint Firefox relève les deux
  avertissements connus et aucune erreur. Les essais en navigateur n’ont
  pas été relancés pour ce changement.

## Modification des thèmes personnels — 4 décembre 2026

- Les 179 tests Node.js réussissent. Les nouveaux scénarios couvrent le
  renommage avec conservation de l’identifiant, l’annulation et la saisie
  préservée pendant une réponse retardée ou un conflit entre fenêtres.
- Playwright sous Chrome avec API d’extension simulées vérifie le bouton,
  l’actualisation de la miniature, l’annulation, la sauvegarde et la
  restauration du thème renommé après suppression.
- Les builds Chrome et Firefox et les empreintes des ZIP ont été vérifiés
  dans un dossier temporaire. Le lint Firefox remonte les deux avertissements
  connus et aucune erreur. Les essais des extensions chargées restent à faire.

## Contexte des règles rapides — 4 décembre 2026

- Les 176 tests Node.js réussissent. Les scénarios ciblés couvrent une
  fermeture ou une navigation pendant la demande, y compris une navigation
  en cours signalée par le navigateur simulé. Ils vérifient la destination de
  la règle, l’ancienne commande de pause et une confirmation retardée.
- Les builds Chrome et Firefox et les empreintes des deux ZIP ont été vérifiés
  dans un dossier temporaire. Le lint Firefox relève les deux avertissements
  connus et aucune erreur. Les essais en navigateur restent à faire pour ce lot.

## Règles de domaine en double — 4 décembre 2026

- Les 172 tests Node.js réussissent. Les tests ajoutés couvrent la lecture et
  l’import de doublons sous plusieurs formes, la priorité des sous-domaines,
  la conservation des notes et la modification d’une ancienne règle via le worker.
- Les builds Chrome et Firefox et les empreintes des deux ZIP ont été vérifiés
  dans un dossier temporaire. Le lint Firefox relève les deux avertissements
  connus et aucune erreur. Les essais en navigateur n’ont pas été relancés
  pour ce changement.

## Deuxième lot de correctifs de la revue du 4 décembre 2026

- Les 170 tests Node.js réussissent. Les scénarios ajoutés couvrent les lectures
  retardées ou invalides, la priorité d’une notification de pause, les demandes
  compactes qui se chevauchent et la perte de confirmation. Un test vérifie
  aussi le succès d’une création de fenêtre suivie d’un échec d’écriture en session.
- Le contrôle Playwright complet sous Chrome avec API d’extension simulées
  réussit. Il couvre notamment le lien prévisualisé, les fenêtres compactes
  sans barre et la fermeture immédiate avec **Nouvel onglet**.
- Les builds Chrome et Firefox et les empreintes des deux ZIP ont été vérifiés
  dans un dossier temporaire. Le lint Firefox relève les deux avertissements
  connus et aucune erreur. Les essais avec les extensions chargées restent à
  effectuer.

## Premier lot de correctifs de la revue du 4 décembre 2026

- Les 163 tests Node.js réussissent. Le harnais vérifie le routage des URL
  vers le document principal, le rejet des origines inattendues, l’expiration
  de l’identifiant au rechargement, l’ouverture des paramètres privés avec
  les deux espaces de noms Chrome et la relance d’un export après erreur.
- Playwright sous Chrome avec API d’extension simulées confirme la reprise de
  lecture, les redirections, le suivi des navigations internes sans rechargement
  et l’ouverture à la bonne adresse. Le titre de l’adresse dans le DOM de
  l’aperçu ne contient plus l’URL complète.
- Les builds et les ZIP Chrome et Firefox `1.0.1` ont été vérifiés dans
  un dossier temporaire. Les deux empreintes SHA-256 sont valides. Le lint
  Firefox relève deux avertissements connus et aucune erreur.
- Les parcours avec l’extension chargée, dont l’ouverture des paramètres
  depuis un onglet privé Chrome, restent à vérifier.

## Suppression du volet Exceptions par site et fermeture des paramètres — 4 décembre 2026

- Les 161 tests Node.js réussissent. Les tests de l’éditeur retiré ont été
  remplacés par une vérification de la conservation des règles et filtres
  lors d’une sauvegarde ordinaire.
- Le contrôle Playwright dans Chrome, avec API d’extension simulées, confirme
  l’absence du volet et la fermeture de la fenêtre de paramètres avec Échap.
  La fenêtre d’origine reste ouverte et Échap pendant une composition IME
  laisse les paramètres ouverts.
- Les builds et ZIP Chrome et Firefox `1.0.1` ont été vérifiés dans un dossier
  temporaire. Le lint Firefox relève les deux avertissements déjà connus
  et aucune erreur. Les extensions chargées restent à vérifier.

## Retrait de l’onglet Sites — état intermédiaire du 4 décembre 2026

- Les 177 tests Node.js réussissent. Le test de navigation couvre les trois
  rubriques, leur sélection au clavier et le retour du focus.
- Le contrôle Playwright dans Chrome avec API d’extension simulées vérifie les
  trois onglets, le volet **Exceptions par site** replié à l’ouverture, la
  visibilité du bouton de pause après ouverture et l’annulation d’une
  suppression de règle au nouvel emplacement.
- Les builds et les ZIP Chrome et Firefox `1.0.1` ont été générés dans un
  dossier temporaire. Les deux empreintes SHA-256 sont valides. Le lint
  Firefox relève les deux avertissements connus et aucune erreur.
- Le chargement des extensions dans Chrome et Firefox reste à vérifier.

## Sauvegarde du panneau intégré — 18 novembre 2026

- Node.js 24.10.0 : 177 tests réussis. Les scénarios ciblés couvrent deux
  panneaux, un conflit sur le même champ, une notification pendant la saisie
  au curseur, une réponse retardée, les erreurs de sauvegarde et l’absence
  d’accès au stockage du site.
- Le contrôle Playwright dans Chrome a ouvert les paramètres de l’aperçu,
  déclenché un conflit simulé sur la position et vérifié le message dans les
  couleurs du thème, la conservation de la sélection et son enregistrement
  après confirmation. Le test utilise une page locale et les API d’extension
  simulées. L’outil du navigateur intégré était indisponible.
- Builds et ZIP Chrome et Firefox `1.0.1` régénérés. Le lint Firefox a signalé
  deux avertissements (compatibilité Android et usage d’`innerHTML`) et
  aucune erreur.
- Les essais avec l’extension chargée dans Chrome et Firefox restent à faire.
  Ouvrir deux aperçus dans deux onglets, modifier des réglages différents,
  puis comparer les valeurs. Pour déclencher un conflit, modifier un curseur
  tout en enregistrant une autre valeur pour le même réglage depuis l’autre
  onglet. Vérifier que le panneau conserve la saisie et propose de
  l’enregistrer ou de l’abandonner.

## Révision du code — 6 novembre 2026

- `tools/local-runtime/node --test` avec Node.js `24.10.0` : 171 tests réussis,
  aucun échec ni test ignoré. Les tests de build et d’archives utilisent leurs
  sorties temporaires.
- Huit scénarios ciblés exécutés avec les harnais Node.js/VM et des API
  simulées : six défauts et le comportement de liste blanche vide reproduits.
  Voir les preuves, références de code et corrections suggérées dans la
  [révision du code](revue-code-2026-11-06.md).
- `git diff --check` et contrôle des liens documentaires ajoutés réussis.
- Aucun correctif applicatif appliqué. Aucun contrôle Playwright, lint Firefox,
  essai d’extension chargée, CI distante ou publication effectué pour cette revue.

Les sections suivantes conservent leurs résultats antérieurs.

## Icône des paramètres de l’aperçu — 6 novembre 2026

Remplacement du pictogramme ressemblant à un soleil par une roue dentée SVG.
L’infobulle et le nom accessible indiquent « Paramètres de l’aperçu ».
Le contrôle Chrome avec API simulées vérifie l’ouverture et la fermeture des
paramètres au clic, ainsi que `aria-expanded`. Capture inspectée dans
`/tmp/preview-settings-gear/preview-rounded.png`. Les 171 tests Node.js et le
contrôle navigateur ciblé `QA_FLOW=tab` réussissent; builds et ZIP Chrome/Firefox
actualisés par `npm run package`, `git diff --check` réussi. Aucun nouvel essai
réel dans Vivaldi ou Firefox pour cette icône, ni commit, push ou publication.

## Retrait de la vue partagée — 6 novembre 2026

À la demande de l’utilisateur, retrait du bouton, des modes et règles de vue
partagée, de l’icône SVG correspondante, du message et du code du worker.
L’aperçu intégré et les fenêtres compactes restent disponibles. Les recherches
et essais antérieurs sont conservés dans le
[diagnostic archivé](archives/diagnostic-vue-partagee-2026-11-06.md).

Les anciens réglages `openMode: "split"` et règles de domaine `split` sont
convertis en `overlay` lors de la lecture ou de l’import. Les autres réglages,
thèmes, règles et textes sont préservés. Les nouvelles règles `split` sont
refusées, et le worker ne traite plus les anciennes demandes de vue partagée.
Les tests de concurrence utilisent maintenant les positions ou les modes
restants pour conserver leurs scénarios de conflit.

Le contrôle navigateur vérifie l’absence du bouton et des options dans l’aperçu
et les paramètres, puis les parcours conservés : fermeture, défilement limité
à l’aperçu, reprise de lecture, redimensionnement et paramètres concurrents.
Les API sont simulées dans Chrome; les essais avec extension réellement
chargée dans Vivaldi et Firefox restent à faire pour ce retrait.

Résultats : 171 tests Node.js réussis sous Node.js 24.10.0, contrôle Chrome
complet réussi, builds et ZIP Chrome/Firefox `1.0.1` régénérés,
`git diff --check` réussi. Capture sans bouton de vue partagée inspectée dans
`/tmp/preview-without-split/preview-rounded.png`, hors dépôt. Aucun commit,
push, changement de version ni publication.

## Défilement contenu dans l’aperçu — 6 novembre 2026

Le comportement demandé est le blocage de la page principale pendant toute
l’ouverture de l’aperçu intégré, même lorsque le curseur est en dehors ou que
l’aperçu est épinglé. Le premier correctif, qui autorisait le défilement en
dehors du panneau, est remplacé à la suite de la précision de l’utilisateur.

`styles.css` contient les gestes dans le panneau, sa barre et le fond extérieur.
Une règle `html:has(> #peek-preview-extension-root.peek-visible)` applique
`overflow: hidden` et conserve une gouttière de scrollbar stable pendant
l’ouverture. La fermeture retire la condition : les styles du site reprennent
sans modifier ses attributs en ligne. Le corps du document n’est pas modifié,
pour éviter un changement de mise en page et de position lié aux marges.
Le verrouillage reste actif pendant l’animation de fermeture et ne concerne
pas les fenêtres compactes.

Le contrôle navigateur utilise une page principale longue et une iframe d’une
autre origine. Il vérifie le défilement de l’article, ses limites haute et basse,
les gestes sur l’en-tête et la barre, puis la molette hors du panneau épinglé et
la touche Page suivante. La page principale conserve sa position à 300 px
pendant ces gestes et à la fermeture; elle défile de nouveau après fermeture.
Le parcours continue avec la reprise de lecture de l’article et le redimensionnement.
Les contrôles utilisent Chrome installé et des API d’extension simulées;
Vivaldi et Firefox avec extension réellement chargée restent à vérifier.

Le navigateur intégré reste inaccessible dans cette session; le contrôle
Playwright prévu par le dépôt est utilisé. Le confinement sur les conteneurs
sans débordement peut dépendre de la version du navigateur, comme le précise
le [guide Chrome](https://developer.chrome.com/docs/modern-web-guidance/guides/ui-behaviors/prevent-page-scroll-under-modal-dialog).

Résultats : 174 tests Node.js réussis sous Node.js 24.10.0, contrôle Chrome
complet réussi (verrouillage à la molette et au clavier, restauration après
fermeture, article, navigation, reprise de lecture, tailles et paramètres),
builds et ZIP Chrome/Firefox `1.0.1` régénérés, `git diff --check` réussi.
Captures dans `/tmp/preview-host-scroll-locked`, hors dépôt. Aucun commit,
push, changement de version ni publication.

## Retrait de la barre compacte — 6 novembre 2026

À la demande de l’utilisateur, suppression du menu compact de `content.js`,
de ses styles et du message d’activation du worker. Le contexte compact reste
utilisé uniquement pour les actions clavier de la fenêtre, dont Échap selon
la préférence enregistrée. L’aperçu intégré conserve sa barre d’outils.

Le contrôle navigateur vérifie l’absence de barre à 1040 × 844 et 390 × 844,
après redirection HTTP et rechargement, puis l’envoi de la demande de fermeture
par Échap. Le parcours existant contrôle toujours la barre de l’aperçu intégré.
Les API de l’extension sont simulées; aucun essai réel supplémentaire dans
Vivaldi ou Firefox n’est effectué pour ce retrait.

Résultats : 174 tests Node.js réussis, contrôle Chrome complet réussi,
builds et ZIP Chrome/Firefox `1.0.1` régénérés, `git diff --check` réussi.
Capture sans barre inspectée dans
`/tmp/preview-without-compact-toolbar/compact-without-toolbar.png`.
Le test des thèmes attend désormais les deux sélecteurs conservés (paramètres
principaux et aperçu intégré). Aucun changement de version, commit, push ou
publication.

## Historique de la barre compacte — 6 novembre 2026

**Statut :** les corrections de barre décrites ci-dessous ont été remplacées
par le retrait demandé ensuite par l’utilisateur. Elles ne décrivent plus
l’interface courante.

Signalement utilisateur : barre flottante absente dans Vivaldi, problème observé
sur Google Actualités. Les liens passant par `news.google.com` relèvent du
repli compact automatique de `google.com` lorsque celui-ci est activé.

Le nouveau contrôle de `tests/browser/check-browser.cjs` reproduit le défaut
sur une page locale avec Chrome : la barre compacte de 48 px commence à
`x = -58 px`, entièrement hors écran. Après correction de `styles.css`, elle
est ancrée à droite; ses boutons et ses paramètres sont accessibles à
1040 × 844 et 390 × 844. Le test simule le message `ENABLE_COMPACT_MENU` et
les API de l’extension; il ne charge pas une extension réelle et ne visite pas
Google Actualités.

Le navigateur intégré était inaccessible (outil d’exécution absent). Le
lancement automatisé de Vivaldi 8.3.4191.30 n’a pas répondu et a été interrompu;
les contrôles de rendu utilisent donc Chrome installé avec un profil temporaire.
La validation réelle dans Vivaldi sur Google Actualités reste nécessaire.

Résultats : 170 tests Node.js réussis sous Node.js 24.10.0, contrôle navigateur
complet réussi (barre compacte, aperçu intégré, navigation, reprise de lecture,
refus d’iframe et paramètres), builds Chrome/Firefox et ZIP `1.0.1` régénérés,
`git diff --check` réussi. Les refus d’iframe journalisés appartiennent au cas
de test prévu; aucune erreur JavaScript de page détectée. Captures inspectées
dans `/tmp/preview-compact-fixed`, hors dépôt. Aucun changement de version,
commit, push ou publication.

### Complément après retour utilisateur : disparition après chargement

La capture suivante de l’utilisateur confirme la barre visible au départ dans
Vivaldi, puis sa disparition au chargement de l’article. Le test de navigation
locale reproduit l’absence de barre après redirection lorsque le message
d’activation n’est pas livré au nouveau document. Le déclenchement du worker
sur `tabs.onUpdated` ne garantit pas que le script `document_idle` écoute déjà.

`content.js` demande maintenant `GET_COMPACT_CONTEXT` dès qu’il est prêt.
Le worker déduit la fenêtre depuis `sender.tab.windowId` et le suivi en session;
les identifiants fournis dans le message et les demandes des sous-frames ne
permettent pas d’activer la barre. Les paramètres compacts sont également
resynchronisés si leur lecture initiale se termine après la création du menu.

Les nouveaux tests Node.js couvrent la récupération du contexte après
redémarrage du worker, les API Chrome/Firefox simulées, le contexte privé et le
refus d’un contexte compact pour une fenêtre ordinaire ou une sous-frame.
Le contrôle navigateur vérifie une redirection HTTP, puis un rechargement et
l’ouverture des paramètres, sans renvoyer de message d’activation à la page
d’arrivée. Il utilise Chrome et des API simulées; le second correctif reste à
confirmer dans Vivaldi sur Google Actualités.

Validation du complément : 172 tests Node.js réussis sous Node.js 24.10.0,
contrôle navigateur complet réussi, builds et ZIP Chrome/Firefox `1.0.1`
régénérés, `git diff --check` réussi. Capture après redirection et rechargement
inspectée dans `/tmp/preview-compact-navigation/compact-toolbar.png`.
Aucun commit, push, changement de version ni publication.

### Erreur signalée après mise à jour

La capture fournie montre `content.js:1195` et la ligne
`customTop: STATE.settings.customTop`, mais pas le texte de l’exception. La
cause du signalement ne peut donc pas être confirmée à partir de cette trace.

Le test d’un contexte d’extension invalidé reproduit une exception non
interceptée dans `openUrlInPopup`. Les appels d’ouverture compacte et de secours
sont maintenant protégés contre cette exception : une notification invite à
recharger la page. Le test couvre l’exception immédiate et celle du secours
déclenché par une réponse différée; aucune ouverture directe n’est tentée après
cette invalidation. La confirmation de la cause dans Vivaldi reste nécessaire.

Validation de cette protection : 173 tests Node.js réussis, contrôle Chrome
ciblé `QA_FLOW=tab` réussi (barre compacte après redirection/rechargement,
reprise de lecture, redimensionnement et ouverture d’onglet), builds et ZIP
Chrome/Firefox régénérés par `npm run package`, `git diff --check` réussi.
L’invalidation est simulée dans les tests Node.js; elle n’a pas été provoquée
dans une extension réellement chargée. Aucun commit, push ni publication.

Exécuter les commandes depuis la racine du dépôt. Les résultats courants sont résumés dans [l’état du projet](etat-projet.md); les validations détaillées et leurs limites sont conservées ci-dessous.

## Tests automatisés Node.js

Avec une installation actuelle de Node.js, lancer :

```bash
npm test
```

Le workflow [Tests et extensions](../.github/workflows/tests.yml) lance cette commande sur Node.js
22 et 24 à chaque push et pull request. Aucune dépendance npm n’est nécessaire pour la suite ; les tests des archives
utilisent aussi les commandes système `zip` et `unzip`.

Les tests couvrent aussi la génération des deux versions et les API Firefox
simulées. Après les corrections du 21 octobre 2026, le paquet Firefox a été validé avec `web-ext lint` : aucune erreur,
trois avertissements (deux insertions de HTML construit par le code et une
compatibilité minimale Android ; seule la version ordinateur est ciblée).
Les essais visuels dans Firefox restent à faire : aperçu et Échap, paramètres,
fenêtre compacte, copie d'URL, pause par site et raccourci global.

Après avoir commité et poussé les changements sur GitHub, ouvrir l’onglet
**Actions → Tests et extensions** pour consulter le résultat. Une coche verte indique que les
tests ont réussi ; une croix rouge permet d’ouvrir les journaux du test en échec.
Le workflow peut aussi être lancé manuellement depuis **Run workflow**, une fois
présent sur la branche par défaut. Ces tests ne remplacent pas les essais visuels
de l’extension dans les navigateurs.

Les tests sont regroupés dans `tests/javascript/`. `npm test` conserve la découverte automatique de Node.js. Node.js 22 et 24 sont les versions exercées par la CI actuelle. Les assertions des tests existants ont été conservées pendant le déplacement.

## Intégration dans Chromium avec API simulées

Un contrôle complémentaire avec de vraies pages locales et les scripts de
l’extension est disponible :

```bash
PLAYWRIGHT_MODULE=/chemin/vers/playwright node tests/browser/check-browser.cjs
```

Playwright est installé séparément avec `npm ci --prefix tools/ci`.
Sans `PLAYWRIGHT_MODULE`, le script utilise cette installation verrouillée.
`CHROMIUM_PATH` permet de choisir un exécutable existant ; sinon, le Chromium
installé par Playwright est utilisé. `QA_SCREENSHOT_DIR` permet d’enregistrer des captures hors du
dépôt. Aucun paquet supplémentaire n’est requis pour `npm test` ou la génération.

Ce contrôle vérifie la reprise de lecture dans une iframe d’une autre origine,
les redirections, les changements d’URL sans rechargement, les pages lentes,
les refus `X-Frame-Options`, le bouton Réessayer, la fermeture à l’ouverture d’un
onglet et l’annulation des suppressions. Les API d’extension sont simulées ; ce
contrôle complète les essais avec l’extension réellement chargée dans Chrome
et Firefox, sans les remplacer.

Le contrôle est situé dans `tests/browser/check-browser.cjs`. Il n’est pas lancé par `npm test`; `npm run test:browser` l’exécute explicitement après préparation de Playwright.

## Génération, archives et validation Firefox

```sh
npm run build
npm run package
tools/ci/node_modules/.bin/web-ext lint --source-dir dist/firefox
git diff --check
```

La génération et les archives n’exigent pas de dépendance npm applicative. Le lint nécessite l’outil optionnel installé sous `tools/ci`; les ZIP nécessitent `zip` et `unzip`. Voir [Distribution](distribution.md) pour la préparation complète des outils.

## Essais avec l’extension réellement chargée

Charger les paquets selon [Installation](installation.md), puis relever le navigateur, sa version, le contexte normal ou privé, les réglages et le résultat pour chaque scénario. Utiliser des adresses de test non sensibles.

| Parcours | Vérification attendue |
| --- | --- |
| Aperçu intégré | Alt + clic, Échap, épinglage et fermeture fonctionnent; les champs éditables et la composition IME restent utilisables. |
| Navigation | Précédent/suivant, redirection et changement d’URL mettent à jour Copier et Nouvel onglet. |
| Pages lentes ou bloquées | Le délai de confirmation propose les alternatives; une confirmation tardive rétablit la page. |
| Fenêtre compacte | Une source privée ouvre une fenêtre privée; un refus ne provoque pas un repli normal. |
| Paramètres et site source | L’identifiant de l’onglet source est conservé à l’ouverture des paramètres. Le worker refuse une règle rapide si sa page source a changé ou si son onglet a disparu. |
| Pause | Le même hôte partage sa pause dans un contexte, avec séparation normal/privé. |
| Redimensionnement | Après réduction puis agrandissement, panneau et barre d’actions restent accessibles; tester aussi les gestes manuels et le zoom. |
| Plusieurs paramètres | Des modifications indépendantes restent conservées; un conflit sur le même élément ne doit pas effacer un brouillon silencieusement. |
| Ancienne vue partagée | Retirée le 6 novembre 2026; les anciens réglages et règles sont repris en aperçu intégré. |
| Données et apparence | Import/export, annulation, thèmes personnels et réduction des animations restent cohérents. |

Ne cocher une vérification réelle que lorsqu’elle a été effectuée. Un test avec des API simulées ne confirme ni le contexte privé réel, ni les permissions, ni le focus, ni l’exposition de l’API native.


## Résultats des corrections — 21 octobre 2026

Les corrections locales ont été vérifiées avec 155 tests Node.js réussis sous Node.js 24.10.0, les builds et ZIP des deux navigateurs, et le lint Firefox (aucune erreur ni notice, trois avertissements). Le binaire Node temporaire a été téléchargé et vérifié par SHA-256 lors de la préparation précédente, sans installation globale. La matrice Node.js 22/24 de GitHub Actions n’a pas été exécutée à distance.

Le contrôle existant `tests/browser/check-browser.cjs` a réussi après les corrections principales : reprise de lecture, redimensionnement, fermeture immédiate, pages lentes et bloquées, annulation des suppressions et paramètres étroits. Le contrôle ciblé complémentaire a réussi sur le dernier état des sources, y compris le message de sauvegarde partielle.

Environnement du contrôle ciblé : Google Chrome `155.0.8059.86`, Playwright `1.64.1`, serveur temporaire `http://127.0.0.1:<port-temporaire>/popup.html?sourceTabId=12`, profils isolés, dimensions `1040 × 760` et `390 × 844`. Cette adresse correspond à une exécution terminée; elle n’est pas un serveur permanent. Les API d’extension et événements d’onglets sont simulés, avec le réducteur de production partagé.

| Vérification observée | Résultat |
| --- | --- |
| Identité, contenu et rendu | Titre « Paramètres — Preview link tab », formulaire présent, aucune page vide ni écran d’erreur. |
| Conflit entre deux fenêtres | Notification livrée, brouillon local conservé, écrasement bloqué et avertissement visible. |
| Réapplication | Une valeur modifiée après le conflit est celle effectivement enregistrée. |
| Réponse différée | Second envoi ignoré; champs, éditeur de règle et nom de thème saisis pendant la requête conservés. |
| Statut de sauvegarde | Les brouillons restants sont annoncés explicitement et le toast global de succès est masqué. |
| Nom de thème | Une modification indépendante dans l’autre fenêtre ne l’efface pas. |
| Fermeture de source | Hôte et règle effacés immédiatement; commandes du site désactivées. |
| Fenêtre étroite | Aucun débordement horizontal; saisie et commandes accessibles. |
| Console | Aucune erreur ni avertissement applicatif pendant le contrôle ciblé. |

Captures inspectées : conflit sur ordinateur, brouillon sur fenêtre étroite, source fermée. Elles restent temporaires sous `/private/tmp/preview-adaptive-qa`, hors du dépôt. La connexion au navigateur intégré n’a pas pu être initialisée, car son outil d’exécution n’était pas disponible après découverte; le contrôle a utilisé le Chrome externe déjà autorisé dans cette session. Aucune dépendance supplémentaire installée.

Ces essais avec API simulées ont été exécutés pendant la correction. Le ménage documentaire ultérieur n’a pas relancé les navigateurs ni le lint. Après ce ménage : 155 tests Node.js réussis, builds et ZIP Chrome/Firefox régénérés, 87 liens locaux et ancres valides, `git diff --check` réussi. Les empreintes confirment que le code, les tests, les scripts et les ressources conservées sont inchangés; l’image rangée dans `icons/sources/` a gardé son contenu. Les détails du rangement figurent dans [l’état du projet](etat-projet.md).


## Taille relative — 21 octobre 2026

Après l’ajout du format par défaut **75 % du navigateur**, 158 tests Node.js réussissent sous Node.js 24.10.0. Ils vérifient le défaut, le nettoyage et l’import de tous les formats, la conservation des dimensions personnalisées, les proportions sur plusieurs zones de page, les marges et le calcul compact à partir d’une fenêtre source plus petite que l’écran, avec replis lorsque la source manque.

`npm run build`, `npm run package` et `git diff --check` réussissent. Les builds Chrome/Firefox et leurs ZIP locaux `0.2.3` sont régénérés sans changement de version.

Le contrôle `npm run test:browser` réussit avec le Chrome installé et les API d’extension simulées. Les dimensions mesurées du panneau suivent 75 % à `1040 × 760`, `1600 × 900`, `900 × 700` et `520 × 640`; les commandes restent accessibles. Les parcours de lecture, navigation, délai, refus d’intégration, nouvel onglet et annulation des suppressions passent aussi, sans erreur JavaScript. Les refus iframe provoqués par le scénario `X-Frame-Options` sont attendus. La capture du panneau avec ses alternatives a été inspectée et reste hors dépôt sous `/private/tmp/preview-relative-qa/preview-blocked.png`.

L’outil d’exécution du navigateur intégré étant indisponible après découverte, le contrôle Playwright existant du projet a été utilisé. Sa première exécution a été bloquée par le bac à sable lors de l’ouverture du port local; la relance autorisée hors bac à sable a réussi. Aucun essai avec une extension réellement chargée, lint Firefox ou contrôle CI distant n’a été exécuté pour cet ajout.

## Centrage et cadres — 21 octobre 2026

Les 159 tests Node.js passent après l’ajout du défaut centré, la conservation des
positions enregistrées et l’adaptation des tests de position et de mutation.
Le contrôle Playwright inclut désormais le centrage après redimensionnement,
l’accès à la barre d’actions, les rayons intérieurs calculés dans le DOM et les
contours de focus du panneau et des commandes. `QA_SCREENSHOT_DIR` permet aussi
de capturer le cadre arrondi sur l’article local. Son exécution réussit, avec
centrage mesuré à `1040 × 760`, `1600 × 900`, `900 × 700` et `520 × 640`.
La navigation par Tab affiche un contour sur la commande active, tandis que le
dialogue conserve le focus initial sans contour parasite. Le premier test de
focus utilisait seulement `focus()` après un clic; il a été adapté pour exercer
une vraie touche Tab et la modalité clavier de `:focus-visible`.

Un contrôle Playwright temporaire complémentaire vérifie les sept cadres avec
Catppuccin et une palette personnelle claire à `1440 × 1000` : panneau centré de
`1080 × 750`, rayons intérieurs cohérents, choix « aucune ombre » respecté et
plein écran sans arrondi. La miniature et les paramètres sont aussi contrôlés
à `1440 × 1000` et `390 × 844`, sans débordement horizontal ni erreur JavaScript.
Captures inspectées : cadre arrondi avec focus clavier, double contour sombre,
verre clair, miniature sur ordinateur et fenêtre étroite. Les captures restent
hors dépôt sous `/private/tmp/preview-centred-qa` et `/private/tmp/preview-frames-qa`.

`npm run build`, `npm run package` et `git diff --check` réussissent; les sorties
locales `0.2.3` sont régénérées sans changement de version. Ces contrôles utilisent
des API d’extension simulées; ils ne valident pas une installation réelle Chrome,
Firefox ou Helium. Aucun lint Firefox ni contrôle CI distant relancé pour cette
modification.

## Stabilisation du test de focus clavier — 21 octobre 2026

L’utilisateur a fourni un échec GitHub Actions sous Ubuntu dans
`tests/browser/check-browser.cjs` : après la première touche Tab depuis le
panneau, l’élément actif ne correspondait pas à un bouton `:focus-visible`.
Ce résultat provient du journal transmis; l’exécution distante n’a pas été
consultée directement sur GitHub.

Le contrôle ancre maintenant le focus sur `.peek-open`, vérifie cet ancrage,
puis utilise une vraie touche Tab. Il attend au maximum deux secondes que
`.peek-close` soit l’élément actif avec `:focus-visible`, puis contrôle son
contour `solid`. Cette séquence évite de dépendre de l’entrée dans l’iframe
depuis le panneau, dont l’ordre natif peut varier selon la plateforme, tout en
conservant la vérification réelle de la navigation et de l’indicateur clavier.
Aucun changement de CSS ni de code applicatif.

Validation locale : les 159 tests Node.js réussissent sous Node.js 24.10.0.
Le contrôle complet `npm run test:browser` réussit avec le Chrome installé sur
macOS et les API d’extension simulées : focus clavier, dimensions, navigation,
lecture, alternatives et paramètres. Aucune erreur JavaScript; les refus
`X-Frame-Options` du scénario prévu sont attendus. `git diff --check` réussit.
Cette validation locale ne reproduit pas l’environnement Ubuntu de GitHub Actions.
La CI distante n’a pas été relancée pour cette correction; les résultats
navigateur antérieurs ci-dessus restent des validations historiques distinctes.

## Automatisation de la distribution locale — 21 octobre 2026

Sous Node.js 24.10.0, les 163 tests Node.js réussissent, ainsi que `npm run build`,
`npm run package` et `git diff --check`. Les dossiers Chrome/Firefox et les ZIP
locaux `1.0.0` sont régénérés. Aucun changement de version ni publication.
Un lancement réel de `npm run dev` a également généré les deux dossiers et ZIP
`1.0.0`, annoncé la réussite, puis été arrêté avec `Ctrl+C`.

Les nouveaux tests utilisent exclusivement des copies temporaires : le CLI
actualise les manifestes des dossiers chargeables et les ZIP, conserve les
anciennes archives et exclut les fichiers périmés des archives. Une incohérence
de version échoue avant toute sortie. La surveillance détecte une modification
de version par remplacement atomique et relance un processus avec la nouvelle
version; les documents et sorties sont ignorés. Un contrôle avec génération
injectée vérifie l’absence de chevauchement, la reprise des changements reçus
pendant une génération et la reprise après une erreur suivie d’une correction.

Aucun contrôle navigateur, installation réelle, lint Firefox ou CI distante
n’a été exécuté pour ce changement d’outillage. La surveillance ne recharge pas
l’extension dans un navigateur.

## Rétention des archives locales — 21 octobre 2026

Les 165 tests Node.js réussissent sous Node.js 24.10.0. Les nouveaux scénarios
vérifient la limite de trois versions, les paires Chrome/Firefox, le tri numérique
(dont `1.10.0` après `1.9.0` et une quatrième composante), la conservation de la
version générée même plus ancienne, l’idempotence et la préservation des fichiers
étrangers, dossiers, liens symboliques et empreintes. Une génération Firefox en
échec après le ZIP Chrome préserve toutes les anciennes archives et empreintes.
Le scénario complet de génération vérifie aussi la rétention et les SHA-256.

`npm run build`, `npm run package` et `git diff --check` réussissent. Les dossiers
chargeables et ZIP locaux `1.0.0` sont régénérés; les trois versions présentes
dans `dist/packages` sont conservées. Aucun contrôle navigateur, lint Firefox,
CI distante, changement de version ou publication effectué pour cette rétention.

## Hooks Git locaux — 21 octobre 2026

Les 170 tests Node.js réussissent sous Node.js 24.10.0, ainsi que `npm run build`,
`npm run package` et `git diff --check`. Les dossiers chargeables et ZIP `1.0.1`
sont régénérés; ce numéro était déjà présent dans les sources avant les hooks.

Les nouveaux tests utilisent des dépôts Git temporaires isolés : installation
et réinstallation, préservation d’une autre configuration locale ou globale,
refus d’un hook actif existant avant écriture du runtime, chemins avec espaces,
exécution sans Node dans le PATH et arguments Git exclus de la génération.
Ils vérifient aussi la copie d’un exécutable temporaire, dont `/tmp` quand le
dossier temporaire système est différent, l’avertissement après commit et
le blocage avant push lors d’un échec. Les hooks sont invoqués directement dans
ces dépôts; aucun commit ni push du dépôt de travail n’est effectué pour le test.
La copie utilise un petit exécutable injecté dans les tests; la validation réelle
du binaire Node est faite par l’installateur à son activation.

Activation effectuée dans le clone courant : `core.hooksPath` local vaut
`.githooks`. Le Node temporaire a été copié sous `tools/local-runtime/node`,
vérifié en `v24.10.0` et confirmé ignoré par Git. L’exécution réelle
`git hook run pre-push` réussit et régénère les ZIP `1.0.1` sans effectuer de
push. Aucun commit ni push n’a été créé pour cette activation.

Aucun essai navigateur, lint Firefox ou CI distante exécuté pour ces hooks.
L’installation est propre au clone et leur génération ne valide pas les tests
ni l’identité entre répertoire de travail et commit envoyé.
