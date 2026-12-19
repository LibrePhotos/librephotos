---
title: "Modifier des vidéos"
description: "Coupez le début et la fin d’une vidéo, et réunissez des vidéos et des photos en un petit film. Vos fichiers d’origine ne sont jamais modifiés."
sidebar_position: 2.6
---

<Since version="1.10.0" /> LibrePhotos peut découper une vidéo et faire de petits films avec vos vidéos et vos photos. Comme pour les [retouches de photos](./editing-photos.md#how-editing-works), vos fichiers ne changent pas : une découpe est un réglage conservé avec la vidéo, et un film est une nouvelle vidéo que LibrePhotos fabrique pour vous.

## Découper une vidéo {#trim-a-video}

![L’éditeur de découpe : la vidéo, une bande de ses images avec des poignées jaunes et, à droite, la durée conservée, le début et la fin, et le choix entre rapide et exact.](/img/guide/trim-video.webp)

1. Ouvrez une de vos vidéos dans la [visionneuse de photos](./photo-viewer.md).
2. Cliquez sur les ciseaux dans la barre d’outils (infobulle *Découper (E)*), ou appuyez sur `e`. Sur la [page](./photo-details.md#photo-page) d’une vidéo, le bouton **Découper** ouvre aussi l’éditeur.
3. Faites glisser les poignées jaunes aux bouts de la bande jusqu’à l’endroit où la vidéo doit commencer et finir. Pendant ce temps, l’image montre ce qui se trouve à la poignée. Vous pouvez aussi saisir les temps dans **Début** et **Fin**.
4. Choisissez la façon de couper (voir [Rapide ou exact](#fast-or-exact)).
5. Cliquez sur **Enregistrer**.

**Garder** indique la durée de la vidéo découpée, au dixième de seconde près. Cliquez ou faites glisser dans la bande pour déplacer la tête de lecture, et appuyez sur `Space` pour lire la partie conservée.

Après l’enregistrement, la visionneuse indique un instant que la vidéo est en cours de découpe, puis lit la vidéo découpée. C’est elle que tout le monde voit : dans les grilles, dans les téléchargements et chez les personnes avec qui vous la partagez. Dans le menu **⋮** de la visionneuse, **Télécharger la vidéo découpée** enregistre la vidéo découpée et **Télécharger l’original** le fichier intact. Vous seul pouvez découper, et seulement vos propres vidéos : celles que quelqu’un partage avec vous et celles d’un lien public n’ont pas de bouton pour cela.

Sur un téléphone, l’éditeur montre la vidéo avec, en dessous, la bande, la lecture, annuler et rétablir, et le choix de la coupe. Tournez le téléphone à l’horizontale pour avoir la vidéo à gauche et les outils à droite.

![L’éditeur de découpe sur un téléphone : la vidéo et, en dessous, le temps, la bande avec ses poignées jaunes, la lecture et le choix entre rapide et exact.](/img/guide/trim-video-phone.webp)

### Rapide ou exact {#fast-or-exact}

- **Rapide** copie la vidéo sans la réencoder. C’est vite fait et la qualité reste entière, mais une vidéo ne peut commencer qu’à une image clé : la coupe peut donc commencer un peu avant votre poignée. L’éditeur montre où, marque cette partie sur la bande et la compte dans **Garder**. Si cette image clé est la toute première image et que vous gardez la fin, la vidéo est réencodée à la place, et l’éditeur le dit. Quand vous rouvrez l’éditeur, **Début** se trouve là où la coupe commence vraiment.
- **Exact** réencode la vidéo : elle commence et finit exactement à vos poignées. C’est plus long et donne une vidéo H.264.

### Annuler une découpe {#undo-a-trim}

Rouvrez l’éditeur pour changer la découpe. **Rétablir** montre de nouveau la vidéo entière. Le fichier d’origine n’a jamais changé, rien n’est donc perdu.

### Touches de l’éditeur de découpe {#keys-in-the-trim-editor}

`?` affiche cette liste dans l’application.

| Touche | Action |
|-----|--------|
| `Space` | Lecture / pause |
| `k` / `l` | Pause / lecture |
| `j` | Une seconde en arrière |
| `Home` / `End` | Aller au début / à la fin de la partie conservée |
| `i` / `o` | Placer le début / la fin à la tête de lecture |
| `←` / `→` | Une image en arrière / en avant ; sur une poignée sélectionnée, déplacer la poignée |
| `Shift` + `←` / `→` | 30 images en arrière / en avant, environ une seconde |
| `Ctrl` + `z` / `Ctrl` + `Shift` + `z` | Annuler / rétablir (`⌘` sur macOS) |
| `Ctrl` + `s` | Enregistrer |
| `Escape` | Fermer l’éditeur |

## Faire un film {#make-a-movie}

Un film réunit plusieurs vidéos et photos en une seule vidéo. Pour en commencer un :

- Sélectionnez des photos et des vidéos dans une grille, cliquez sur **+** dans la barre de sélection et choisissez **Nouveau film**.
- Dans la visionneuse de photos, ouvrez le menu **⋮** d’une de vos photos ou vidéos et choisissez **Nouveau film**.
- Dans l’éditeur de découpe, cliquez sur **Nouveau film**.

Le film range les clips dans l’ordre des prises de vue et prend le nom de leur date, par exemple *juillet 2026*. Il s’ouvre dans l’éditeur de films, où vous l’arrangez et fabriquez la vidéo. Un film contient au plus 200 clips. **Nouveau film** est réservé à vos propres photos : celles partagées avec vous sont laissées de côté, et après **Tout sélectionner** il faut choisir les photos une par une.

## L’éditeur de films {#the-movie-editor}

![L’éditeur de films : la bibliothèque à gauche, l’image au milieu, les réglages du clip sélectionné à droite et, en dessous, la ligne de temps avec des clips, un titre et de la musique.](/img/guide/movie-editor.webp)

L’éditeur enregistre tout seul ; le nom du film et *Enregistré* se trouvent en haut. Vos vidéos et vos photos sont à gauche, l’image au milieu, les réglages de ce que vous avez sélectionné à droite, et la ligne de temps en bas. Sur un téléphone, l’image est au-dessus de la ligne de temps, et les outils pour ce que vous avez touché sont tout en bas.

- **Ajouter des clips.** Double-cliquez sur une vidéo ou une photo de la bibliothèque, ou faites-la glisser à sa place dans la ligne de temps. Sur un téléphone, touchez **+** et choisissez. Une photo dure d’abord 3 secondes.
- **Les ranger.** Faites glisser un clip à une autre place. Les autres se resserrent : un film n’a pas de trous. Sur un téléphone, gardez d’abord le doigt sur le clip.
- **Couper et diviser.** Sélectionnez un clip et faites glisser ses bouts jaunes, ou allez à un moment et choisissez **Diviser**.
- **Changer un clip.** Une vidéo a **Vitesse** (0,5× à 2×) et **Volume**, une photo a **Durée**. **Adapter** montre l’image entière, **Remplir** la recadre pour remplir le cadre.
- **Fondu.** Cliquez sur le petit **+** entre deux clips pour fondre l’un dans l’autre, jusqu’à 2 secondes.
- **Titres.** **Titre** place un texte sur l’image à la tête de lecture. Choisissez sa taille et sa position : en haut, au milieu ou en bas. Il se déplace avec le clip sur lequel il se trouve.
- **Musique.** Ajoutez un fichier de musique de votre appareil, jusqu’à 100 Mo et 60 minutes : MP3, M4A, WAV, FLAC ou Ogg. Réglez son volume, et choisissez s’il s’éteint en fondu à la fin.
- **Format.** Choisissez 16:9, 9:16, 1:1 ou 4:3 en haut.

Un film dure au plus 60 minutes. Couper, diviser ou supprimer un clip ne change que le film, jamais la photo ou la vidéo de votre bibliothèque.

### Fabriquer la vidéo {#make-the-video}

Cliquez sur **Créer le film**. Le serveur fabrique la vidéo en arrière-plan : vous pouvez continuer à modifier ou fermer la page, et la [liste des tâches](./job-system.md#export-movie) montre où il en est. Le MP4 terminé (H.264, 30 images par seconde, 1080p) est ajouté à votre bibliothèque comme un import, daté du moment où vous l’avez créé. Ce que vous changez ensuite n’y est pas : cliquez de nouveau sur **Créer le film** pour une nouvelle vidéo.

Si la vidéo n’a pas pu être créée, l’éditeur dit pourquoi et propose **Réessayer**.

### Touches de l’éditeur de films {#keys-in-the-movie-editor}

`?` affiche cette liste dans l’application.

| Touche | Action |
|-----|--------|
| `Space` | Lecture / pause |
| `j` / `k` / `l` | Une seconde en arrière / pause / lecture |
| `←` / `→` | Une image en arrière / en avant ; avec `Shift`, dix images |
| `↑` / `↓` | Coupe précédente / suivante |
| `Home` / `End` | Début / fin du film |
| `b` | Diviser à la tête de lecture |
| `i` / `o` | Couper le début / la fin du clip jusqu’à la tête de lecture |
| `Delete` | Supprimer la sélection |
| `Ctrl` + `d` | Dupliquer le clip |
| `Ctrl` + `t` | Ajouter un titre |
| `n` | Aimantation activée / désactivée |
| `+` / `-` | Agrandir / réduire la ligne de temps |
| `Shift` + `z` | Montrer toute la ligne de temps |
| `Ctrl` + `z` / `Ctrl` + `Shift` + `z` | Annuler / rétablir (`⌘` sur macOS) |
| `Escape` | Ne rien sélectionner |

## Vos films {#your-movies}

![La page Films : des cartes à la forme de chaque film, avec son nom, sa durée et son format.](/img/guide/movies-page.webp)

Tous vos films sont sur la page **Films** : ouvrez **Albums** et cliquez sur **Films**. Chaque carte montre la couverture dans la forme du film, son nom, sa durée et le jour de la dernière modification. Pendant la fabrication d’un film, la carte montre où elle en est ; **Terminé** signifie que sa vidéo est dans votre bibliothèque.

Le **⋮** d’une carte propose **Renommer**, **Dupliquer** et **Supprimer le film** et, une fois le film fabriqué, **Ouvrir la vidéo** et **Télécharger**. Une copie garde les clips et la musique. Supprimer un film garde dans votre bibliothèque les vidéos déjà fabriquées.
