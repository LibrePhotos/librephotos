---
title: "Albums"
description: "Créez dans l’application de bureau des albums avec les photos de votre ordinateur, voyez-les regroupées en événements, sans serveur, et parcourez les albums, événements, personnes, lieux et objets de votre serveur LibrePhotos."
sidebar_position: 4.5
---

<Since version="1.9.0" /> **Albums** dans la barre latérale contient les albums que vous créez sur cet ordinateur. Ils n’ont besoin ni de serveur ni de réseau : l’application les conserve dans sa propre base de données, jamais dans vos fichiers d’images, et une photo peut figurer dans autant d’albums que vous voulez, depuis n’importe quel dossier de votre [bibliothèque](./library.md).

![Un album sur cet ordinateur : ses photos par jour, avec Sélectionner, Diaporama et le menu ⋮ de l’album](/img/shots/desktop/local-album.webp)

## Albums sur cet ordinateur {#albums-on-this-computer}

- **Nouvel album** en haut de la page **Albums** nomme un album vide et l’ouvre.
- **Ajouter à l’album** : sélectionnez des photos dans la bibliothèque (**Sélectionner**, puis cliquez dessus ou cliquez avec Maj), et cliquez sur **+** dans la barre de sélection. Ou, dans la visionneuse, choisissez **Ajouter à l’album** dans le menu **⋮** ou dans le panneau d’infos (**i**). Choisissez un album, ou saisissez un titre et choisissez **Nouvel album « … »** pour en créer un avec les photos. Une photo déjà présente dans l’album n’est pas ajoutée deux fois.
- Un album montre ses photos par jour, les plus récentes d’abord. Cliquez sur l’une d’elles pour l’ouvrir dans la visionneuse : les flèches du clavier, la bande de vignettes et **Diaporama** parcourent l’album. **Diaporama** en haut de l’album en lance un à partir de sa première photo.
- **Sélectionner** sur la page de l’album, puis **Retirer les photos** (le bouton moins, aussi dans le **⋮** de la barre de sélection), retire des photos de l’album. Leurs fichiers restent où ils sont.
- Le menu **⋮** de l’album : **Renommer l’album**, **Définir comme couverture…** (n’importe laquelle de ses photos, ou **Automatique**, sa photo la plus récente) et **Supprimer l’album**. Supprimer un album laisse ses photos dans votre bibliothèque. Avec une photo sélectionnée, **Définir la couverture de l’album** dans le **⋮** de la barre de sélection en fait la couverture.
- Le panneau d’infos liste les albums dans lesquels se trouve une photo ; le **×** à côté d’un album en retire la photo.

Deux albums ne peuvent pas avoir le même titre, quelle que soit la casse.

L’application reconnaît une photo dans un album grâce à la taille et à la date de modification de son fichier. Par conséquent :

- Une photo que vous renommez ou déplacez dans un autre dossier de la bibliothèque reste dans ses albums, même si l’application était fermée à ce moment-là.
- Une photo dont le fichier est supprimé, ou dont vous retirez le dossier de la bibliothèque, n’apparaît plus dans ses albums. Elle réapparaît quand le même fichier revient : restauré depuis la Corbeille (la Corbeille d’un Mac), ou son dossier ajouté de nouveau à la bibliothèque.
- Un fichier différent enregistré sous le nom d’une photo supprimée ne rejoint pas ses albums. Un fichier que vous modifiez sur place, par exemple quand un détail y est enregistré, reste la même photo.
- Si l’application doit reconstruire sa base de données après une mise à jour, vos albums restent, et leurs photos reviennent au fur et à mesure que l’application relit vos dossiers, sauf les photos dont le fichier a changé pendant que l’application était fermée.
- Retirer une photo d’un album retire aussi une copie exacte de cette photo dans le même album.

Les photos ouvertes depuis l’extérieur de la bibliothèque (un double-clic dans l’Explorateur de fichiers ou le Finder) peuvent être ajoutées dès que leur dossier est [dans la bibliothèque](./library.md).

## Événements sur cet ordinateur {#events-on-this-computer}

<Since version="1.9.0" /> **Événements** sur la page **Albums** regroupe les photos de votre bibliothèque selon le moment où elles ont été prises, comme le fait LibrePhotos sur le serveur, sans serveur et sans réseau :

![La page Albums sans serveur : des événements, chacun avec sa première photo, son titre, sa date et son nombre de photos](/img/shots/desktop/local-events.webp)

- Les photos prises moins de 36 heures après la précédente appartiennent au même événement ; un écart plus long en commence un nouveau. Un événement compte au moins deux photos. Les photos sans date de prise de vue ne sont dans aucun événement.
- Un événement porte le nom du moment où il a eu lieu et d’une ou deux villes où la plupart de ses photos ont été [prises](./library.md), comme **samedi matin dans Lisbonne**, **Week-end dans Zermatt** ou **4 jours dans Rome et Florence**, dans la langue de l’application.
- Sa carte montre sa première photo, sa date et son nombre de photos. Cliquez dessus pour voir ses photos par jour, les plus anciennes d’abord ; cliquez sur une photo pour l’ouvrir dans la visionneuse, où les flèches du clavier, la bande de vignettes et **Diaporama** parcourent l’événement. **Sélectionner** fonctionne comme dans la bibliothèque.
- Les [photos masquées et les photos de la corbeille](./library.md#hidden-archived-trash) déterminent toujours où un événement commence et finit, comme sur le serveur, mais sa carte, son nombre et ses photos les écartent, et un événement qui n’a que de telles photos n’est pas affiché. Les photos archivées restent dans leur événement.
- Une [rafale ou une paire RAW+JPEG](./library.md#duplicates-and-stacks) compte une seule fois, comme dans la chronologie : l’événement montre la photo du dessus de la pile.

L’application tient les événements à jour toute seule : quand elle lit de nouvelles photos, quand vous changez la date ou le lieu d’une photo, et quand un fichier ou un dossier quitte la bibliothèque. La ligne d’état sous la barre latérale indique **Regroupement des événements…** pendant ce temps. Une photo dont vous changez la date passe dans l’événement de sa nouvelle date.

Tant que l’application est connectée à votre serveur, ces événements s’affichent sous **Événements sur cet ordinateur**, à côté des **Événements** du serveur plus bas.

## Objets sur cet ordinateur {#things-on-this-computer}

<Since version="1.9.0" /> Avec la [recherche intelligente](./library.md#smart-search) activée et sans serveur connecté, **Albums** affiche aussi les **Objets** trouvés dans vos images ; cliquez sur l’un d’eux pour voir ses images.

## Albums de votre serveur {#albums-from-your-server}

Tant que l’application est [connectée à votre serveur LibrePhotos](./server.md#signing-in), la page **Albums** affiche aussi ce dans quoi le serveur a classé vos photos, comme le fait la page **Albums** de l’application web. Vos albums sur cet ordinateur viennent alors en premier, sous **Mes albums sur cet ordinateur**, puis vos événements sous **Événements sur cet ordinateur**, et les rangées du serveur suivent. **Ajouter à l’album** demande où se trouve l’album : **Cet ordinateur** ou **LibrePhotos**. Ajouter à un album du serveur ajoute les photos que le serveur possède, et indique combien il en a laissé de côté.

![La page Albums de l’application de bureau : des rangées de couvertures d’albums sous Mes albums, des portraits sous Personnes, et les Événements en dessous](/img/shots/desktop/albums-hub.webp)

### Les albums du serveur {#the-albums-page}

La page a une rangée pour chaque sorte d’album, avec ses couvertures et leur nombre :

- **Mes albums** : les albums que vous avez créés.
- **Personnes** : toutes les personnes que LibrePhotos a reconnues et que vous avez nommées, représentées par leur visage.
- **Événements** : les albums que LibrePhotos crée à partir de photos prises à des moments et des endroits proches.
- **Lieux** : vos photos regroupées selon l’endroit où elles ont été prises.
- **Objets** : vos photos regroupées selon les objets et les scènes que LibrePhotos y a trouvés.

Cliquez sur le titre d’une rangée (**Tout afficher**) pour les voir tous, et sur une couverture pour voir ses photos.

### Les photos d’un album {#an-albums-photos}

Un album, une personne, un lieu ou un objet montre ses photos par jour, comme la bibliothèque. Cliquez sur l’une d’elles pour l’ouvrir dans la visionneuse : les flèches du clavier et la bande de vignettes parcourent l’album, et la visionneuse fonctionne comme pour toute [photo qui n’existe que sur le serveur](./server.md#photos-only-on-the-server). Une personne qui a beaucoup de photos les montre au fur et à mesure qu’elles arrivent ; le nombre sous le nom indique combien sont encore à venir.

**Ouvrir dans l’application web** ouvre la même page dans votre navigateur. Renommer, partager et supprimer les albums du serveur, nommer et fusionner des personnes, et la carte des lieux se font là-bas ; l’application de bureau ne fait que les afficher. Dans la visionneuse, **Ouvrir dans l’application web** dans le menu **⋮** y ouvre la photo.

### Quand le serveur est injoignable {#when-the-server-cant-be-reached}

Une rangée ou une page à laquelle le serveur n’a pas répondu affiche **Impossible de charger ceci** avec **Réessayer**. Les pages que vous avez déjà ouvertes montrent ce qu’elles montraient alors, pendant que l’application redemande. Un album supprimé, ou une personne fusionnée avec quelqu’un d’autre, l’indique et propose la liste à la place.

Se déconnecter masque les rangées du serveur, et se connecter à un autre compte les vide jusqu’à ce que ses albums soient lus : les albums d’un compte ne s’affichent donc jamais sous un autre. Vos albums sur cet ordinateur restent.
