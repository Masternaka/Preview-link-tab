# Revue de code de Preview link tab

4 décembre 2026 · version locale 1.0.2 · diagnostic initial sur `40a3da4` (1.0.1)

**Bilan actuel** — La version locale 1.0.2 regroupe les correctifs des
17 constats. Elle comprend aussi le retrait de l’onglet Sites et du volet
Exceptions par site, la fermeture des paramètres avec Échap et le bouton
de modification des thèmes personnels.

**Validations de la version 1.0.2** — 199 tests Node.js réussis, builds et
empreintes des ZIP Chrome et Firefox vérifiés, lint Firefox avec deux
avertissements connus et aucune erreur. Les essais avec les ZIP décompressés
sous Chrome et Firefox valident l’aperçu, le retour du focus, les alternatives
en cas de refus d’iframe, le filtrage et l’annulation de la réinitialisation.
Les essais précédents confirment les paramètres depuis Chrome privé, la
résolution d’un conflit, le redimensionnement et la reprise du worker. Le
dernier audit local du verrouillage npm a signalé zéro vulnérabilité.
[Vérifications 1.0.2](docs/verifications.md#version-locale-102--4-décembre-2026) · [Recette Chrome](docs/verifications.md#mode-privé-conflits-et-reprise-du-worker-dans-chrome--4-décembre-2026)

## Suivi des correctifs

| ID | État dans la version locale 1.0.2 |
| --- | --- |
| S-01 | **Corrigé.** Les URL de navigation des iframes circulent par la messagerie de l’extension. L’interface affiche le domaine. [Messagerie](background.js#L122) |
| B-01 | **Corrigé.** L’origine de l’extension distingue Chrome et Firefox pour l’ouverture des paramètres privés. [Politique d’ouverture](background.js#L39) |
| B-02 | **Corrigé.** Une lecture en échec interrompt l’export et affiche un message qui permet de réessayer. [Export](popup.js#L877) |
| B-03 | **Corrigé.** Les déclencheurs attendent des réglages valides et un état de pause connu. [Test de démarrage](tests/javascript/interactions.test.js#L1480) |
| B-04 | **Corrigé.** Une ouverture compacte garde sa propre destination. Sa transition et sa réponse sont liées à l’aperçu qui l’a déclenchée. [Test de concurrence](tests/javascript/interactions.test.js#L1554) |
| B-05 | **Corrigé.** La lecture et l’import conservent la première règle effective pour chaque domaine. [Lecture des règles](settings.js#L388) |
| B-06 | **Corrigé.** La règle rapide vérifie la page source avant l’écriture et cible le domaine prévisualisé. L’ancienne commande de pause vérifie le domaine attendu. [Règle rapide](background.js#L475) · [Pause](background.js#L504) |
| B-07 | **Corrigé.** Une liste d’autorisation sans domaine valide ne donne aucune autorisation. L’import signale cet état et les règles explicites gardent leur priorité. [Filtrage](settings.js#L621) |
| B-08 | **Corrigé.** Les règles, listes, replis compacts et pauses reconnaissent les noms d’hôte avec un point final. Les anciennes clés de pause sont reprises. [Normalisation](settings.js#L351) · [Test de reprise](tests/javascript/background.test.js#L486) |
| B-09 | **Corrigé.** Échap est relayé de l’iframe au document principal de son onglet. La fermeture respecte le réglage et le contexte compact. [Relais](background.js#L128) |
| F-01 | **Corrigé.** Les deux boutons de fenêtre compacte respectent le réglage de fermeture après confirmation. [Boutons](content.js#L534) · [Ouverture compacte](content.js#L1246) |
| F-02 | **Corrigé.** L’iframe et la barre d’actions font partie du même dialogue accessible. [Dialogue](content.js#L287) |
| F-03 | **Corrigé.** La copie annonce son résultat et propose une copie manuelle dans une boîte de dialogue du navigateur en cas de refus. [Copie](content.js#L1174) |
| F-04 | **Corrigé.** Une confirmation présente les nombres de thèmes et de règles concernés et propose un export. Une modification concurrente demande une nouvelle confirmation. [Confirmation](popup.js#L388) |
| S-02 | **Corrigé.** Le verrouillage passe à `cross-spawn` 7.1.2, `fast-uri` 3.1.9 et `node-forge` 1.4.4. Le workflow audite le verrouillage avant installation et échoue dès la gravité modérée. [Verrouillage](tools/ci/package-lock.json#L1146) · [Audit en CI](.github/workflows/tests.yml#L50) |
| Q-01 | **Corrigé.** Les deux ZIP sont préparés et contrôlés avant leur mise en place. En cas d’erreur, le lot précédent est restauré. Après un arrêt brutal, la restauration reprend à la génération suivante. [Publication et restauration](scripts/package.js#L106) |
| P-01 | **Corrigé.** Le réducteur indexe les règles par domaine et sérialise le résultat du lot une seule fois. Les attentes de chaque opération portent sur la règle initiale. [Index](settings.js#L413) · [Réducteur](settings.js#L718) |

### Effet du retrait du volet « Exceptions par site »

La fenêtre principale présente **Utilisation**, **Apparence** et **Données**.
Le volet « Exceptions par site », son éditeur par domaine, la règle rapide
pour le site courant et le bouton de pause ont été retirés. La règle rapide
qui vise le **lien prévisualisé** reste dans le panneau intégré. Les règles
et listes déjà enregistrées restent actives et figurent dans les sauvegardes
JSON. Échap ferme la fenêtre des paramètres et annule d’abord la confirmation
de réinitialisation si elle est ouverte. Le bouton **Modifier ce thème** permet
de renommer un thème personnel et de modifier sa palette.
[Navigation actuelle](popup.html#L29) · [Règle rapide](content.js#L738) · [Guide d’utilisation](docs/utilisation.md#règles-par-domaine) · [Bibliothèque personnelle](docs/themes.md#bibliothèque-personnelle)

| Point | Portée après le retrait |
| --- | --- |
| B-05 | Le conflit dans l’éditeur principal est obsolète. La correction reste utile à la lecture et à l’import d’anciens réglages contenant des doublons. [Lecture des règles](settings.js#L388) |
| B-06 | Les commandes de site de la fenêtre principale ont disparu. Le worker vérifie encore la page source lors d’une règle rapide de l’aperçu et le domaine attendu pour une ancienne demande de pause. [Règle rapide](background.js#L475) · [Pause](background.js#L504) |
| B-07 et B-08 | Les corrections s’appliquent aux règles, listes et états de pause conservés. Le message pour une liste d’autorisation vide est affiché à l’import. [Filtrage](settings.js#L621) · [Import](popup.js#L923) |
| P-01 | L’éditeur retiré pouvait soumettre plusieurs modifications de règles ensemble. Aujourd’hui, l’aperçu modifie une règle à la fois et l’import remplace les réglages en une opération. L’index reste utilisable si un appelant transmet un lot. [Règle rapide](content.js#L761) · [Réducteur](settings.js#L718) |

Le diagnostic initial, ses statistiques et ses numéros de ligne historiques
décrivent le commit `40a3da4`. Le suivi ci-dessus décrit la copie de travail.
Les résultats figurent dans [Vérifications](docs/verifications.md).

## 1. Résumé du diagnostic initial

Preview link tab est une extension Manifest V3 pour Chrome/Chromium et Firefox sur ordinateur. Elle ouvre les liens sur action explicite, dans un aperçu intégré ou une fenêtre compacte. Le manifeste charge `settings.js`, `peek-icons.js` et `content.js` dans les pages HTTP(S). `background.js` gère les fenêtres, les commandes et les écritures. `popup.html`, `popup.js` et les feuilles CSS constituent l’interface des paramètres. Le build Node.js applique une variante de manifeste à Firefox. Le runtime est en JavaScript natif, sans framework ni dépendance npm embarquée. Playwright et `web-ext` sont verrouillés dans `tools/ci/`. Les scripts de génération d’icônes utilisent le shell macOS ou Python avec Pillow.

Les tests existants passent. Les défauts les plus importants touchent la confidentialité des URL d’iframes, les paramètres en navigation privée et le respect des préférences lors d’un échec ou d’un chargement en cours. **17 points** au total, dont **0 critique**, **4 élevés**, **11 moyens** et **2 faibles**.

### Les cinq priorités initiales

1. **S-01** — Garder les URL de navigation des iframes dans les canaux internes de l’extension.
2. **B-01** — Rétablir l’ouverture des paramètres depuis un onglet privé dans Chrome récent.
3. **B-02** — Interrompre l’export lorsque la lecture des réglages échoue.
4. **B-03** — Laisser le navigateur gérer les clics tant que les exclusions et la pause sont inconnues.
5. **B-04** — Empêcher une ouverture compacte de modifier ou de fermer un autre aperçu.

### Vérifications du diagnostic initial

Les tests et les commandes de génération ont été exécutés sur une copie temporaire des sources du commit, à partir d’un dépôt initialement propre.

| Contrôle | Résultat |
| --- | --- |
| `node --test` avec Node.js 24.10.0 | **177 réussis**, aucun échec ni saut. C’est la commande appelée par `npm test`. |
| `node scripts/build.js` et `node scripts/package.js` | Builds Chrome et Firefox réussis. Intégrité des deux ZIP vérifiée avec `unzip -tq`, empreintes vérifiées avec `shasum -a 256 -c`. |
| `web-ext lint --source-dir dist/firefox` | **0 erreur, 0 notice, 2 avertissements**. Le manifeste vise Firefox ordinateur 140, tandis que le contrôle Android signale la clé de déclaration des données avant Android 142 ([variante Firefox](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/manifests/firefox.json#L10)). L’affectation à `innerHTML` assemble un gabarit et des icônes internes ([content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L242), [peek-icons.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/peek-icons.js#L22)). Les libellés issus des liens sont affectés via `textContent` ([content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L566)). |
| `node tests/browser/check-browser.cjs` | Réussi sous Chrome 158 avec des API d’extension simulées. Le contrôle couvre notamment le refus d’iframe, la reprise de lecture, le redimensionnement, l’ouverture d’un onglet et l’annulation des suppressions. L’exécution autorisée hors bac à sable a permis le serveur local. |
| Vérifications ciblées avec les harnais Node existants | **11 scénarios** confirment les comportements décrits dans B-01 à B-09 et Q-01. L’ouverture compacte a été vérifiée dans deux scénarios indépendants. Les règles et la pause du mauvais onglet ont été vérifiées séparément. |
| `npm audit --prefix tools/ci --package-lock-only` | **3 paquets transitifs signalés** dans le fichier verrouillé. Leur portée figure dans S-02. |
| Recherche de secrets dans les fichiers suivis | Aucun motif reconnu de clé privée, de jeton GitHub ou de clé d’accès AWS. Le jeton de publication vient du contexte GitHub Actions ([release.yml](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/.github/workflows/release.yml#L39)). |

## 2. Tableau récapitulatif du diagnostic initial

| ID | Niveau | Type | Titre | Fichier concerné |
| --- | --- | --- | --- | --- |
| S-01 | 🟠 Élevé | Sécurité | Des URL d’iframes sont transmises à la page hôte | [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L41) |
| B-01 | 🟠 Élevé | Bug | Les paramètres privés prennent la mauvaise branche sous Chrome récent | [background.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/background.js#L39) |
| B-02 | 🟠 Élevé | Bug | Un export en erreur télécharge les réglages par défaut | [popup.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/popup.js#L968) |
| B-03 | 🟠 Élevé | Bug | Les exclusions et la pause restent inconnues au premier clic | [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L186) |
| B-04 | 🟡 Moyen | Bug | L’ouverture compacte peut modifier ou fermer un autre aperçu | [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L600) |
| B-05 | 🟡 Moyen | Bug | Les règles importées en double restent en conflit | [settings.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/settings.js#L375), [popup.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/popup.js#L320) |
| B-06 | 🟡 Moyen | Bug | Une règle ou une pause peut viser un contexte périmé | [background.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/background.js#L427) |
| S-02 | 🟡 Moyen | Sécurité | Trois dépendances de développement figurent dans des avis de sécurité | [tools/ci/package-lock.json](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/tools/ci/package-lock.json#L1146) |
| B-07 | 🟡 Moyen | Fonctionnement | Une liste d’autorisation vide autorise tous les domaines | [settings.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/settings.js#L568) |
| B-08 | 🟡 Moyen | Bug | Le point terminal du nom d’hôte invalide la correspondance | [settings.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/settings.js#L351) |
| B-09 | 🟡 Moyen | Bug | Échap est ignoré depuis une iframe de fenêtre compacte | [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L1568) |
| F-01 | 🟡 Moyen | Fonctionnement | L’option de fermeture après passage en fenêtre compacte est sans effet | [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L481) |
| F-02 | 🟡 Moyen | Fonctionnement | Les commandes principales sont hors du dialogue modal | [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L244) |
| P-01 | 🟡 Moyen | Performance | Une modification en lot reparcourt les règles pour chaque entrée | [settings.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/settings.js#L668) |
| Q-01 | 🟡 Moyen | Qualité | Une génération interrompue peut laisser des ZIP et des empreintes incohérents | [scripts/package.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/scripts/package.js#L44) |
| F-03 | 🟢 Faible | Fonctionnement | Un échec de copie du lien reste silencieux | [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L1076) |
| F-04 | 🟢 Faible | Fonctionnement | La réinitialisation efface les thèmes en un clic | [popup.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/popup.js#L572) |

## 3. Détail des constats initiaux

### 🔴 Critique

Aucun point classé critique.

### 🟠 Élevé

#### S-01 – Des URL d’iframes sont transmises à la page hôte

- **Type et confiance** — Sécurité · élevée sur le flux de données, analyse statique.
- **Emplacement** — [manifest.json](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/manifest.json#L12), [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L41), [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L110), [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L566).
- **Problème** — Le script injecté dans les documents enfants annonce l’URL complète à la fenêtre principale dès le démarrage et à `pageshow`. L’annonce précède la validation du contexte d’aperçu et concerne aussi les iframes ordinaires injectées. L’en-tête de l’aperçu inscrit également l’URL complète dans un attribut `title` du DOM partagé. [Documentation Chrome sur les échanges entre pages et scripts de contenu](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts#communication-with-the-embedding-page)
- **Impact** — Les scripts de la page hôte peuvent recevoir des URL de documents intégrés d’une autre origine, avec leurs paramètres et fragments. La portée dépasse les liens explicitement prévisualisés.
- **Correction suggérée** — Transmettre les navigations via la messagerie interne, avec une identité de frame vérifiée par le worker et associée à l’aperçu actif. Limiter le DOM partagé à un libellé d’hôte. Conserver l’URL complète dans l’état de l’extension pour les actions utilisateur.
- **Effort estimé** — Élevé.

#### B-01 – Les paramètres privés prennent la mauvaise branche sous Chrome récent

- **Type et confiance** — Bug · élevée sur le choix de branche, conséquence déduite de la documentation Chrome.
- **Emplacement** — [background.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/background.js#L36), [background.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/background.js#L65), [manifest.json](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/manifest.json#L21).
- **Problème** — La présence de `browser` sélectionne la politique privée Firefox. Chrome expose aussi cet espace de noms depuis la version 148. Avec les deux espaces de noms simulés, le worker demande une fenêtre privée contenant `popup.html`. Le mode partagé de Chrome, utilisé par ce manifeste, interdit le chargement d’une page de l’extension dans le document principal d’un onglet privé. [Espace de noms browser dans Chrome](https://developer.chrome.com/docs/extensions/develop/concepts/browser-namespace) · [Mode privé du manifeste Chrome](https://developer.chrome.com/docs/extensions/reference/manifest/incognito)
- **Impact** — Depuis un onglet privé, le clic sur l’icône risque de laisser les paramètres inaccessibles, y compris les commandes liées au site d’origine. Les réglages généraux restent accessibles depuis un onglet normal.
- **Correction suggérée** — Choisir la politique à partir de la variante de manifeste ou du chargement du worker. Couvrir Chrome avec les deux espaces de noms et conserver `sourceTabId` lors de l’ouverture des paramètres dans une fenêtre normale.
- **Effort estimé** — Faible.

#### B-02 – Un export en erreur télécharge les réglages par défaut

- **Type et confiance** — Bug · élevée, reproduit avec une erreur de lecture simulée.
- **Emplacement** — [popup.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/popup.js#L968), [settings.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/settings.js#L232).
- **Problème** — Le callback de lecture ignore `runtime.lastError`. Avec un résultat absent, le nettoyage reconstruit les valeurs par défaut. Le fichier est téléchargé et le statut affiche « Exporté ».
- **Impact** — Une personne qui compte sur ce fichier avant une réinstallation ou une réinitialisation peut perdre ses thèmes et règles en restaurant une sauvegarde trompeuse.
- **Correction suggérée** — Vérifier l’erreur et la présence d’un objet avant de lancer le téléchargement. Signaler l’échec et permettre un nouvel essai. Préciser dans l’interface que l’export porte sur les réglages enregistrés.
- **Effort estimé** — Faible.

#### B-03 – Les exclusions et la pause restent inconnues au premier clic

- **Type et confiance** — Bug · élevée, reproduit avec deux réponses retardées.
- **Emplacement** — [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L137), [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L186), [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L213), [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L594), [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L1474).
- **Problème** — Les écouteurs peuvent filtrer un lien pendant que les réglages et l’état de pause sont encore en cours de lecture. Les valeurs initiales permettent l’aperçu. Après un échec de lecture, les valeurs de secours peuvent encore autoriser une interception.
- **Impact** — Un clic peut être détourné vers un aperçu avant que le script sache que le site est en pause ou le lien exclu. Dans le scénario simulé, le même clic est laissé au navigateur une fois les réponses reçues.
- **Correction suggérée** — Introduire des états explicites de disponibilité pour les réglages et la pause. Tant que l’un manque, laisser les clics suivre leur comportement natif. Appliquer le même garde au menu contextuel et au raccourci.
- **Effort estimé** — Moyen.

### 🟡 Moyen

#### B-04 – L’ouverture compacte peut modifier ou fermer un autre aperçu

- **Type et confiance** — Bug · élevée, deux scénarios reproduits.
- **Emplacement** — [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L600), [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L1167), [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L1189).
- **Problème** — Le chemin compact remplace `STATE.currentUrl` même si un autre contenu reste affiché. Par ailleurs, une réponse retardée peut appeler `closePreview()` après l’ouverture d’un nouvel aperçu. Le minuteur de transition peut lui aussi référencer l’état courant au lieu de l’aperçu d’origine.
- **Impact** — Copier, actualiser ou ouvrir un nouvel onglet peut viser un autre lien que le contenu affiché. Un nouvel aperçu peut se fermer spontanément.
- **Correction suggérée** — Garder la destination compacte dans la requête et l’URL de l’aperçu dans son propre état. Associer transition et réponse à un identifiant d’ouverture. Distinguer un refus de création d’un échec d’enregistrement du contexte après création, afin d’éviter un onglet de secours en double.
- **Effort estimé** — Moyen.

#### B-05 – Les règles importées en double restent en conflit

- **Type et confiance** — Bug · élevée, import, modification et réapplication reproduits.
- **Emplacement** — [settings.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/settings.js#L297), [settings.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/settings.js#L375), [settings.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/settings.js#L636), [popup.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/popup.js#L320).
- **Problème** — L’import conserve plusieurs règles du même hôte. La fenêtre de paramètres prend la dernière dans une `Map`. Le moteur de règles et le worker utilisent la première. Le bouton de réapplication repart d’une référence qui conserve cette divergence.
- **Impact** — Une règle importée peut rester impossible à modifier avec « Sauvegarder » ou « Réappliquer ». Le format peut aussi afficher plusieurs entrées contradictoires.
- **Correction suggérée** — Dédupliquer les règles via une fonction commune à la lecture des anciens réglages et à l’import. Préserver la première règle pour maintenir le comportement effectif des données existantes.
- **Effort estimé** — Moyen.

#### B-06 – Une règle ou une pause peut viser un contexte périmé

- **Type et confiance** — Bug · élevée, reproduit dans le worker avec fermeture et navigation simulées.
- **Emplacement** — [popup.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/popup.js#L183), [popup.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/popup.js#L203), [background.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/background.js#L127), [background.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/background.js#L427).
- **Problème** — La règle rapide des paramètres envoie l’identifiant source mais le worker lit seulement l’URL mémorisée. La pause relit l’onglet sans comparer son hôte à celui présenté au moment du clic. Les notifications d’onglet côté interface peuvent arriver après le début de l’opération.
- **Impact** — Une règle peut s’enregistrer pour un onglet fermé et une pause peut être appliquée au domaine atteint entre-temps. Dans les deux cas, l’interface peut perdre le contexte qui permettrait d’expliquer ou de corriger la modification.
- **Correction suggérée** — Vérifier l’onglet et la destination attendue au moment du traitement dans la file. Distinguer la règle pour le site de départ, qui dépend de l’onglet, de la règle pour le lien prévisualisé.
- **Effort estimé** — Moyen.

#### S-02 – Trois dépendances de développement figurent dans des avis de sécurité

- **Type et confiance** — Sécurité · élevée sur les versions signalées, exposition effective de l’outillage non établie.
- **Emplacement** — [cross-spawn 7.0.6](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/tools/ci/package-lock.json#L1146), [fast-uri 3.1.8](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/tools/ci/package-lock.json#L1750), [node-forge 1.4.0](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/tools/ci/package-lock.json#L2728), [installation en CI](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/.github/workflows/tests.yml#L50).
- **Problème** — L’audit npm classe respectivement ces paquets critique, modéré et élevé. La note critique de `cross-spawn` concerne un scénario Windows. Le job fourni tourne sous Ubuntu et les archives sont assemblées via une liste explicite de fichiers applicatifs. [Avis cross-spawn](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) · [Avis fast-uri](https://github.com/fastify/fast-uri/security/advisories) · [Avis node-forge](https://github.com/advisories/GHSA-w73w-hhm4-q25p)
- **Impact** — Les installations locales de l’outillage et les jobs qui traitent des entrées de validation héritent des versions affectées. Le niveau moyen du rapport reflète ce périmètre.
- **Correction suggérée** — Actualiser le verrouillage via les dépendances parentes et relancer l’audit, le lint et le scénario Chromium. Ajouter un contrôle d’avis sur le verrouillage de CI.
- **Effort estimé** — Faible.

#### B-07 – Une liste d’autorisation vide autorise tous les domaines

- **Type et confiance** — Fonctionnement · élevée, comportement reproduit et libellé vérifié.
- **Emplacement** — [settings.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/settings.js#L568), [popup.html](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/popup.html#L759), [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L594).
- **Problème** — Une liste vide ou entièrement ignorée est traitée comme un filtrage désactivé, même lorsque « Autoriser uniquement ces domaines » est sélectionné.
- **Impact** — Effacer le dernier domaine ou saisir uniquement des entrées non interprétables étend l’aperçu à tous les domaines dépourvus de règle explicite.
- **Correction suggérée** — Faire correspondre une liste d’autorisation vide à zéro domaine autorisé par la liste. Afficher un état explicite et préserver la priorité déjà donnée aux règles par domaine.
- **Effort estimé** — Faible.

#### B-08 – Le point terminal du nom d’hôte invalide la correspondance

- **Type et confiance** — Bug · élevée, comparaison reproduite avec le parseur URL.
- **Emplacement** — [settings.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/settings.js#L351), [settings.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/settings.js#L407), [settings.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/settings.js#L568), [background.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/background.js#L392).
- **Problème** — Le point terminal est retiré lors de la saisie d’une règle et conservé côté URL visitée. Une règle pour un nom d’hôte sans point ne correspond donc pas à sa forme absolue avec point final. La clé de pause utilise également l’hôte brut.
- **Impact** — Les deux formes d’un même nom DNS peuvent recevoir des règles ou des états de pause différents. Une exclusion configurée peut être ignorée.
- **Correction suggérée** — Utiliser une normalisation identique pour les deux côtés de la comparaison et pour les clés de pause. Vérifier les règles exactes et héritées, ainsi que la reprise des clés de session existantes.
- **Effort estimé** — Faible.

#### B-09 – Échap est ignoré depuis une iframe de fenêtre compacte

- **Type et confiance** — Bug · élevée, relais et réception testés avec API simulées.
- **Emplacement** — [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L17), [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L1548), [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L1568).
- **Problème** — La frame relaie Échap. Le document principal accepte ce relais uniquement depuis l’iframe de son aperçu intégré. Une fenêtre compacte sans aperçu intégré n’a aucun émetteur accepté par ce filtre.
- **Impact** — « Fermer avec Échap » fonctionne depuis le document principal et devient inopérant quand une iframe a le focus.
- **Correction suggérée** — Router l’action par un canal interne de l’extension. Vérifier l’appartenance de la frame à la fenêtre compacte et préserver les contrôles de composition IME ainsi que la préférence Échap.
- **Effort estimé** — Moyen.

#### F-01 – L’option de fermeture après passage en fenêtre compacte est sans effet

- **Type et confiance** — Fonctionnement · élevée, tous les appels vérifiés.
- **Emplacement** — [popup.html](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/popup.html#L158), [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L411), [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L481), [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L1135).
- **Problème** — Les deux boutons de fenêtre compacte passent toujours `true`. La valeur par défaut de l’argument, qui lit le réglage, reste inutilisée par l’interface.
- **Impact** — Désactiver l’option ne permet pas de conserver l’aperçu lors du passage en fenêtre compacte.
- **Correction suggérée** — Lire la préférence dans les deux boutons et la couvrir dans les tests de transition. Conserver la fermeture immédiate de l’action « Nouvel onglet ».
- **Effort estimé** — Faible.

#### F-02 – Les commandes principales sont hors du dialogue modal

- **Type et confiance** — Fonctionnement · élevée sur la structure, exposition aux lecteurs d’écran à vérifier.
- **Emplacement** — [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L244), [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L430), [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L1594).
- **Problème** — Le dialogue `aria-modal` contient la page prévisualisée, tandis que les commandes « Fermer », « Nouvel onglet » et « Paramètres » sont dans un frère. Le piège de focus travaille sur le conteneur englobant, ce qui définit un autre périmètre que le dialogue annoncé.
- **Impact** — Une technologie d’assistance peut exclure les boutons du parcours modal alors qu’un parcours au clavier les atteint. La commande de fermeture explicite est concernée.
- **Correction suggérée** — Faire du conteneur commun le dialogue nommé et laisser la barre visuellement à côté du panneau. Valider le parcours depuis l’iframe et le retour du focus au lien.
- **Effort estimé** — Moyen.

#### P-01 – Une modification en lot reparcourt les règles pour chaque entrée

- **Type et confiance** — Performance · élevée, mesure locale du réducteur.
- **Emplacement** — [settings.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/settings.js#L394), [settings.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/settings.js#L636), [settings.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/settings.js#L668).
- **Problème** — Pour chaque mutation, le réducteur relit et trie les règles initiales pour résoudre le conflit, puis découpe et reconstruit la liste courante. La croissance est au moins quadratique lorsque le nombre de changements suit la taille de la liste.
- **Impact** — Sur le poste de revue, supprimer un lot simulé de 100 règles prend environ 42 ms dans le réducteur seul, contre 1,42 s pour 1 000 règles. Le worker sérialise les autres écritures pendant ce traitement. Ces mesures ponctuelles excluent le stockage et le rendu de l’éditeur.
- **Correction suggérée** — Indexer les règles une fois par mutation et sérialiser la liste finale en une seule passe. Réutiliser la représentation canonique proposée dans B-05.
- **Effort estimé** — Moyen.

#### Q-01 – Une génération interrompue peut laisser des ZIP et des empreintes incohérents

- **Type et confiance** — Qualité · élevée, échec d’écriture du second ZIP injecté.
- **Emplacement** — [scripts/package.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/scripts/package.js#L37), [scripts/package.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/scripts/package.js#L44).
- **Problème** — Chaque ZIP est copié à sa destination avant que le suivant soit prêt. `SHA256SUMS` est écrit après les deux copies. Si la deuxième copie échoue lors d’une régénération, le premier ZIP est déjà remplacé et l’ancienne empreinte reste publiée dans le dossier local.
- **Impact** — Les dernières archives valides peuvent devenir incohérentes après une interruption. Le job de publication vérifie les empreintes, ce qui limite le risque en CI.
- **Correction suggérée** — Préparer et valider les deux ZIP et leurs empreintes ensemble, puis promouvoir le lot complet avec restauration de l’ancien lot en cas d’échec.
- **Effort estimé** — Moyen.

### 🟢 Faible

#### F-03 – Un échec de copie du lien reste silencieux

- **Type et confiance** — Fonctionnement · élevée, branches vérifiées dans le code.
- **Emplacement** — [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L1076), [content.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L1527).
- **Problème** — L’action revient silencieusement si le presse-papiers est indisponible et ignore les refus d’écriture. Le raccourci consomme tout de même l’événement.
- **Impact** — Le clic semble sans effet et l’utilisateur peut coller une ancienne valeur.
- **Correction suggérée** — Signaler l’échec via un statut accessible et proposer un champ contenant l’URL sélectionnable si l’écriture est indisponible.
- **Effort estimé** — Faible.

#### F-04 – La réinitialisation efface les thèmes en un clic

- **Type et confiance** — Fonctionnement · élevée, parcours vérifié dans le code.
- **Emplacement** — [popup.html](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/popup.html#L886), [popup.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/popup.js#L572), [settings.js](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/settings.js#L644).
- **Problème** — Le texte annonce l’effacement de la bibliothèque. Le bouton transmet immédiatement un remplacement complet des préférences, avec une liste de thèmes vide.
- **Impact** — Un clic involontaire peut effacer des palettes personnalisées. La récupération dépend d’un export antérieur.
- **Correction suggérée** — Demander une confirmation qui indique le nombre de thèmes et de règles concernés. Proposer une exportation préalable à partir de cette confirmation.
- **Effort estimé** — Faible.

## 4. Points positifs

- Le périmètre du build est explicite et les deux navigateurs utilisent les mêmes sources. Les ZIP sont produits à partir d’une zone propre et la CI vérifie leurs empreintes. [Build](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/scripts/build.js#L5) · [Publication](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/.github/workflows/release.yml#L77)
- Les réglages ont une validation centrale et les mutations ordinaires sont sérialisées avec contrôle de conflit. Le panneau intégré conserve ses brouillons et leur référence lors des réponses retardées. [Validation](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/settings.js#L232) · [File des mutations](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/background.js#L407) · [Brouillon intégré](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L1333)
- La reprise de lecture est bornée à 100 entrées par partition et expire après 24 heures. Le worker sépare les positions normales et privées. [Stockage de session](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/background.js#L464)
- Le délai de chargement propose des alternatives et une confirmation tardive rétablit l’aperçu. Le scénario Chromium exerce aussi un vrai refus `X-Frame-Options`. [Délai](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L727) · [Contrôle navigateur](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/tests/browser/check-browser.cjs#L21)
- L’action « Nouvel onglet » ferme l’aperçu immédiatement, même si le worker tarde à répondre. [Action](https://github.com/Masternaka/Preview-link-tab/blob/40a3da4c63ee5db642e65c3247abea5d5be3cd9d/content.js#L1111)

## 5. Plan d’action restant

1. Compléter les essais avec les extensions chargées, notamment le parcours au lecteur d’écran et la fermeture d’une fenêtre compacte privée. [Plan de vérification](docs/verifications.md#essais-avec-lextension-réellement-chargée)
2. Vérifier l’audit du verrouillage et la génération des archives lors d’une exécution GitHub Actions. [Distribution](docs/distribution.md)
3. Préparer des tests relançables avec l’extension chargée, en commençant par le conflit entre deux fenêtres de paramètres et la reprise du worker. Ces parcours ont été vérifiés avec des profils temporaires. [Recette Chrome](docs/verifications.md#mode-privé-conflits-et-reprise-du-worker-dans-chrome--4-décembre-2026)

### Limites de la revue

Le worker, les scripts des pages, les paramètres, les styles, les manifestes et les scripts de génération et de validation ont été examinés. Les PNG ont été vérifiés comme ressources référencées et empaquetées. La recette couvre des installations temporaires dans Chrome et Firefox. Les générateurs d’icônes, Helium, les lecteurs d’écran, la signature et la publication distante restent hors du périmètre validé. L’audit npm couvre le verrouillage présenté au registre au moment du contrôle. Les sources des dépendances transitives et l’historique Git des secrets sont hors de ce contrôle.

Les constats C1 et C2 de la revue du 6 novembre ont été revus dans le code courant. La gestion du brouillon intégré et la suppression du secours dans le stockage du site sont présentes. [Revue précédente](docs/revue-code-2026-11-06.md)
