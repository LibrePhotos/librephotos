---
title: "Partage"
description: "Partagez des photos, des albums, des personnes ou toute votre bibliothèque avec d’autres utilisateurs de votre LibrePhotos."
sidebar_position: 6
---

LibrePhotos offre plusieurs façons de partager vos photos et vos albums : avec d’autres utilisateurs de votre instance, ou publiquement avec n’importe qui via un lien. Cette page concerne les personnes qui ont un compte sur votre LibrePhotos ; pour tous les autres, voir [Liens publics](public-links.md).

## La page Partage {#the-sharing-page}

La page **Partage** (**Partage** dans la barre latérale, ou l’onglet **Partage** en bas de l’écran sur un téléphone) est votre point central pour tout ce qui concerne le partage. Elle donne un aperçu de :

- **Votre bibliothèque** : avec qui vous partagez toute votre bibliothèque, et ce que chacun voit ([Partager toute votre bibliothèque](#sharing-your-whole-library))
- **Bibliothèques partagées avec vous** : les bibliothèques que d’autres utilisateurs partagent avec vous. Cette ligne n’apparaît que lorsque quelqu’un le fait.
- **Noms** : <Since version="1.10.0" /> qui reçoit vos noms de visages, et **Noms de** quelqu’un qui partage les siens avec vous ([Partager des noms](#sharing-names))
- **Photos publiques** : les autres utilisateurs de votre instance qui ont rendu leur profil public
- **Partagé avec vous** : les photos et les albums que d’autres ont partagés avec vous
- **Vous partagez** : les photos et les albums que vous avez partagés avec d’autres
- **Liens publics** : les albums et les photos que vous avez partagés publiquement par lien. Une carte d’album indique le titre de l’album et son nombre de photos ; une carte de photo indique **Lien de partage** et quand vous avez créé le lien, ou **Photo publique** et le jour où la photo a été prise.

### Pourquoi ne vois-je pas Partage ? {#when-sharing-shows}

<Since version="1.9.0" /> Avec l’application Windows ou Mac, LibrePhotos ne s’ouvre d’abord que sur votre ordinateur, donc personne ne pourrait voir ce que vous partagez. **Partage** et les boutons de partage s’affichent dès que l’une de ces conditions est remplie :

- LibrePhotos est [ouvert aux autres appareils](./other-devices.md).
- Il y a [un autre compte](./managing-users.md).
- Quelque chose à vous est public, par exemple un lien que vous avez créé plus tôt.

D’ici là, une photo ouverte affiche **Télécharger la photo** à la place de **Partager le lien** qui viendra plus tard. Sur un serveur, par exemple avec Docker, le partage s’affiche toujours.

## Partager des albums avec des utilisateurs {#sharing-albums-with-users}

Vous pouvez partager n’importe quel album d’utilisateur avec d’autres utilisateurs de votre instance LibrePhotos :

1. Allez à l’album que vous voulez partager
2. Ouvrez le menu **⋮** (**Actions sur l’album**) à droite de l’en-tête de l’album et choisissez **Partager**
3. Cherchez des utilisateurs et choisissez un rôle pour chacun : **Aucun accès**, **Peut voir** ou **Peut ajouter des photos**

Vous pouvez aussi ouvrir la même boîte de dialogue depuis l’action de partage sur la carte de l’album sous **Albums**, ou, pendant la sélection de photos, depuis le **menu à trois points** (⋮) de la barre de sélection sous **Actions sur l’album**.

Les albums partagés apparaissent dans l’espace de partage du destinataire : il ouvre **Partage**, clique sur la tuile **Partagé avec vous**, puis sur l’onglet **Albums** (la page s’intitule *Albums partagés par d’autres*).

<Since version="1.8.0" /> Deux modifications simultanées du même album sont toutes deux conservées : désactiver **Localisation** sous **Ce que voient les membres** pendant qu’un autre onglet renomme l’album, le partage ou y ajoute beaucoup de photos la laisse désactivée, et un album que vous supprimez entre-temps reste supprimé.

## Albums auxquels d’autres peuvent ajouter {#albums-others-can-add-to}

<Since version="1.5.0" />

Un utilisateur à qui vous donnez **Peut ajouter des photos** devient contributeur : il ajoute des photos de sa propre bibliothèque à votre album, par exemple quand vous photographiez tous les deux le chien. Ses photos restent à lui. L’album ne fait que les lier, donc rien n’est copié ni déplacé, et retirer une photo de l’album ne la supprime jamais.

**Ajouter des photos.** Un contributeur sélectionne des photos n’importe où dans sa bibliothèque, ouvre le menu **+** et choisit **Album**. Sous **Partagé avec vous, vous pouvez ajouter**, il choisit votre album. L’étape suivante indique qui verra les photos et ce qu’il en verra (voir ci-dessous), et **Ajouter à** les ajoute. Les photos masquées ne peuvent pas être ajoutées, et personne n’ajoute de photos tant que l’album est [verrouillé](./albums.md).

**Ce que chacun peut faire**

| | Propriétaire | Peut ajouter des photos | Peut voir |
|---|---|---|---|
| Voir l’album et ses photos | ✓ | ✓ | ✓ |
| Ajouter ses propres photos | ✓ | ✓ | |
| Retirer des photos de l’album | n’importe quelle photo | seulement les photos qu’il a ajoutées | |
| Renommer, définir la couverture, verrouiller, supprimer l’album | ✓ | | |
| Le partager avec d’autres, changer les rôles, lien public | ✓ | | |

Sur la page de l’album, un contributeur clique sur **Sélectionner**, sélectionne les photos qu’il a ajoutées et choisit **Retirer de l’album**. Une photo ajoutée par quelqu’un d’autre indique pourquoi elle ne peut pas être retirée.

**Quitter et rôles.** Quand un contributeur quitte l’album, ou que vous le passez à **Peut voir** ou **Aucun accès**, les photos qu’il a ajoutées quittent aussitôt l’album. Elles restent dans sa bibliothèque. La boîte de dialogue de partage demande d’abord confirmation et indique combien de photos partent.

### Ce que les membres voient de chaque photo {#what-members-see-of-each-photo}

Les membres voient toujours les photos et leurs dates. Chacun de ces détails ne s’affiche que lorsque **les deux** parties l’autorisent :

- **Localisation**, **Noms des personnes**, **Informations sur l’appareil**, **Légendes** et **Fichiers originaux**.
- Le propriétaire de l’album définit ce que les membres peuvent voir sous **Ce que voient les membres** dans la boîte de dialogue de partage. Tout est activé par défaut, donc vos propres photos apparaissent aux membres comme avant.
- Un contributeur définit ce que les autres voient des photos qu’il ajoute : à l’étape avant l’ajout, ou plus tard avec **Ce que les autres voient de mes photos** dans le **⋮** de l’album. Tout est désactivé tant qu’il ne l’active pas. Le tableau montre le choix de l’album, le sien et le résultat.
- Les noms des personnes sur les photos du propriétaire nécessitent aussi [Afficher les noms des personnes sur les photos que vous partagez](#what-the-users-you-share-with-see).

Certaines choses ne sont jamais partagées par un album : le nom et le dossier du fichier, les notes et les favoris, le fait que la photo soit masquée ou dans la corbeille, les autres albums de la photo et son historique de modifications. Une photo que son propriétaire masque ou place dans la corbeille disparaît de l’album pour tous les autres.

Sans **Fichiers originaux**, un membre qui télécharge une photo, ou lit une vidéo, obtient une copie en taille réelle sans les métadonnées du fichier au lieu de l’original, comme avec une [bibliothèque partagée](#sharing-your-whole-library) : l’original contient tout ce que l’appareil photo a enregistré, y compris l’endroit où il a été pris.

Les mêmes choix valent sous **Partagé avec vous** : les photos de l’album n’apparaissent sous les lieux de ses membres qu’avec **Localisation** activée, sous leurs objets qu’avec **Légendes** activées et sous leurs personnes qu’avec **Noms des personnes** activé, et chaque photo n’y montre que ce que l’album autorise. Une photo que le propriétaire a aussi partagée seule avec vous montre ce que montre ce partage.

Quand le propriétaire de la photo partage aussi toute sa bibliothèque avec vous, les choix de ce partage décident de ce que vous voyez de ses photos, y compris dans les albums.

### Commentaires et mentions J’aime {#comments-and-likes}

<Since version="1.5.0" />

Chaque personne d’un album partagé, son propriétaire compris, peut commenter ses photos et les aimer. Ouvrez une photo depuis la page de l’album et ouvrez le panneau de détails (**Afficher le panneau d’infos**, ou `i`) : sous **Commentaires** vous voyez les commentaires, le cœur et qui a aimé la photo, et une zone pour écrire. **Entrée** envoie, **Maj+Entrée** passe à la ligne.

- Les commentaires appartiennent à l’album, pas à la photo : la même photo dans un autre album a ses propres commentaires, que seules les personnes de cet album voient.
- Un commentaire est du texte brut, de 1000 caractères au maximum. Les liens et la mise en forme sont affichés tels que saisis.
- Vous modifiez et supprimez vos propres commentaires depuis leur **⋮**. Le propriétaire de l’album peut supprimer le commentaire de n’importe qui, et désactiver les commentaires et les mentions J’aime avec **Les membres peuvent commenter et aimer** dans la boîte de dialogue **Partager** de l’album. Tant qu’ils sont désactivés, les commentaires existants restent visibles et personne ne peut en ajouter.
- Quand une photo quitte l’album, ou qu’un contributeur part et emporte ses photos, les commentaires et les mentions J’aime sur ces photos sont supprimés. <Since version="1.8.0" /> Un commentaire ou une mention J’aime envoyé pendant que la photo part est refusé (« No such photo in this album »), et aimer deux fois la même photo en même temps, par exemple d’un double toucher, ne donne qu’une mention J’aime.
- Pour éviter qu’une personne inonde un album, chaque utilisateur peut publier au plus 30 commentaires ou mentions J’aime par minute.

### Où apparaissent les photos d’un contributeur {#where-a-contributors-photos-show}

Seulement dans l’album lui-même. Elles ne sont pas dans la chronologie, la recherche, les lieux ou les téléchargements du propriétaire de l’album, ni dans les lieux, objets et personnes de **Partagé avec vous** de qui que ce soit, et jamais sur le **lien public** de l’album, qui ne montre que les propres photos du propriétaire.

Un album ne contient que des photos que son propriétaire ou un contributeur actuel a ajoutées. Depuis la 1.5.0, les anciens liens d’un album vers des photos d’autres utilisateurs sont supprimés lors de la mise à niveau.

## Partager une personne {#sharing-a-person}

<Since version="1.5.0" />

Vous pouvez partager une de vos personnes, par exemple votre enfant avec les grands-parents, sans partager un album ni toute votre bibliothèque. Ouvrez la personne sous **Personnes**, ouvrez le menu **⋮** (**Actions sur la personne**) et choisissez **Partager…**. Activez chaque utilisateur qui doit voir les photos ; ils ne peuvent que regarder.

La reconnaissance faciale peut se tromper, et une mauvaise correspondance donnerait à quelqu’un une photo sans rapport avec la personne. Les personnes avec qui vous partagez ne voient donc une photo que lorsque **les deux** conditions suivantes sont vraies :

- **Vous avez attribué un visage** de la photo à la personne. Un visage que la reconnaissance faciale a seulement suggéré, ou un groupe de visages comme *Personne sans nom 12*, ne compte jamais. Seules les personnes que vous avez nommées peuvent être partagées.
- **Vous l’avez approuvée pour le partage.** Les photos que vous avez attribuées avant de partager la personne pour la première fois sont approuvées d’office : c’est ce que vous avez choisi de partager. Les photos que vous attribuez ensuite attendent, y compris quand vous désactivez puis réactivez un utilisateur. La page de la personne indique alors combien attendent ; **Vérifier** les montre, chacune cochée, et les cochées sont partagées quand vous confirmez. Une photo décochée est écartée définitivement.

Retirer l’attribution, masquer une photo ou la placer dans la corbeille la retire aussitôt de leur vue, et désactiver un utilisateur dans **Partager…** met fin à son accès à toutes les photos de la personne.

Ils voient chaque photo et sa date. Deux interrupteurs dans **Partager…** en ajoutent davantage, tous deux désactivés par défaut : **Lieu de prise de vue** et **Noms des autres personnes présentes sur ces photos**. Les informations sur l’appareil, les légendes et les fichiers originaux ne sont jamais partagés de cette façon (un téléchargement est une copie sans les métadonnées du fichier).

<Since version="1.8.0" /> Quand vous enregistrez **Partager…** pour la même personne dans deux onglets au même moment, c’est la liste enregistrée en dernier qui compte.

Les personnes avec qui vous partagez trouvent la personne sous **Partagé avec vous**, dans l’onglet **Personnes**, avec le nom de son propriétaire (*Mila, partagée par Anna*).

## Partager des photos avec des utilisateurs {#sharing-photos-with-users}

Vous pouvez partager des photos individuelles (ou une sélection de photos) avec d’autres utilisateurs :

1. Sélectionnez une ou plusieurs photos dans n’importe quelle vue
2. Cliquez sur le **menu à trois points** (⋮, **Actions sur les photos**) et choisissez **« Partager »**. Sur un grand écran, le bouton de partage de la barre de sélection fait la même chose.
3. Cherchez des utilisateurs et activez ou désactivez le partage pour chacun

Les photos partagées apparaissent dans l’espace de partage du destinataire, regroupées par personne qui les a partagées : il ouvre **Partage**, clique sur la tuile **Partagé avec vous**, puis sur l’onglet **Photos** (la page s’intitule *Photos partagées par d’autres*).

<Since version="1.8.0" /> Quand vous partagez puis arrêtez de partager les mêmes photos avec quelqu’un presque en même temps, par exemple avec deux clics rapides ou depuis deux onglets, le dernier changement l’emporte aussi sur son téléphone. Partager avec un utilisateur qui n’existe plus est refusé (« No such user »).

## Partager toute votre bibliothèque {#sharing-your-whole-library}

<Since version="1.5.0" />

Vous pouvez partager toute votre bibliothèque avec un autre utilisateur, en lecture seule. Il voit vos photos et vos vidéos au fur et à mesure que vous les ajoutez, sans que vous partagiez les albums ou les photos un par un. Rien ne bouge et rien n’est copié : les photos, leurs personnes, albums et modifications restent à vous, et vous pouvez arrêter à tout moment.

### Démarrer un partage {#starting-a-share}

1. Ouvrez **Partage**. La section **Votre bibliothèque** est tout en haut.
2. Cliquez sur **Partager ma bibliothèque**.
3. Sous **Avec**, choisissez l’utilisateur.
4. Sous **Ce qu’ils voient**, activez ce que vous voulez qu’ils voient. Tous les interrupteurs démarrent désactivés.
5. Cliquez sur **Partager avec Ben** (avec son nom).

### Ce qu’ils voient {#what-they-see}

| | Ils le voient |
|---|---|
| Les photos et les vidéos, et leurs dates | Toujours |
| **Localisation** : position GPS, noms de lieux, la carte et Lieux | Seulement avec l’interrupteur activé |
| **Noms des personnes** : les cadres des visages et les noms des personnes que vous avez nommées | Seulement avec l’interrupteur activé. Les visages que vous n’avez pas nommés et les groupes de visages comme *Personne sans nom 12* ne sont jamais montrés |
| **Informations sur l’appareil** : marque, modèle, objectif et exposition | Seulement avec l’interrupteur activé |
| **Légendes et descriptions** : vos descriptions, les légendes générées et le texte trouvé dans les photos | Seulement avec l’interrupteur activé. Une légende générée peut nommer la personne et le lieu, donc elle nécessite aussi **Localisation** et **Noms des personnes** |
| **Télécharger les fichiers originaux** | Seulement avec l’interrupteur activé. Désactivé, un téléchargement est une copie en taille réelle sans les métadonnées du fichier |
| <Since version="1.5.0" /> Le [droit d’auteur, le créateur et la licence](./rights.md) de la photo | Toujours, même sans licence |
| Les photos masquées, la corbeille, les albums, les tags, les favoris et les notes, l’historique des modifications, les noms de fichiers et les dossiers | Jamais |

:::caution
Un fichier original garde en lui sa position GPS, le numéro de série de l’appareil photo et les mots-clés, quel que soit l’interrupteur **Localisation**. N’activez **Télécharger les fichiers originaux** que pour quelqu’un à qui vous montreriez aussi où vos photos ont été prises. Désactivé, les téléchargements et les vidéos sont des copies sans ces métadonnées ; les miniatures n’en portent jamais.
:::

**La recherche suit les mêmes règles.** Avec **Localisation** désactivée, chercher un nom de lieu ne trouve pas vos photos pour eux ; avec **Noms des personnes** désactivé, chercher le nom d’une personne non plus, et il en va de même pour les légendes et les appareils. Chercher ce qu’il y a sur une photo, comme *plage* ou *chien*, fonctionne, car ils voient la photo.

<Since version="1.7.0" /> Avec la [recherche sémantique](./search.md#semantic-search) activée, leur recherche trouve aussi vos photos par leur sens, quels que soient les interrupteurs : *coucher de soleil sur la plage* trouve une photo qui y ressemble, comme elle trouve les leurs, car la correspondance vient de l’image elle-même et non de son lieu, de ses personnes, de ses légendes ou de son appareil. Vos photos et les leurs sont classées ensemble, la meilleure correspondance en premier. Seules les photos que le partage montre peuvent correspondre, jamais une photo masquée ou dans la corbeille, et une recherche qui utilise un [filtre de recherche](./search.md#search-filters) laisse vos photos de côté, comme elle le fait pour les mots.

Ils peuvent ouvrir, chercher et télécharger vos photos. Ils ne peuvent pas les modifier, les supprimer, les mettre en favori, les noter ou les masquer, les ajouter à leurs albums, ni changer leurs personnes.

Les interrupteurs s’appliquent aussi aux photos et aux albums que vous partagez un par un avec cet utilisateur : dès que vous partagez votre bibliothèque avec quelqu’un, ses interrupteurs décident de ce qu’il voit de chacune de vos photos.

### Modifier ou arrêter un partage {#changing-or-stopping-a-share}

Chaque personne avec qui vous partagez votre bibliothèque figure sous **Votre bibliothèque**, avec une ligne qui indique ce qu’elle voit (par exemple *Sans localisation*, *Personnes*, *Copies seulement*) et si elle affiche vos photos dans sa chronologie. Cliquez sur **Ce que voit Ben** (avec son nom) pour :

- activer ou désactiver un interrupteur. C’est enregistré aussitôt.
- **Aperçu d’une photo telle que la voit Ben** : votre photo la plus récente, avec ce que vous voyez à côté de ce qu’il voit.
- **Arrêter le partage**. Il perd l’accès aussitôt, y compris aux liens de photos qu’il a déjà ouverts. Les photos et les albums que vous avez partagés avec lui un par un restent partagés.

<Since version="1.8.0" /> Quand vous arrêtez de partager votre bibliothèque avec la dernière personne, les copies sans métadonnées que LibrePhotos a faites pour elle sont supprimées par une tâche en arrière-plan, même quand deux partages se terminent en même temps, que le serveur redémarre juste après, ou que quelqu’un était encore en train de télécharger une copie.

<Since version="1.8.0" /> La copie suit la photo : après le remplacement de son fichier et son analyse, ou si vous avez choisi un autre de ses fichiers comme fichier principal, les personnes reçoivent une copie de cette image.

<Since version="1.8.0" /> Quand vous remplacez le fichier d’une photo ou d’une vidéo sur le serveur, leur prochain téléchargement après l’analyse qui le lit est une copie du nouveau fichier.

<Since version="1.8.0" /> Après avoir fait pivoter une photo et une fois la rotation écrite dans son fichier, les personnes reçoivent une copie pivotée, même quand le serveur n’avait pas pu supprimer la copie avant (sous Windows, pendant que quelqu’un la téléchargeait). Les copies que le serveur n’a pas pu supprimer sont retirées par le nettoyage quotidien. Quand le serveur n’a pas le droit d’écrire dans son dossier de médias, un téléchargement sans fichiers originaux répond « introuvable » au lieu d’une erreur du serveur.

### Une bibliothèque partagée avec vous {#a-library-shared-with-you}

Quand quelqu’un partage sa bibliothèque avec vous, **Partage** la montre sous **Bibliothèques partagées avec vous**. Cliquez dessus pour ouvrir la bibliothèque, en lecture seule, sous forme de chronologie de ses jours. La page indique ce que le propriétaire partage ; un jour n’affiche aucun lieu quand il ne partage pas les lieux.

Activez **Afficher dans ma chronologie** pour voir ses photos parmi les vôtres sur la page **Photos**, dans votre recherche et dans ses groupes de jours. Ses photos portent un petit avatar dans un coin, et le titre indique de qui sont les photos incluses. Il est désactivé au début d’un partage, et seul vous pouvez l’activer ou le désactiver. Les photos archivées restent hors de votre chronologie, comme dans la sienne, mais figurent sur la page de sa bibliothèque.

Le panneau de détails de sa photo indique à qui est la photo et, pour chaque champ qu’il ne partage pas, qu’il ne le partage pas avec vous. Les commandes propres à la photo n’y sont pas : elle est en lecture seule.

Pour quitter une bibliothèque, ouvrez-la, cliquez sur le **⋮** à droite de son titre et choisissez **Quitter la bibliothèque de Anna** (avec le nom du propriétaire). LibrePhotos demande d’abord confirmation. Le propriétaire peut la partager de nouveau avec vous.

<Since version="1.8.0" /> Une page, une recherche ou les détails d’une photo d’une bibliothèque partagée montrent les photos telles que le partage était au début du chargement. Quand vous partez, ou que le propriétaire arrête le partage ou active un interrupteur, pendant un chargement, il montre toujours les photos comme le partage était alors, jamais plus que ce qu’il autorisait, et la vidéo d’une photo animée nécessite toujours **Télécharger les fichiers originaux**.

## Partager des noms {#sharing-names}

<Since version="1.10.0" />

À une fête de famille, souvent une seule personne sait qui est le parent éloigné. Partagez vos noms, et LibrePhotos les suggère pour les mêmes visages dans les photos de quelqu’un d’autre. Cette personne répond **Oui** ou **Non** ; rien ne reçoit de nom sans son oui.

1. Ouvrez **Partage** et cliquez sur **Partager des noms** dans la ligne **Noms**.
2. Choisissez sous **Avec** qui reçoit vos noms.
3. Sous **Noms de qui**, choisissez **Tout le monde**, ou **Groupes** et les [groupes de personnes](./albums.md#groups-of-people) à partager. **Nouveau groupe** en crée un sur place ; un groupe vide ne peut pas être choisi.
4. Cliquez sur **Partager avec Ben** (avec son nom).

Si vous n’avez encore nommé personne, la fenêtre mène plutôt à vos visages avec **Nommer des personnes**.

Les suggestions apparaissent en une minute ou deux sur sa page **Visages**, et un point sur **Partage** le lui signale jusqu’à ce qu’elle ait regardé. **Vérifier** à côté de **Noms d’Anna** ouvre les visages qui attendent une réponse, voir [Noms venant d’autres personnes](./face-suggestions.md#names-from-others). Les noms que vous donnez plus tard et les photos qu’elle ajoute suivent d’eux-mêmes aussi vite. Le point revient pour un nouveau nom. Cela va dans un seul sens : pour recevoir aussi ses noms, cette personne doit partager les siens avec vous.

### Ce que l’autre personne peut apprendre {#what-they-can-learn}

- **Que vous avez nommé cette personne, et comment.** Quand quelqu’un sur ses photos ressemble à une personne que vous avez nommée, elle voit le nom que vous lui donnez et qu’il vient de vous. *L’infirmière de mamie* s’affiche tel que vous l’avez écrit. Pour laisser quelqu’un de côté, ne partagez que des groupes dont il ne fait pas partie.
- **Rien d’autre.** Elle ne voit ni vos photos, ni vos visages, ni combien de photos vous avez de quelqu’un, ni une liste de vos noms. Un nom sans visage correspondant dans ses photos n’apparaît jamais.

Les personnes que vous avez [masquées](./albums.md#hiding-people) et les groupes comme *Personne sans nom 12* ne sont jamais partagés. Une personne compte dès que vous avez nommé au moins trois de ses visages.

### Modifier ou arrêter {#changing-or-stopping-names}

Cliquez sur **Modifier** à côté d’une personne dans la ligne **Noms** pour choisir d’autres groupes, ou sur **Arrêter le partage**, qui demande confirmation. Les deux s’appliquent aussitôt. La personne qui reçoit les noms peut aussi y mettre fin, avec **Arrêter** à côté de **Noms d’Anna**.

Les suggestions sans réponse disparaissent. **Les noms acceptés par un oui restent** : ce sont désormais ses propres noms sur ses propres photos, et vous ne pouvez pas les reprendre.

## Ce que voient les utilisateurs avec qui vous partagez {#what-the-users-you-share-with-see}

<Since version="1.5.0" />

Quand vous partagez un album ou une photo avec un autre utilisateur, il voit chaque photo partagée avec sa date, son lieu et ses objets (ce que montre la photo, comme *plage* ou *tramway*). Il trouve les photos partagées sous les lieux et les objets de sa zone [Partagé avec vous](#shared-with-me), comptés uniquement à partir des photos que vous avez partagées avec lui : vos autres photos du même lieu ne s’affichent jamais, pas même dans un compte.

Les personnes sur une photo sont différentes, car un nom est personnel. Les utilisateurs avec qui vous partagez ne voient les personnes que si vous l’autorisez :

- Ouvrez **Paramètres** et, sous **Partage**, activez **Afficher les noms des personnes sur les photos que vous partagez**. Il est désactivé par défaut.
- Même alors, ils ne voient que les personnes que vous avez nommées. Les visages que vous n’avez pas nommés, les groupes de visages comme *Personne sans nom 12* et les suggestions de la reconnaissance faciale ne leur sont jamais montrés.
- Le réglage s’applique à tout ce que vous partagez avec d’autres utilisateurs, albums et photos seules confondus.

Les boîtes de dialogue de partage le disent en une phrase sous la liste des utilisateurs.

Quand vous [partagez aussi toute votre bibliothèque](#sharing-your-whole-library) avec quelqu’un, c’est son interrupteur **Noms des personnes** qui décide pour lui, à la place de ce réglage.

Les liens publics n’utilisent pas ce réglage : ce que voit un visiteur d’un lien public d’album ou de photo est défini par les [Détails de la photo](public-links.md#photo-details) du lien, et **Partager les visages détectés** y montre aussi seulement les personnes que vous avez nommées.

## Photos modifiées {#edited-photos}

<Since version="1.7.0" />

Quand vous partagez une photo que vous avez [modifiée](./editing-photos.md), toutes les personnes avec qui vous la partagez voient et téléchargent l’image modifiée, jamais votre fichier original : les utilisateurs avec qui vous la partagez ou partagez un album, les membres de l’album, les personnes avec qui vous partagez votre bibliothèque et les visiteurs d’un lien public. C’est vrai même avec **Fichiers originaux** ou **Télécharger les fichiers originaux** activé, et pendant que l’image modifiée en taille réelle est encore en cours de création. Voir [Téléchargements et partage](./editing-photos.md#downloads-and-sharing).

## Gérer votre contenu partagé {#managing-your-shared-content}

### Partagé par moi {#shared-by-me}

Ouvrez **Partage** et cliquez sur la tuile **Vous partagez** (les pages s’intitulent *Photos que vous avez partagées* et *Albums que vous avez partagés*) pour voir :

- **Onglet Photos** : toutes les photos que vous avez partagées, regroupées par destinataire
- **Onglet Albums** : tous les albums que vous avez partagés, regroupés par destinataire

### Partagé avec moi {#shared-with-me}

Ouvrez **Partage** et cliquez sur la tuile **Partagé avec vous** (les pages s’intitulent *Photos partagées par d’autres* et *Albums partagés par d’autres*) pour voir :

- **Onglet Photos** : les photos que d’autres ont partagées avec vous, regroupées par expéditeur
- **Onglet Albums** : les albums que d’autres ont partagés avec vous, regroupés par expéditeur
- **Onglet Lieux** : les lieux des photos partagées avec vous, directement ou dans un album. Un lieu dont plusieurs personnes ont partagé des photos forme une seule tuile, donc *Lisbonne* contient les photos de Lisbonne de tout le monde. Son compte ne couvre que les photos partagées avec vous.
- **Onglet Objets** : les objets que montrent les photos partagées, de la même façon.
- **Onglet Personnes** : les personnes que leurs propriétaires ont nommées sur les photos partagées avec vous, chacune avec le nom de son propriétaire (*Maman, partagée par Alice*). Deux *Maman* de personnes différentes restent deux tuiles. Vous ne voyez les personnes de quelqu’un que s’il [l’autorise](#what-the-users-you-share-with-see).

Cliquez sur un lieu, un objet ou une personne pour voir les photos partagées avec vous sous cet élément, regroupées par expéditeur. Quand plus rien n’est partagé avec vous sous cet élément, la page le dit.

Dans le panneau de détails d’une photo que quelqu’un a partagée directement avec vous, vous voyez ses personnes (si le propriétaire partage leurs noms), ses objets et qui l’a partagée. Vous ne pouvez pas les modifier ; c’est réservé au propriétaire.

### Quitter un album partagé avec vous {#leaving-an-album-shared-with-you}

<Since version="1.4.0" /> Un album que quelqu’un a partagé avec vous reste dans votre liste jusqu’à ce que vous le quittiez. Ouvrez le **⋮** sur la couverture de l’album sous **Albums partagés par d’autres**, ou le **⋮** (**Actions sur l’album**) à droite de l’en-tête de la page de l’album, et choisissez **Quitter l’album**. LibrePhotos demande d’abord confirmation ; après votre confirmation, l’album et ses photos ne vous sont plus montrés sous Partage, et sur l’application mobile il disparaît à la prochaine synchronisation.

Vous seul partez : le propriétaire garde l’album, il reste partagé avec tous les autres, et le propriétaire ne vous voit plus sous **Albums que vous avez partagés** pour cet album. Il peut le partager de nouveau avec vous à tout moment. Vous ne pouvez pas quitter un album qui vous appartient ; supprimez-le ou arrêtez de le partager à la place.

<Since version="1.5.0" /> Si vous pouviez ajouter des photos, les photos que vous avez ajoutées quittent l’album avec vous. Elles restent dans votre bibliothèque.

## Partager des photos en famille {#sharing-photos-in-a-family}

LibrePhotos n’a pas encore de bibliothèque commune, où plusieurs personnes possèdent ensemble les mêmes photos ([#395](https://github.com/LibrePhotos/librephotos/issues/395)). Chaque photo appartient à exactement un utilisateur, avec ses propres visages, albums, notes et modifications. C’est pourquoi deux utilisateurs ne peuvent pas analyser le même dossier : LibrePhotos refuse un dossier d’analyse qui en recoupe un autre d’un autre utilisateur (voir [Gérer plusieurs utilisateurs](./managing-users.md)). Un foyer peut quand même partager ses photos dès aujourd’hui, avec l’une de ces configurations.

### Configuration 1 : un compte familial {#setup-1-a-family-account}

Créez un compte pour l’archive familiale commune et donnez-lui le dossier de la famille comme dossier d’analyse. Chacun a aussi un compte personnel pour ses propres photos.

- Le compte familial nomme les personnes, crée des albums et les partage avec le compte de chacun.
- Tout le monde voit les photos de famille sous **Partagé avec vous**, avec leurs lieux, leurs objets et, si le compte familial [partage les noms](#what-the-users-you-share-with-see), leurs personnes.
- Seul le compte familial peut modifier les photos de famille, nommer des personnes ou changer des albums. Quelqu’un doit s’y connecter pour le faire.

### Configuration 2 : chacun partage ses propres photos {#setup-2-everyone-shares-their-own-photos}

Chaque personne analyse son propre dossier et partage des albums ou des photos seules avec les autres.

- Chacun garde ses propres favoris, visages et photos privées.
- Sous **Partagé avec vous**, chacun voit les lieux et les objets des autres fusionnés, et leurs personnes par propriétaire.
- Un voyage que les deux partenaires ont photographié reste dans deux bibliothèques. L’un crée un album et donne à l’autre **Peut ajouter des photos**, pour que les deux moitiés se retrouvent dans [un seul album](#albums-others-can-add-to).

### Configuration 3 : partager vos bibliothèques les uns avec les autres {#setup-3-share-your-libraries-with-each-other}

<Since version="1.5.0" />

Chaque personne analyse son propre dossier et [partage toute sa bibliothèque](#sharing-your-whole-library) avec les autres, en choisissant ce qu’ils voient. Chacun active **Afficher dans ma chronologie** pour les bibliothèques qu’il veut parmi ses propres photos.

- Chacun garde ses propres favoris, visages, albums et photos masquées.
- Les nouvelles photos apparaissent chez les autres sans rien repartager.
- Les autres peuvent regarder, chercher et télécharger, mais pas modifier : pour les photos que plusieurs personnes doivent modifier, utilisez la Configuration 1.

### Configuration 4 : une connexion commune {#setup-4-one-shared-login}

Tout le monde se connecte avec le même compte. C’est la configuration la plus simple, mais personne n’a de favoris, de notes ou de photos privées à soi, et chacun voit tout, y compris ce que quelqu’un voulait garder pour lui.

### Configuration 5 : partager les personnes qui comptent {#setup-5-share-the-people-who-matter}

Chaque personne garde sa propre bibliothèque et partage les personnes qui comptent pour les autres, par exemple les enfants avec les deux grands-parents ([Partager une personne](#sharing-a-person)). Les nouvelles photos d’eux parviennent aux autres une fois que vous les avez approuvées.

### Ce qui n’est pas encore possible {#what-is-not-possible-yet}

- Posséder des photos ensemble, ou une seule bibliothèque que plusieurs utilisateurs analysent et modifient : [#395](https://github.com/LibrePhotos/librephotos/issues/395). [Partager toute votre bibliothèque](#sharing-your-whole-library) la partage en lecture seule.
- Ajouter à votre propre page Personnes les personnes que quelqu’un a partagées avec vous : elles restent sous **Partagé avec vous**. Vous pouvez toutefois recevoir leurs noms pour les visages de vos propres photos : [Partager des noms](#sharing-names).

## Versions antérieures {#earlier-versions}

Comment les versions plus anciennes différaient, de la plus récente à la plus ancienne.

**Jusqu’à la 1.7.0**

- [Partager des albums avec des utilisateurs](#sharing-albums-with-users) : quand le même album était modifié deux fois en même temps, la modification terminée en dernier pouvait réactiver **Localisation** ou ramener un album supprimé, vide.
- [Commentaires et mentions J’aime](#comments-and-likes) : un commentaire écrit pendant que sa photo était retirée de l’album était conservé et réapparaissait quand la photo revenait, et un double toucher pouvait répondre par une erreur du serveur.
- [Partager une personne](#sharing-a-person) : quand vous enregistriez **Partager…** pour la même personne dans deux onglets au même moment, les deux listes pouvaient finir additionnées, avec quelqu’un que vous veniez de désactiver toujours dedans.
- [Partager des photos avec des utilisateurs](#sharing-photos-with-users) : quand vous partagiez puis arrêtiez de partager les mêmes photos avec quelqu’un presque en même temps, une photo que vous aviez retirée pouvait rester sur son téléphone.
- [Modifier ou arrêter un partage](#changing-or-stopping-a-share) : les copies sans métadonnées que LibrePhotos fait pour les personnes avec qui vous partagez pouvaient rester sur le disque du serveur après l’arrêt du partage.
- [Modifier ou arrêter un partage](#changing-or-stopping-a-share) : quand une photo recevait un autre fichier principal, les personnes continuaient à recevoir une copie du premier. Les copies faites avant la mise à jour sont refaites une fois quand quelqu’un les demande, ce qui peut prendre un instant, et seulement tant que le fichier original peut être lu.
- [Modifier ou arrêter un partage](#changing-or-stopping-a-share) : quand vous remplaciez le fichier d’une photo ou d’une vidéo sur le serveur, les personnes continuaient à recevoir une copie de l’ancien fichier, jusqu’à ce que vous arrêtiez le partage avec tout le monde.
- [Une bibliothèque partagée avec vous](#a-library-shared-with-you) : quand vous quittiez une bibliothèque partagée pendant qu’un chargement était en cours, il pouvait encore montrer les lieux, les positions sur la carte et les notes des photos.

**Jusqu’à la 1.6.0**

- [Ce qu’ils voient](#what-they-see) : la recherche des personnes avec qui vous partagez ne trouvait vos photos que par les mots, après les leurs.

**Jusqu’à la 1.4.0**

- [Partager des albums avec des utilisateurs](#sharing-albums-with-users) : chaque utilisateur avait un interrupteur activé/désactivé au lieu d’un rôle, et toutes les personnes avec qui vous partagiez un album pouvaient seulement le voir.
- [Partagé avec moi](#shared-with-me) : il n’y avait pas d’onglets Lieux, Objets et Personnes, et le panneau de détails d’une photo partagée avec vous ne montrait que sa date et son lieu.

**Jusqu’à la 1.3.0**

- [La page Partage](#the-sharing-page) : les cartes de photos sous **Liens publics** n’avaient pas de légende.
- [Quitter un album partagé avec vous](#leaving-an-album-shared-with-you) : seul le propriétaire pouvait retirer un album de votre liste, en arrêtant de le partager.
