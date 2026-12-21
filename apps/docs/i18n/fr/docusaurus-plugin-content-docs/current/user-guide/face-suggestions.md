---
title: "Vérifier les suggestions de visages"
description: "Trouvez plus de photos des personnes que vous avez nommées, et dites lesquels des noms suggérés sont les bons."
---

Si vous cliquez sur **Trouver plus de photos de ces personnes** dans la barre d’outils de la page Visages (**Trouver plus de photos** sur un téléphone), ou sur le bouton **Trouver** de la [page Bibliothèque](./library.md) (**Menu du compte > Bibliothèque**, sous **Visages et personnes**), le système regroupe les visages qui se ressemblent et suggère un nom pour chaque visage qui ressemble à une personne que vous avez nommée. Un groupe que personne ne connaît devient une personne sans nom, à laquelle vous pouvez donner un nom.

<Since version="1.5.0" /> Après des importations, vous n’avez plus à le faire : dès qu’au moins 20 nouveaux visages (et 2 % de tous vos visages) sont arrivés, LibrePhotos regroupe et s’entraîne tout seul, une demi-heure après votre dernière importation, au plus une fois par heure et pas dans les 15 minutes qui suivent le moment où vous nommez un visage (voir [Rechercher les visages similaires](./job-system.md#find-similar-faces)). Vos noms et vos étiquettes restent tels quels.

<Since version="1.5.0" /> Le regroupement ne remplace que ses propres groupes (« Personne sans nom 1 » et ainsi de suite). Une personne que vous avez nommée reste, même sans plus aucun visage : celle que vous avez créée à la main, ou dont vous avez déplacé tous les visages vers quelqu’un d’autre, garde son nom et sa [date de naissance](./albums.md#birth-date-and-age). Pour vous débarrasser d’une telle personne, supprimez-la depuis sa page.

La page Visages a quatre onglets : **Suggestions** (les correspondances produites par l’entraînement), **Pas encore reconnus** (les visages qui n’ont pas été associés, ou que vous avez rejetés), **Nommés** (les visages que vous avez déjà nommés) et **Supprimés** (les visages que vous avez supprimés, pour que vous puissiez les [restaurer](face-recognition.md#restore-deleted-faces)). Pour voir les recommandations, allez dans l’onglet **Suggestions**. Vous y voyez, pour chaque visage, la confiance de la correspondance. Par défaut, la page Visages n’affiche que les correspondances dont elle est sûre à au moins 70 %. Pour baisser ce seuil et faire apparaître des recommandations plus faibles, ouvrez **Filtrer** dans la barre d’outils et changez **Certitude minimale** (cela s’applique aux onglets Suggestions et Pas encore reconnus). Le même panneau permet de passer, sous **Afficher**, de **Tout le monde**, qui affiche aussi les groupes de visages qui se ressemblent et n’ont pas encore de nom, à **Personnes que vous avez nommées**.

<Since version="1.5.0" /> Une personne avec une [date de naissance](./albums.md#birth-date-and-age) n’est jamais suggérée pour un visage sur une photo prise plus d’un jour avant elle : l’entraînement suggère à la place la personne suivante la plus probable, ou personne. Les photos sans date ne sont pas filtrées, et vous pouvez toujours nommer n’importe quel visage à la main. Relancez l’entraînement après avoir défini une date de naissance pour mettre à jour les suggestions.

Chaque onglet indique combien de visages il contient. Survolez un onglet pour voir à combien de personnes appartiennent ces visages. Les nombres suivent les réglages **Trier** et **Filtrer**, donc ils correspondent toujours aux visages affichés.

<Since version="1.5.0" /> La page Visages laisse de côté les visages des photos que les listes de photos laissent de côté : les photos de la [corbeille](./trash.md), les photos masquées et les [photos manquantes](./missing-photos.md). Elles ne sont pas non plus comptées dans les onglets, et l’entraînement ne les utilise pas. Restaurer une photo depuis la corbeille ramène ses visages.

## Répondre pour plusieurs visages à la fois {#answer-many-faces-at-once}

<Since version="1.8.0" /> Dans l’onglet Suggestions, une personne qui a un nom affiche **Sélectionner les _N_** et **Confirmer les _N_** à côté du nom. Les deux prennent tous les visages du groupe, y compris ceux plus bas qui ne sont pas encore chargés : **Sélectionner les _N_** les sélectionne tous, et **Confirmer les _N_** les confirme tous comme cette personne. Au-delà de 100 visages, Confirmer tout demande d’abord. Pendant le chargement des visages, un indicateur tourne à côté de la case à cocher, ou sur le bouton vert. Un second clic sur le bouton vert ne fait rien. Un second clic sur la case à cocher arrête Tout sélectionner, tout comme toute modification de la sélection avant l’arrivée des visages. Un visage déjà en cours d’envoi, ou auquel vous avez répondu pendant le chargement des visages, est laissé de côté, si bien qu’aucun visage n’est traité deux fois. Sur un téléphone, ou dans un groupe replié, les boutons sont plus petits : une case à cocher et un bouton vert avec le nombre.

Cliquez sur un visage pour le sélectionner. Pour sélectionner tous les visages depuis le dernier sur lequel vous avez cliqué jusqu’à un autre, maintenez **Maj** enfoncée et cliquez sur l’autre visage. Un lecteur d’écran lit cette indication avec chaque visage. Tant que des visages sont sélectionnés, ils reçoivent une coche bleue et la barre d’outils affiche des boutons avec libellé :

- **_N_ sélectionné(s)** avec une croix efface la sélection.
- **Confirmer _N_** (vert) confirme chaque visage sélectionné comme la personne de son propre groupe. Avec des visages de plusieurs personnes sélectionnés, l’infobulle du bouton dit qui reçoit quels visages, par exemple « 5 comme Anna, 1 comme Peter », et chaque personne reçoit ses visages en une seule requête. Un visage sélectionné dont le groupe n’a pas de nom (comme « Personne sans nom 1 » ou « Pas encore reconnus ») n’est confirmé comme personne : il reste sélectionné, et la barre d’outils indique combien de visages sont dans ce cas.
- **Pas cette personne** envoie les visages sélectionnés vers « Pas encore reconnus ». Ce bouton n’existe pas dans l’onglet Pas encore reconnus, où les visages se trouvent déjà.
- **Indiquer qui c’est…** ouvre **Qui est-ce ?** pour les visages sélectionnés.
- **Supprimer** les supprime après votre confirmation.

Avec un seul visage sélectionné, les boutons posent la question pour ce visage : **Confirmer comme _nom_**, **Ce n’est pas _nom_**, et **Afficher la photo**.

Sur un téléphone ou dans une fenêtre étroite, les boutons de sélection se trouvent dans une barre en bas de l’écran, assez grands pour un pouce, et la barre indique aussi les visages de qui **Confirmer** confirme.

## Noms venant d’autres personnes {#names-from-others}

<Since version="1.10.0" /> Quand un autre utilisateur [partage ses noms](./sharing.md#sharing-names) avec vous, l’onglet **Suggestions** commence par les personnes qu’il connaît sur vos photos. Une carte demande par exemple **Gerda ?**, avec le nombre de vos visages concernés et de qui vient le nom. Ses nouveaux noms et vos nouvelles photos apparaissent ici d’eux-mêmes en une minute ou deux.

- **Oui** nomme tous les visages de la carte. Ils appartiennent alors à votre propre personne Gerda, comme tout visage que vous avez nommé vous-même.
- **Non** signifie que ces visages ne sont pas Gerda. Elle n’est plus suggérée pour eux, même après le prochain **Trouver plus de photos de ces personnes**.
- Cliquez sur le nom pour en écrire un autre d’abord, par exemple *Mamie* au lieu de *Gerda*.
- Pour répondre visage par visage, utilisez leurs ✓ et ✕, ou sélectionnez-les, comme pour les [autres suggestions](#act-on-one-face).

**Annuler** dans le message revient sur une réponse ; la carte redevient comme avant, avec le nom qu’elle demandait.

Si vous avez déjà quelqu’un de ce nom, LibrePhotos montre les deux visages et demande d’abord : **La même personne** ajoute les visages à votre personne, **Quelqu’un d’autre** vous laisse saisir un autre nom.

Vos propres suggestions passent en premier : un visage qui ressemble assez à une personne que vous avez nommée est suggéré comme cette personne. Pour ne plus recevoir de noms de quelqu’un, ouvrez **Partage** et cliquez sur **Arrêter** à côté de **Noms d’Anna**.

<Since version="1.10.0" /> L’[application mobile](./mobile/librephotos-mobile.md#people-and-faces) affiche les mêmes cartes en premier sous **Suggérés**.

## Parcourir les personnes {#browse-people}

<Since version="1.4.0" />

Chaque groupe commence par une ligne qui montre le visage de la personne, son nom et le nombre de ses visages. Le visage est la couverture de la page **Personnes** ; un regroupement comme « Personne sans nom 1 » affiche une simple icône de personne, puisque ce n’est encore personne. Cliquez sur la flèche à côté du visage pour replier la personne : elle se réduit à une seule vignette avec son visage, son nom et son nombre de visages, et les personnes repliées se placent côte à côte. **Réduire tous les groupes** dans le menu **⋯** (**Plus d’actions**) de la barre d’outils replie tous les groupes d’un coup, ce qui transforme l’onglet en grille de personnes. Une personne repliée ne charge aucun de ses visages en dehors de la couverture, donc une grande bibliothèque s’ouvre plus vite ainsi. Cliquez sur une vignette pour rouvrir les visages de cette personne. La page Visages se souvient des personnes que vous avez repliées, par onglet.

<Since version="1.8.0" /> Chaque groupe est sur sa propre carte, pour qu’on voie clairement à qui appartiennent les visages. Chaque carte commence par la même ligne de nom : le visage (ou l’icône de personne), le nom au-dessus du nombre de visages, et les boutons à droite. Un groupe dont les visages tiennent sur une ligne, et un groupe replié, forment une carte aussi large que ses visages, et ces cartes se placent côte à côte en lignes ; quand il ne manque presque rien à une ligne pour atteindre le bord droit, ses cartes se partagent le reste, si bien que les lignes finissent à égalité. Un groupe qui a plus de visages qu’une ligne n’en contient s’étale sur toute la largeur. Sur un téléphone, chaque ligne de cartes atteint le bord droit.

<Since version="1.8.0" /> Pendant que vous faites défiler un long groupe, sa ligne de nom reste en haut de la liste, avec **Tout sélectionner**, **Tout confirmer** et **⋮**, jusqu’à ce que la fin du groupe la repousse.

Le bouton **Trier** de la barre d’outils (une icône sur un téléphone) règle deux ordres. Sous **Trier par**, **Plus sûrs d’abord** ou **Plus anciens d’abord** trie les visages à l’intérieur de chaque groupe. Sous **Ordonner les personnes**, **A–Z** trie les personnes par nom et **Le plus de visages** place d’abord les personnes qui ont le plus de visages. « Pas encore reconnus » vient toujours en dernier. Le sélecteur de lettres à droite n’est affiché que dans l’ordre **A–Z**. <Since version="1.8.0" /> Il n’affiche un nom que pendant que vous le pointez ou le faites glisser ; pendant que vous faites simplement défiler, la ligne de nom en haut de la liste dit de qui sont les visages que vous regardez.

<Since version="1.8.0" /> **Plus récents d’abord** trie les visages selon la date de leur photo, la photo la plus récente en premier, pour que les visages des photos les plus récentes puissent être nommés avant les anciens ([#3000](https://github.com/LibrePhotos/librephotos/issues/3000)). Les photos sans date viennent en dernier.

<Since version="1.5.0" /> Le troisième ordre, **Visages similaires ensemble**, place côte à côte les groupes dont les visages se ressemblent. Il commence par le groupe qui a le plus de visages, puis prend toujours le groupe qui ressemble le plus au dernier, si bien que les regroupements d’une même personne (« Personne sans nom 14 », « Personne sans nom 87 ») finissent généralement à la suite dans l’onglet **Suggestions**, souvent juste après le nom de cette personne si elle est déjà nommée. Nommez-les en une seule passe, ou sélectionnez en une fois les visages de plusieurs groupes. Les groupes sans regroupement (par exemple des visages que seul l’entraînement a suggérés) viennent après les autres, par nom. Une bibliothèque de plus de 3 000 groupes garde l’ordre par nom dans cette vue.

<Since version="1.9.0" /> Quand deux de ces groupes, ou deux personnes que vous avez nommées, sont une seule personne, [Fusions suggérées](./albums.md#suggested-merges) sur la page **Personnes** liste ces paires de personnes avec leurs visages côte à côte, pour que vous puissiez les fusionner, ou dire qu’elles ne sont pas la même personne, au même endroit.

<Since version="1.4.0" /> Pour nommer un cercle de personnes à la fois, ouvrez **Filtrer** et choisissez un groupe sous **Groupes** (il indique **Toutes les personnes** tant que vous n’en choisissez pas) : les onglets **Nommés** et **Suggestions** n’affichent alors que les personnes de ce [groupe](./albums.md#groups-of-people), et les nombres des onglets suivent. **Gérer les groupes…** en dessous permet de renommer, supprimer et ajouter des groupes. L’onglet **Pas encore reconnus** n’a pas de personnes, donc le champ y est masqué.

## Agir sur un visage {#act-on-one-face}

<Since version="1.8.0" /> Vous pouvez examiner les visages un par un, sans les sélectionner d’abord. Pointez un visage, ou allez dessus avec la touche **Tab**, et ses boutons apparaissent :

- **✓** (en bas à droite, le vert) est **Confirmer comme _nom_** : il confirme le visage comme la personne de son groupe, en un clic. Il n’existe que dans l’onglet Suggestions, dans les groupes de personnes qui ont un nom : un regroupement comme « Personne sans nom 1 » ne nomme personne, donc il n’y a rien à confirmer.
- **✕** (en bas à droite, à côté du ✓, rouge quand vous le pointez) est **Ce n’est pas _nom_** : il renvoie un visage mal associé vers « Pas encore reconnus ». Dans un regroupement, il indique **Déplacer vers « Pas encore reconnus »**, et dans l’onglet Nommés, il reprend un nom.
- La loupe (en haut à droite) est **Afficher la photo** : elle ouvre la photo avec ce visage encadré, voir [Vérifier un visage sur sa photo](#check-a-face-on-its-photo).
- **⋮** (en haut à gauche) ouvre le menu du visage avec **Indiquer qui c’est…**, **Afficher la photo** et **Supprimer le visage**. Un clic droit sur le visage l’ouvre aussi.

Le visage que vous pointez reçoit un anneau bleu, et les bords du haut et du bas s’assombrissent un peu pour que les boutons ressortent ; le visage lui-même n’est pas assombri. Le ✓ et le ✕ sont un peu plus grands que la loupe et ⋮, puisque ce sont les plus utilisés. Après une courte pause, une infobulle sous le visage montre le degré de certitude de la suggestion et la date de la photo, sur une ligne, par exemple « 89 % de confiance · 4 mars 2019 » (elle ne s’ouvre au-dessus du visage que près du bas de la fenêtre), pour qu’elle ne cache jamais le nom du groupe.

Dans l’onglet Pas encore reconnus, le bouton d’étiquette (**Indiquer qui c’est…**) s’affiche dans le coin inférieur droit quand vous pointez un visage ou allez dessus avec la touche **Tab**, et toujours sur un écran tactile. Dans l’onglet Supprimés, un visage a **Restaurer le visage** et la loupe. Tant que des visages sont sélectionnés, un visage ne garde que la loupe : les boutons de la barre d’outils agissent sur la sélection. Le temps d’une vidéo reste dans le coin inférieur gauche pendant que les boutons sont affichés ; là où le temps les toucherait, comme à côté du ✓ et du ✕ d’une suggestion, il n’affiche alors que son **▶**.

Sur un téléphone ou une tablette, on ne pointe pas, donc les petits boutons ne sont pas dessinés : touchez un visage pour le sélectionner, et la barre en bas de l’écran pose la question pour lui (**Confirmer comme _nom_**, **Ce n’est pas _nom_**, **Afficher la photo**), avec des boutons assez grands pour un pouce. Un toucher qui fait défiler la page ne sélectionne rien.

### Touches sur un visage {#keys-on-a-face}

<Since version="1.8.0" /> Pendant qu’un visage a le focus du clavier :

| Touche | Action |
| --- | --- |
| `C` | Confirmer comme la personne suggérée |
| `X` | Pas cette personne |
| `Space` | Sélectionner ou désélectionner le visage (`Shift+Space` sélectionne jusqu’à lui) |
| `P` ou `Enter` | Afficher la photo |
| Touches fléchées | Aller au visage suivant dans cette direction |

Si le visage fait partie d’une sélection, `C` et `X` répondent pour toute la sélection. Après une réponse, le visage est estompé jusqu’à ce que le serveur l’ait, et `C` et `X` ne font rien dessus entre-temps ; le focus passe ensuite au visage suivant. Les boutons de sélection laissent aussi de côté un visage encore estompé. Les touches ne font rien pendant que vous tapez dans un champ, et la liste des raccourcis (`?`) les affiche aussi.

### Vérifier un visage sur sa photo {#check-a-face-on-its-photo}

<Since version="1.8.0" /> **Afficher la photo** ouvre la visionneuse de photos sur ce visage. Le reste de la photo est estompé et le visage a un anneau coloré, pour que vous voyiez de quel visage parle la question, aussi sur une photo avec plusieurs personnes ; l’anneau suit la photo quand vous zoomez. Le titre en haut dit dans quel groupe le visage se trouve et où, par exemple « Anna · 3 sur 17 » (un groupe sans nom s’appelle comme sur la page, « Personne sans nom 7 »). Une barre en bas pose la question pour ce visage précisément. Sa première ligne dit ce qu’elle demande et où vous en êtes, par exemple « Est-ce Anna ? · 3 sur 17 » (« Qui est-ce ? » pour un visage sans nom, « Est-ce vraiment Anna ? » dans l’onglet Nommés, « Rendre ce visage à Anna ? » dans l’onglet Supprimés). En dessous se trouvent le visage lui-même, avec le même anneau coloré que sur la photo, et les boutons : **Confirmer comme _nom_** et **Ce n’est pas _nom_** dans l’onglet Suggestions, **Ce n’est pas _nom_** dans l’onglet Nommés, **Indiquer qui c’est…** dans tous les onglets sauf Supprimés, et **Restaurer le visage** dans l’onglet Supprimés. `C` et `X` répondent aussi.

Après **Confirmer comme _nom_**, **Ce n’est pas _nom_** ou **Restaurer le visage**, la visionneuse reste ouverte et affiche le visage suivant : le suivant du même groupe, puis le premier visage du groupe suivant. Elle saute les visages encore en chargement et ceux auxquels vous avez déjà répondu, et après le dernier visage de la liste elle revient au plus proche avant. Quand il ne reste plus de visage à traiter, la visionneuse se ferme et le focus va sur le visage suivant de la page ; quand vous la fermez vous-même, le focus est sur le dernier visage qu’elle montrait. **Indiquer qui c’est…** ferme la visionneuse et ouvre la fenêtre de nommage. Le message avec **Annuler** s’affiche par-dessus la visionneuse.

Un visage trouvé dans une image ultérieure d’une vidéo s’ouvre avec la vidéo en pause à la seconde où le visage a été trouvé, estompée autour du visage comme une photo. Lancez la lecture et l’anneau s’efface quand la vidéo a avancé d’une seconde ; il revient quand vous retournez à cet instant. Un visage sur la première image d’une vidéo est marqué pendant la première seconde de la vidéo.

Les touches fléchées et les miniatures vont de visage en visage de la liste, pas de photo en photo, donc une photo avec deux visages dans la liste est affichée deux fois, chaque fois avec son propre visage encadré. Un visage auquel quelqu’un a répondu entre-temps, ou qui a quitté la liste, indique **Ce visage a déjà une réponse.** au lieu de proposer des réponses. Ouvrir la visionneuse depuis une sélection ne répond que pour le visage affiché et laisse le reste de la sélection tel quel.

Le cadre est dessiné sur les photos. Une vidéo affiche la barre sans cadre, parce que le visage peut être dans une image ultérieure ; les visages supprimés n’ont pas non plus de cadre. Sur un téléphone, la barre est masquée pendant que le panneau de détails couvre la photo.

### « Ce n’est pas _nom_ » est mémorisé {#not-name-is-remembered}

<Since version="1.5.0" /> Quand vous renvoyez un visage avec **Ce n’est pas _nom_** (ou **Pas cette personne** dans la barre d’outils, ou [**Retirer de cette personne**](./albums.md) sur les photos d’une personne), LibrePhotos mémorise que ce visage n’est pas cette personne. **Trouver plus de photos de ces personnes** ne la suggère plus jamais pour ce visage ; il peut suggérer quelqu’un d’autre, ou laisser le visage dans « Pas encore reconnus ». Le message après **Ce n’est pas _nom_** l’indique, par exemple « Anna ne sera plus suggérée pour ce visage ». Pour annuler, cliquez sur **Annuler** dans ce message, ou nommez vous-même le visage avec cette personne. Quand vous [fusionnez](./albums.md#merging-two-people) Anna avec une autre personne, le visage n’est pas non plus suggéré comme la personne fusionnée.

Un visage sur lequel vous avez agi s’estompe et quitte le groupe une fois la liste actualisée.

<Since version="1.4.0" /> Un visage dont la miniature est manquante (des visages d’anciennes versions, ou une miniature qui n’a pas pu être enregistrée) affiche une icône de personne grise à la place du visage. C’est un visage comme un autre : vous pouvez le sélectionner, le nommer, ouvrir sa photo avec **Afficher la photo** pour voir qui c’est, ou le supprimer. La prochaine analyse des visages (voir [Réanalyser les visages](face-recognition.md#re-scan-faces)) découpe de nouveau sa miniature à partir de la photo.

## Versions antérieures {#earlier-versions}

Comment les anciennes versions différaient, de la plus récente à la plus ancienne.

**Jusqu’à 1.7.0**

- [Répondre pour plusieurs visages à la fois](#answer-many-faces-at-once) : la coche du groupe ne confirmait que les visages chargés jusque-là, et la case à cocher n’avait pas de texte.
- [Parcourir les personnes](#browse-people) : un groupe affichait son premier visage comme image.
- [Parcourir les personnes](#browse-people) : les visages d’un groupe ouvert étaient disposés par deux, les petits groupes avaient leur nom et leur nombre sur deux lignes, et un groupe de cinq à dix visages prenait toujours toute la largeur.
- [Parcourir les personnes](#browse-people) : la ligne de nom défilait avec les premiers visages.
- [Parcourir les personnes](#browse-people) : le nom à côté du sélecteur pouvait se trouver au-dessus des visages d’une autre personne.
- [Parcourir les personnes](#browse-people) : **Plus anciens d’abord** s’appelait **Date** et était le seul ordre par date.
- [Agir sur un visage](#act-on-one-face) : le bouton d’étiquette de l’onglet Pas encore reconnus était toujours affiché.
- [Agir sur un visage](#act-on-one-face) : les boutons ✓ et ⋮ étaient toujours affichés sur un écran tactile, et un appui long ouvrait le menu.
- [Agir sur un visage](#act-on-one-face) : un visage avait un bouton de vérification de la personne, et **Ce n’est pas _nom_** était dans son menu.
- [Touches sur un visage](#keys-on-a-face) : `Enter` sélectionnait le visage.

**Jusqu’à 1.4.0**

- Chaque regroupement supprimait les personnes nommées qui n’avaient plus de visages, celles de tous les utilisateurs.
- La page Visages listait aussi les visages des photos de la corbeille, des photos masquées et des photos manquantes, si bien que les copies que vous aviez mises à la corbeille depuis un groupe de doublons avaient encore des visages à nommer.
- [« Ce n’est pas _nom_ » est mémorisé](#not-name-is-remembered) : l’entraînement suivant suggérait souvent de nouveau la personne que vous aviez rejetée.
