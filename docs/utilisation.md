# Guide d’utilisation

## Utilisation

- **Échap** ferme l'aperçu (si **Fermer avec Échap** est activé).
- L'épinglage empêche un clic extérieur de fermer l'aperçu ; Échap le ferme
  toujours lorsque **Fermer avec Échap** est activé.
- Boutons de la barre d'outils : paramètres de l’aperçu (roue dentée), précédent/suivant, actualiser,
  copier l'URL, épingler, fenêtre compacte, nouvel onglet, fermer.
- La page prévisualisée et la barre d’actions appartiennent au même dialogue.
  Tab passe de la page intégrée aux commandes. Fermer rend le focus à l’élément
  qui l’avait avant l’ouverture.
- Tant que l’aperçu intégré est ouvert, le défilement est réservé à son contenu.
  La page principale reste bloquée, même si le curseur est en dehors de l’aperçu
  ou si celui-ci est épinglé. À sa fermeture, la page principale retrouve son
  défilement normal en conservant sa position.
- Les fenêtres compactes n’ajoutent aucune barre d’outils dans la page. Utiliser
  les commandes du navigateur pour fermer la fenêtre et l’icône de l’extension
  pour les paramètres. Échap ferme aussi la fenêtre si **Fermer avec Échap** est
  activé, y compris quand le focus est dans une iframe où l’extension peut
  s’exécuter. Un lien passant par `news.google.com` (Google Actualités) utilise ce
  mode si le repli compact automatique est activé, comme les autres
  sous-domaines Google. La barre complète ci-dessus appartient à l’aperçu intégré.
- Faire glisser l’en-tête pour déplacer l’aperçu ; sa position est mémorisée.
  Les bords et les coins permettent de le redimensionner en restant dans la
  zone visible. Ces gestes passent la position en mode personnalisé ; choisir
  une position prédéfinie dans les réglages pour retrouver un placement automatique.
  Le mode plein écran conserve sa taille et sa position fixes.
- **Alt + Shift + P** prévisualise le dernier lien survolé.
- Clic droit sur un lien → **Preview with Preview link tab**.

L’extension active ces déclencheurs quand les préférences et l’état de pause
du site sont chargés. Pendant leur lecture, les clics conservent le comportement
du navigateur. Si cette lecture échoue, recharger la page pour réessayer.

Le raccourci global se modifie dans `chrome://extensions/shortcuts` sur Chromium,
ou dans `about:addons` → menu engrenage → **Gérer les raccourcis des extensions**
sur Firefox. Tant qu'un
aperçu est ouvert, les touches `R`, `O`, `C`, `P` et les flèches gauche/droite
respectivement actualisent, ouvrent dans un onglet, copient, épinglent et
parcourent l'historique de l'aperçu.
Ces raccourcis d'action sont ignorés dans les champs de saisie et les éditeurs
de texte enrichi. Pendant une composition de texte (IME), Échap est également
ignoré pour permettre d'annuler la composition sans fermer l'aperçu.
Lorsque la page intégrée a le focus, seul Échap est relayé vers l'aperçu.

**Copier l’URL** affiche le résultat de la copie dans l’aperçu. En cas de
refus du presse-papiers, **Copier manuellement** ouvre une boîte de dialogue
contenant l’adresse à sélectionner. Si le navigateur ne l’affiche pas, ouvrir
le lien avec **Nouvel onglet** permet de copier l’adresse depuis la barre du
navigateur. [Boîtes de dialogue du navigateur](https://developer.mozilla.org/en-US/docs/Web/API/Window/prompt)

Cliquer sur l’icône de l’extension ouvre une fenêtre de paramètres centrée sur
la fenêtre du navigateur. Sa taille cible est de 1040 × 760 pixels, adaptée à
l’espace disponible. Elle est redimensionnable et reste ouverte quand on revient
à une page web. Un nouveau clic depuis le même onglet ramène la fenêtre existante
au premier plan sans perdre les modifications en cours.
Appuyer sur **Échap** ferme cette fenêtre. Pour conserver les modifications en
cours, cliquer sur **Sauvegarder** avant de la fermer.
Depuis un onglet privé, Firefox ouvre les paramètres dans le même contexte.
Chrome les ouvre dans une fenêtre normale liée à l’onglet d’origine.

La roue dentée de l’aperçu intégré enregistre ses réglages automatiquement.
Si le même réglage change ailleurs pendant une modification, l’aperçu conserve
la saisie et propose **Enregistrer mes modifications** ou **Abandonner les
modifications** pour revenir aux valeurs enregistrées. En cas d’échec, choisir
**Réessayer**. Les modifications en attente sont conservées dans la page
ouverte et sont perdues si elle est rechargée.

Les paramètres sont regroupés en trois rubriques, **Utilisation**, **Apparence**
et **Données**. Le bouton de sauvegarde reste toujours visible. **Annuler les
modifications** rétablit les derniers réglages sauvegardés et actualise la miniature. Les
options détaillées se déplient au besoin. Les réglages disponibles comprennent :
mode d'ouverture (intégré ou fenêtre compacte), taille, position,
thème, animation, cadre, ombre, déclencheur au clic, clic
molette, fermeture au clic extérieur ou avec Échap, arrière-plan (assombrissement
ou flou, intensité réglable) et fermeture après ouverture externe.

Sans position enregistrée, l’aperçu et la fenêtre compacte s’ouvrent au **centre**. Les positions déjà enregistrées ou importées sont conservées.

La taille par défaut **75 % du navigateur** suit 75 % de sa largeur et de sa
hauteur : la zone de page pour l’aperçu intégré et la fenêtre source pour la
fenêtre compacte. Les marges disponibles peuvent réduire ces dimensions. Les
formats Petite, Moyenne, Grande, Plein écran et Personnalisée restent disponibles;
les tailles déjà enregistrées sont conservées. Ce réglage ne modifie pas la taille
de la fenêtre de paramètres.

Les thèmes disponibles sont **Catppuccin, Nordic, Nord, Gruvbox, Tokyo Night,
Dracula et Everforest**, avec Catppuccin Mocha par défaut. Le choix
**Personnalisé** permet aussi de définir ses couleurs manuellement. Les variantes et les
sources des palettes sont détaillées dans [Thèmes](themes.md).

La vue partagée a été retirée de l’extension. Les anciens réglages et règles
qui utilisaient ce mode sont repris en **Aperçu intégré** lors de leur lecture
ou d’un import, en conservant les autres préférences.

## Règles par domaine

Dans l’aperçu, ouvrir **Paramètres → Comportement → Toujours ouvrir ce site en…**
pour mémoriser un mode pour le domaine du lien affiché. Choisir **Réglage
général / règle héritée** et mémoriser supprime la règle exacte. Une règle de
domaine parent peut encore s’appliquer. Le domaine le plus précis est prioritaire.
Au moment de l’écriture, l’onglet d’origine doit toujours afficher la page
depuis laquelle vous avez demandé l’enregistrement.

Les anciennes règles et listes de filtrage restent actives et sont incluses
dans l’export JSON de la rubrique **Données**. Ce fichier permet de les modifier
puis de les réimporter. L’import remplace l’ensemble des préférences.
En mode liste d’autorisation (`domainListMode: "whitelist"`), la liste
autorise les domaines qu’elle contient et leurs sous-domaines. Les règles
explicites restent prioritaires. Si la liste ne contient aucun domaine valide,
l’import le signale et seules les règles explicites d’autorisation permettent
un aperçu.
Si plusieurs règles désignent le même domaine, seule la première s’applique
et figure dans le prochain export. Une règle distincte pour un sous-domaine
conserve sa priorité.
Les variantes `exemple.com` et `exemple.com.` partagent les mêmes règles,
listes, choix de repli compact et états de pause par contexte de navigation.
L’export lit les préférences enregistrées. Si cette lecture échoue, la fenêtre
affiche un message et permet de relancer l’export.

Dans **Données**, **Réinitialiser les réglages** ouvre une confirmation avec
le nombre de thèmes personnels et de règles par domaine qui seront effacés.
Vous pouvez **Exporter les réglages** depuis cette confirmation, **Annuler**
ou **Confirmer la réinitialisation**. Échap annule la confirmation et garde
la fenêtre de paramètres ouverte. Si les préférences enregistrées ont changé
entre-temps, la fenêtre vous invite à revoir la confirmation.

## Apparence et thèmes personnels

Dans **Apparence**, les réglages défilent à gauche et la miniature reste visible
à droite, avec le bouton Sauvegarder toujours accessible en bas. La miniature
reste au-dessus des réglages si la fenêtre est étroite, sans défiler avec eux. Elle
montre immédiatement les couleurs, dimensions, position, cadre, ombre et
arrière-plan. Changer l’animation ou sa vitesse rejoue
automatiquement la miniature. **Rejouer l’animation** permet aussi d’essayer
la transition choisie ; aucune page externe n’est chargée par cet exemple.
Les glissements déplacent le panneau horizontalement ou verticalement, le zoom
agrandit le panneau, le rebond dépasse brièvement sa taille finale, le fondu agit
sur l’opacité et le flou fait progressivement apparaître une image nette.
La préférence système de réduction des animations désactive ces effets.

Les cadres proposent **Arrondi, Carré, Verre dépoli, Contour accent, Arrondi
généreux, Sans bordure et Double contour**. Le verre et l’arrondi généreux ajoutent
une marge visible autour du contenu ; les contours suivent la couleur d’accent.

Les ombres proposent **Selon le thème, Aucune, Légère, Moyenne, Forte, Flottante,
Halo diffus, Décalage net et Lueur accent**. Le halo entoure le panneau, le
décalage net dessine une ombre sans flou et la lueur reprend la couleur d’accent.
Le choix d’ombre reste prioritaire lors d’un changement de thème. La miniature
et l’aperçu partagent les mêmes styles de cadre et d’ombre.

**Copier vers Personnalisé** reprend les couleurs du thème sélectionné. Modifier
les champs, saisir un nom puis cliquer **Enregistrer ce thème** ajoute une entrée
à **Mes thèmes**, disponible dans tous les sélecteurs. Un nom déjà présent
remplace sa palette. Pour mettre à jour un thème personnel, le sélectionner
puis ouvrir **Mes thèmes → Modifier ce thème**. Modifier le nom ou les couleurs
et cliquer sur **Enregistrer les modifications**. **Annuler la modification**
restaure la dernière palette enregistrée. La bibliothèque accepte jusqu’à
50 thèmes. **Supprimer ce
thème** retire l’entrée tout en gardant ses couleurs dans Personnalisé.
L’enregistrement d’un thème sauvegarde sa palette immédiatement ; les autres
réglages modifiés restent à sauvegarder avec le bouton principal.

Les exports JSON incluent la bibliothèque. L’import accepte uniquement un objet
contenant des réglages reconnus, ignore les clés inconnues et limite le fichier
à 1 Mo. Un fichier invalide ou illisible ne remplace pas les préférences.

## Limites

Certains sites bloquent l'intégration dans un aperçu (`X-Frame-Options` / CSP).
Utiliser alors la fenêtre compacte ou un nouvel onglet.
L'aperçu attend la confirmation du script de l'extension présent dans la page
intégrée. Sans confirmation sous 12 secondes, il propose ces alternatives ; cela
peut aussi arriver avec une page lente ou lorsque le script ne peut pas s'exécuter.

## Reprise de lecture et actions annulables

Dans un aperçu intégré, la position de défilement est mémorisée pour retrouver
sa lecture en rouvrant exactement la même URL. Les positions restent dans le
stockage de session de l’extension : au maximum 100 pages par contexte
(normal ou privé), pendant 24 heures au plus et jusqu’à la fermeture du
navigateur. Elles ne sont pas exportées avec les réglages. Si le stockage de
session n’est pas disponible, la mémoire temporaire du script d’arrière-plan
est utilisée. Aucun stockage du site n’est utilisé.

La reprise nécessite que le script de l’extension puisse s’exécuter dans la page.
Elle vise le défilement principal, pas les zones défilantes internes d’un site.
La restauration attend brièvement le contenu dynamique et s’arrête dès une
interaction pour laisser la main à l’utilisateur. Les changements d’URL des
applications web sont également suivis pendant l’aperçu.

Après la suppression d’un thème personnel, **Annuler la suppression** reste
disponible pendant 10 secondes. La restauration est enregistrée immédiatement
et préserve tout nouveau thème de même identité.

**Nouvel onglet** ferme immédiatement l’aperçu au clic, même s’il est épinglé,
avant de demander l’ouverture de l’onglet. La fermeture ne dépend ni d’une
animation ni d’une réponse du navigateur ; cela évite de laisser l’aperçu
ouvert dans l’onglet source lors d’un changement de focus, notamment sur Helium.
En cas d’échec d’ouverture signalé, un message invite à réouvrir le lien.

Le réglage **Fermer après passage en fenêtre compacte** s’applique au bouton
de la barre et au bouton proposé quand le chargement ne peut pas être confirmé.
Désactivé par défaut, il laisse l’aperçu ouvert. Activé, il ferme l’aperçu
d’origine après confirmation de l’ouverture. Si la création de la fenêtre
est refusée, l’extension essaie un nouvel onglet dans la fenêtre source et
applique le même réglage. Si la réponse manque, elle signale l’incertitude
et conserve l’aperçu.

En l’absence de confirmation de chargement sous 12 secondes, l’aperçu propose
**Réessayer**, **Fenêtre compacte** et **Nouvel onglet**. Une confirmation tardive
rétablit automatiquement la page. Le message ne prétend pas distinguer un site
qui refuse l’intégration d’une page simplement lente.
