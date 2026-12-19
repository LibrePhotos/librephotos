---
title: "Paramètres"
description: "Les paramètres de l’application de bureau : clair ou sombre, la langue, la durée par photo dans le diaporama, où les modifications sont enregistrées (fichier annexe XMP, le fichier lui-même ou l’application seule), la carte OpenStreetMap et les modifications en attente pour le serveur."
sidebar_position: 5
---

Ouvrez **Paramètres** dans la barre latérale de la bibliothèque. Les paramètres sont enregistrés sur cet ordinateur.

## Apparence {#look}

<Since version="1.9.0" />

- **Clair ou sombre** : **Clair**, **Sombre** ou **Comme l’appareil**, le choix par défaut, qui suit le mode clair ou sombre du système et change avec lui. La bibliothèque, les paramètres et les boîtes de dialogue suivent ce choix, ainsi que la barre de titre de la fenêtre. La visionneuse reste sombre, comme celle de l’application web.
- **Durée par photo dans un diaporama** : 3, 5, 10, 15 ou 30 secondes (5 au départ). Le [diaporama](./viewer.md#slideshow) peut la changer pendant la lecture.

![La bibliothèque avec le thème clair](/img/shots/desktop/library-light.webp)

## Langue {#language}

<Since version="1.9.0" />

**Langue** dans la carte **Apparence** choisit la langue de l’application : **Comme l’appareil**, le choix par défaut, **English**, **Deutsch** ou **Français**. Comme l’appareil prend la première langue parmi l’anglais, l’allemand et le français dans les langues du système, et l’anglais si aucune n’y figure ; il suit un changement à cet endroit sans redémarrage. Tout autre choix garde l’application dans cette langue. Les dates et les nombres suivent la langue selon l’usage de votre région : l’anglais avec les réglages britanniques affiche `24 December 2024`, l’allemand affiche `1.234` et `24. Dezember 2024`, le français affiche `1 234` et `24 décembre 2024`, et l’allemand suisse ou le français canadien ont leurs propres nombres et dates. Quand Comme l’appareil se rabat sur l’anglais parce que Windows ou macOS n’utilise aucune de ces langues, les mots restent en anglais et les dates et nombres suivent l’ordre et les séparateurs de votre région, par exemple `24/12/2024` et `1.234,5` en Italie.

La page qui s’ouvre dans votre navigateur après [la connexion par authentification unique](./server.md#signing-in) et les messages de l’application suivent aussi la langue ; quelques détails techniques d’erreur restent en anglais. La plupart des valeurs que le panneau d’infos lit dans le fichier d’une image, comme la balance des blancs ou le programme d’exposition, sont affichées en anglais, et les noms des éléments que LibrePhotos trouve dans une image viennent du serveur, dans sa langue.

## Où les modifications sont enregistrées {#where-edits-are-saved}

Où sont enregistrés les favoris, les notes, les légendes, les mots-clés et les dates que vous modifiez dans la visionneuse :

- **À côté de la photo (fichier annexe XMP)**, le choix par défaut : dans un petit fichier `.xmp` à côté de l’image. L’image n’est jamais modifiée. LibrePhotos, digiKam et darktable lisent le même fichier, et un fichier annexe Lightroom (`IMG_1234.xmp`) déjà présent est mis à jour.
- **Dans le fichier photo** : dans l’image elle-même, sans la recompresser. Seuls les fichiers JPEG peuvent être modifiés ainsi ; pour les autres formats, l’enregistrement est refusé. Un fichier annexe que l’image possède déjà est aussi mis à jour, car les applications lisent d’abord le fichier annexe. Un fichier modifié est un nouveau fichier pour une sauvegarde : une bibliothèque sauvegardée le renvoie. Les vidéos ne sont jamais modifiées : leurs modifications vont dans un fichier annexe.
- **Uniquement dans cette application** : dans la base de données de l’application seulement. Les fichiers et les autres applications ne voient jamais ces modifications.

Les détails sont dans [Où les modifications sont enregistrées](./editing.md#where-edits-are-saved).

## Photos {#photos}

<Since version="1.9.0" /> **Afficher les souvenirs au-dessus de la chronologie** affiche la rangée de [souvenirs](./library.md#memories) en haut de **Photos**. C’est activé au départ. La vue **Souvenirs** est toujours là.

## Cartes {#maps}

**Afficher une carte OpenStreetMap** ajoute une petite carte à l’emplacement d’une image dans le panneau d’infos. <Since version="1.9.0" /> Elle affiche aussi la [carte de vos photos](./library.md#map) dans **Lieux**. C’est désactivé au départ : la carte est chargée depuis `tile.openstreetmap.org`, qui apprend alors à peu près où vos images ont été prises. Quand c’est désactivé, le panneau affiche les coordonnées et **Ouvrir dans la carte**, qui ouvre le lieu dans votre navigateur.

## Recherche intelligente {#smart-search}

<Since version="1.9.0" /> **Recherche intelligente** vous permet de [chercher selon ce que montrent les images](./library.md#smart-search), sur votre ordinateur et sans serveur. C’est désactivé au départ. L’activer télécharge environ 600 Mo une seule fois (le commutateur indique la taille ; sous Windows et Linux, cela inclut ONNX Runtime), avec une barre de progression, **Annuler** et, après une annulation ou une connexion perdue, **Reprendre**, qui continue là où le téléchargement s’était arrêté. Un téléchargement que vous annulez reste arrêté jusqu’à ce que vous appuyiez sur **Reprendre**, même après un redémarrage. Chaque fichier est vérifié par rapport à sa somme de contrôle avant d’être utilisé ; ensuite la recherche intelligente fonctionne hors ligne. Voir [Confidentialité](./privacy.md#when-you-turn-on-smart-search).

La désactiver demande s’il faut **Supprimer les fichiers** (le téléchargement et ce qui a été trouvé dans vos images) ou **Conserver les fichiers**, pour la réactiver sans télécharger. Sous Windows, la réactiver juste après **Supprimer les fichiers** peut demander un redémarrage de l’application ; le téléchargement démarre alors tout seul. La recherche intelligente demande un PC Windows avec un processeur x64 (avec le Microsoft Visual C++ Redistributable, que la plupart des PC ont), un Mac avec puce Apple ou un PC Linux avec un processeur x64 ; ailleurs, le commutateur est grisé.

## Texte dans les images {#text-in-pictures}

<Since version="1.9.0" /> **Texte dans les images** vous permet de [trouver des images par les mots qu’elles contiennent](./library.md#text-in-pictures), de [copier le texte d’une image](./viewer.md#select-text-in-a-photo) et de voir vos reçus sous [**Documents**](./library.md#views) (les lettres et les formulaires demandent en général aussi la [recherche intelligente](#smart-search)). Le texte est lu et conservé sur cet ordinateur. C’est désactivé au départ. L’activer télécharge environ 31 Mo une seule fois, et sous Windows et Linux ONNX Runtime (environ 7 Mo de plus, 13 Mo sous Linux) sauf si la recherche intelligente l’a déjà apporté. Le téléchargement, ses vérifications, **Annuler**, **Reprendre** et la désactivation fonctionnent comme pour la [recherche intelligente](#smart-search), sur les mêmes ordinateurs.

Les deux commutateurs sont indépendants : en désactiver un, ou supprimer ses fichiers, laisse l’autre fonctionner. **Supprimer les fichiers** supprime aussi le texte trouvé dans vos images.

## Modifications pour le serveur {#changes-for-the-server}

Combien de vos modifications attendent d’être envoyées à votre serveur LibrePhotos, pour les images qui s’y trouvent (voir [Images sur votre serveur LibrePhotos](./editing.md#pictures-on-your-librephotos-server)). **Tout est envoyé** quand aucune n’attend. Les modifications que le serveur a refusées restent ici ; **Réessayer** les envoie une fois de plus.

<Since version="1.8.0" /> Une modification que le serveur fait échouer sans cesse (une erreur du serveur huit fois de suite) et les modifications d’avant la mise à jour vers la 1.8.0 que l’application ne peut pas rattacher au compte auquel vous êtes connecté sont listées comme non envoyées ; l’application n’envoie jamais ces dernières. **Abandonner** supprime toutes les modifications qui ne seront pas envoyées. Être hors ligne, ou avoir un serveur en panne ou occupé, ne compte jamais pour un abandon : ces modifications continuent d’attendre, et sont retentées de moins en moins souvent, au moins toutes les 16 minutes.

## À propos et licences {#about-and-licences}

<Since version="1.7.0" />

La dernière carte, **À propos de LibrePhotos Viewer**, affiche la version de l’application et renvoie vers son **Code source** et sa [politique de confidentialité](./privacy.md).

![La carte À propos de LibrePhotos Viewer en bas des paramètres : la version, la licence MIT, les mentions Adobe DNG et Independent JPEG Group, et les boutons Licences open source, Code source et Politique de confidentialité](/img/shots/desktop/about-card.webp)

**Licences open source** liste chaque composant open source avec lequel l’application est construite, chacun avec le texte de sa licence. La même liste est le fichier `THIRD-PARTY-NOTICES.txt` dans le dossier d’installation de l’application (sur un Mac, à l’intérieur de l’application : clic droit dessus dans Applications, **Afficher le contenu du paquet**, `Contents/Resources` ; sous Linux, `/usr/share/doc/librephotos-viewer/copyright` ou, sous Fedora et openSUSE, dans `/usr/lib/librephotos-viewer`).

![La boîte de dialogue Licences open source avec la liste des composants, leurs licences et l’endroit où se trouve leur code source](/img/shots/desktop/open-source-licences.webp)
