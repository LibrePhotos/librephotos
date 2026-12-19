---
title: "Application de bureau"
description: "L’application de bureau LibrePhotos (aperçu) : une visionneuse d’images rapide pour Windows, macOS et Linux, une bibliothèque de vos propres dossiers, la recherche locale et la sauvegarde vers votre serveur LibrePhotos."
sidebar_position: 26
---

:::note Aperçu
<Since version="1.7.0" /> L’application de bureau est un aperçu : ce qu’elle fait et son apparence peuvent encore changer. Son installateur Windows et son image disque macOS sont fournis avec chaque version de LibrePhotos à partir de la 1.7.0, <Since version="1.9.0" /> ses paquets Linux à partir de la 1.9.0.
:::

L’**application de bureau LibrePhotos** (sa fenêtre s’appelle *LibrePhotos Viewer*) fait deux choses à la fois :

- une **visionneuse d’images** qui ouvre aussitôt les fichiers JPEG, HEIC, AVIF, JPEG XL, PNG, WebP, TIFF et RAW d’appareils photo quand vous double-cliquez dessus dans l’Explorateur, le Finder ou le gestionnaire de fichiers de Linux, et qui vous permet de les noter, de les légender et de les étiqueter, et
- une **bibliothèque** des dossiers que vous choisissez, avec recherche, qui peut les sauvegarder sur votre serveur LibrePhotos.

Pour un aperçu avec des captures d’écran et les téléchargements, voir la [page LibrePhotos Viewer](/viewer).

Elle fonctionne sans serveur. Elle cherche alors par nom de fichier, dossier, date, appareil photo, légende et mot-clé, et, avec la [recherche intelligente](./library.md#smart-search) activée, aussi par ce que montre une image, comme un chien ou une plage. Trouver une personne demande un serveur LibrePhotos (voir [Rechercher](./library.md#searching)). L’application parle anglais, allemand et français ; voir [Langue](./settings.md#language).

Tout ce que vous faites à vos propres images reste sur votre ordinateur et dans les fichiers mêmes des images, donc les autres applications de photos (et le serveur LibrePhotos, s’il analyse les mêmes dossiers) le voient aussi. Quand vous connectez un serveur, l’application affiche aussi ce que le serveur sait d’une image, comme les personnes qui s’y trouvent et ses albums.

| Page | Ce qu’elle couvre |
| --- | --- |
| [Afficher des images](./viewer.md) | Ouvrir des images, parcourir un dossier, zoom, rotation, suppression, diaporama, panneau d’informations, raccourcis clavier |
| [Modifier des photos](./photo-editor.md) | Recadrer et ajuster des photos sans changer le fichier, exporter une copie modifiée |
| [Modifier les détails d’une image](./editing.md) | Favoris, notes en étoiles, légendes, mots-clés et date de prise de vue, et où ces changements sont enregistrés |
| [Bibliothèque et recherche](./library.md) | Ajouter des dossiers, la chronologie, rechercher vos images |
| [Connecter un serveur et sauvegarder](./server.md) | Se connecter, sauvegarder des dossiers, envoyer une image, ce que le serveur ajoute à la visionneuse |
| [Paramètres](./settings.md) | Où les modifications sont enregistrées, cartes, changements en attente pour le serveur |
| [Politique de confidentialité](./privacy.md) | Ce que l’application stocke, ce qu’elle envoie et à qui |

## L’installer {#installing-it}

<Since version="1.7.0" />

Sous Windows, le plus simple est d’obtenir [LibrePhotos Viewer depuis le Microsoft Store](https://apps.microsoft.com/detail/9PPB50KW4X52) : Windows l’installe et le met à jour, et il ne demande aucun droit d’administrateur (voir [La version du Microsoft Store](#the-microsoft-store-build)). Pour utiliser plutôt l’installateur de GitHub :

1. Téléchargez [**librephotos-desktop-windows-x64-setup.exe**](https://github.com/LibrePhotos/librephotos/releases/latest/download/librephotos-desktop-windows-x64-setup.exe) depuis la dernière version (Windows 10 ou 11, 64 bits). Le même fichier s’y trouve sous le nom `librephotos-desktop-<version>-windows-x64-setup.exe`, à côté de `SHA256SUMS-desktop` pour vérifier le téléchargement : dans PowerShell, `Get-FileHash .\librephotos-desktop-windows-x64-setup.exe` doit afficher le SHA-256 indiqué pour lui.
2. Lancez-le. Windows peut afficher **Windows a protégé votre ordinateur**, car l’installateur n’est pas encore signé : cliquez sur **Informations complémentaires**, puis sur **Exécuter quand même**.
3. Choisissez pour qui l’application est installée. **Install just for me** ne demande aucun droit d’administrateur et installe dans `%LOCALAPPDATA%\Programs\LibrePhotos Viewer`. **Install for anyone using this computer** demande un administrateur et installe dans `C:\Program Files\LibrePhotos Viewer`. Dans les deux cas, **LibrePhotos Viewer** est ajouté au menu Démarrer.

<Since version="1.8.0" /> L’icône du Viewer a des traits noirs sur fond blanc. LibrePhotos lui-même, le programme qui affiche vos photos dans le navigateur, a des traits blancs sur fond noir. Jusqu’à la 1.7.0, les deux avaient la même icône.

Lancée sans image, l’application ouvre la bibliothèque. Lancée avec un fichier (ou avec une image sur laquelle vous avez double-cliqué une fois l’application devenue votre visionneuse par défaut), elle ouvre cette image.

L’installateur ne change jamais l’application qui ouvre vos images ; c’est vous qui choisissez. Pour faire de LibrePhotos Viewer la visionneuse avec laquelle Windows ouvre les images :

- **Installé pour tous les utilisateurs de cet ordinateur :** cliquez sur **Choose LibrePhotos Viewer as your photo viewer** sur la dernière page de l’installateur, ou choisissez plus tard **Définir comme visionneuse de photos par défaut** dans le menu **⋮** de la visionneuse. Les deux ouvrent les paramètres **Applications par défaut** de Windows sur la page de l’application, qui liste chaque format d’image et RAW qu’elle lit avec l’application qui l’ouvre aujourd’hui. Cliquez sur un format et choisissez **LibrePhotos Viewer** ; Windows demande une fois par format.
- **Installé juste pour vous :** Windows peut ne pas afficher la page de l’application dans **Applications par défaut** avant que vous ne vous déconnectiez puis reconnectiez. Jusque-là, faites un clic droit sur une image, choisissez **Ouvrir avec** → **Choisir une autre application** → **Choisir une application sur ce PC**, sélectionnez `%LOCALAPPDATA%\Programs\LibrePhotos Viewer\librephotos-viewer.exe` et cliquez sur **Toujours**, une fois par format.

Pour mettre à jour, lancez l’installateur de la version plus récente ; votre bibliothèque, vos paramètres et vos modifications restent. Pour supprimer l’application, utilisez **Paramètres** → **Applications** → **Applications installées** → **LibrePhotos Viewer** → **Désinstaller** ; cochez **Delete the application data** pour supprimer aussi la bibliothèque, les caches et les paramètres (voir ci-dessous). Vos images et leurs fichiers annexes ne sont jamais supprimés.

Pour les autres systèmes, voir [Sur un Mac](#on-a-mac) et [Sous Linux](#on-linux). Pour compiler l’application vous-même, voir [Développement : application de bureau](../../development/desktop.md).

### La version du Microsoft Store {#the-microsoft-store-build}

<Since version="1.7.0" /> Obtenez-la depuis le [Microsoft Store](https://apps.microsoft.com/detail/9PPB50KW4X52), ou cherchez **LibrePhotos Viewer** dans l’application Store. La version du Store est la même application ; Windows l’installe, la met à jour et la supprime, et elle ne demande aucun droit d’administrateur.

- **En faire votre visionneuse de photos :** la version du Store ne change pas non plus l’application qui ouvre vos images. Choisissez **Définir comme visionneuse de photos par défaut** dans le menu **⋮** de la visionneuse, ou allez dans **Paramètres** → **Applications** → **Applications par défaut** → **LibrePhotos Viewer**, et choisissez-la pour les formats voulus. Elle figure aussi sous **Ouvrir avec**.
- **Passer de l’installateur à celle-ci :** gardez la version de l’installateur installée jusqu’à ce que vous ayez lancé une fois la version du Store. À son premier démarrage, la version du Store copie votre bibliothèque, votre index de recherche et vos paramètres depuis la version de l’installateur (une seule fois ; les caches sont reconstruits), et vous restez connecté à votre serveur. Désinstallez ensuite la version de l’installateur. Laissez **Delete the application data** décoché pour garder sa copie de la bibliothèque, ou cochez-le pour supprimer cette copie. À partir de là, les deux copies sont séparées.
- **Les deux installées :** cela fonctionne, mais **Ouvrir avec** liste LibrePhotos Viewer deux fois et une seule des deux tourne à la fois : une image que vous ouvrez avec l’autre apparaît dans celle qui tourne déjà.
- **La supprimer** depuis **Paramètres** → **Applications** → **Applications installées** supprime avec elle la bibliothèque, les caches et les paramètres de la version du Store. Vos images et leurs fichiers annexes restent.

### Sur un Mac {#on-a-mac}

<Since version="1.7.0" />

1. Téléchargez [**librephotos-desktop-macos-universal.dmg**](https://github.com/LibrePhotos/librephotos/releases/latest/download/librephotos-desktop-macos-universal.dmg) depuis la dernière version (macOS 12 ou plus récent, Apple silicon et Intel). Le même fichier s’y trouve sous le nom `librephotos-desktop-<version>-macos-universal.dmg`, à côté de `SHA256SUMS-desktop-macos` : dans Terminal, `shasum -a 256 ~/Downloads/librephotos-desktop-macos-universal.dmg` doit afficher le SHA-256 indiqué pour lui.
2. Ouvrez-le et faites glisser **LibrePhotos Viewer** sur **Applications**, puis éjectez l’image disque. <Since version="1.9.0" /> La fenêtre qui s’ouvre montre l’application, une flèche et le dossier Applications.
3. Lancez LibrePhotos Viewer depuis Applications ou Launchpad. L’application est signée avec l’identifiant Apple Developer ID du projet et notarisée par Apple : macOS demande donc seulement, la première fois, si vous voulez ouvrir une application téléchargée depuis Internet : cliquez sur **Ouvrir**.

L’installation ne change jamais l’application qui ouvre vos images. Pour ouvrir une image avec la visionneuse, faites un clic droit dessus dans le Finder et choisissez **Ouvrir avec** → **LibrePhotos Viewer** ; déposer une image sur l’icône de l’application dans le Dock fonctionne aussi. Pour en faire l’application d’un format, sélectionnez une image, choisissez **Fichier** → **Lire les informations**, choisissez **LibrePhotos Viewer** sous **Ouvrir avec** et cliquez sur **Tout modifier** ; macOS demande une fois par format. Une image que vous ouvrez pendant que l’application tourne va dans la même fenêtre.

La première fois que vous ouvrez une image depuis votre Bureau, vos Documents ou vos Téléchargements, ou depuis une carte mémoire ou un lecteur réseau, macOS demande si LibrePhotos Viewer peut y accéder. Autorisez-le, sinon l’application ne peut pas afficher l’image.

Pour mettre à jour, installez de la même façon la nouvelle image disque et remplacez l’application. Pour supprimer l’application, faites glisser **LibrePhotos Viewer** depuis Applications vers la Corbeille. macOS garde les données de l’application ; pour les supprimer aussi, supprimez ces dossiers (dans le Finder, **Aller** → **Aller au dossier**) : `~/Library/Application Support/com.librephotos.viewer`, `~/Library/Caches/com.librephotos.viewer`, `~/Library/WebKit/com.librephotos.viewer`, `~/Library/HTTPStorages/com.librephotos.viewer`, `~/Library/Saved Application State/com.librephotos.viewer.savedState` et le fichier `~/Library/Preferences/com.librephotos.viewer.plist`. Vos images et leurs fichiers annexes ne s’y trouvent jamais.

### La version du Mac App Store {#the-mac-app-store-build}

<Since version="1.7.0" /> L’application est en préparation pour le Mac App Store et n’y figure pas encore. La version de l’App Store est la même application dans l’App Sandbox d’Apple : l’App Store l’installe et la met à jour, et elle ne peut lire que les images et les dossiers que vous lui donnez.

- **Une image que vous ouvrez depuis le Finder** s’affiche d’abord seule, car le bac à sable ne donne à l’application que ce fichier. Cliquez sur **Afficher tout le dossier** et choisissez le dossier (il est déjà sélectionné) pour voir les autres images qu’il contient ; l’application se souvient ensuite du dossier. Les images de votre dossier Images affichent leur dossier tout de suite.
- **Les dossiers de la bibliothèque** que vous ajoutez sont mémorisés de la même façon.
- <Since version="1.8.0" /> **Un dossier que l’application ne peut pas ouvrir** au démarrage, par exemple sur un disque non branché, reste mémorisé et est rouvert au démarrage suivant. Laisser débranché un disque ou un partage réseau que macOS montre sous `/Volumes` ne fait pas oublier ses dossiers à l’application. Tout autre dossier qui ne peut pas être ouvert, y compris sur un disque monté ailleurs, est oublié après au moins 10 démarrages et 30 jours ; il ne vous reste alors qu’à choisir de nouveau le dossier.
- **Ses données sont séparées** de celles de la version téléchargée : elles se trouvent dans `~/Library/Containers/com.librephotos.viewer`, et elle démarre avec une bibliothèque vide et sans connexion. Ajoutez vos dossiers et connectez-vous de nouveau ; vos modifications sont dans les fichiers annexes des images, donc les deux versions les voient. Si les deux sont installées, le Finder peut ouvrir une image avec l’une ou l’autre ; gardez-en une.
- **La supprimer** : faites-la glisser depuis Applications vers la Corbeille (ou maintenez-la dans Launchpad et cliquez sur la croix). Supprimez `~/Library/Containers/com.librephotos.viewer` pour supprimer aussi ses données.

### Sous Linux {#on-linux}

<Since version="1.9.0" /> L’application fonctionne sur les ordinateurs Intel et AMD 64 bits (x86_64). Choisissez un fichier de la dernière version :

| Votre système | Fichier |
| --- | --- |
| Ubuntu 22.04 ou plus récent, Debian 12 ou plus récent, Linux Mint 21 ou plus récent, et les systèmes qui en dérivent | [**librephotos-desktop-linux-x64.deb**](https://github.com/LibrePhotos/librephotos/releases/latest/download/librephotos-desktop-linux-x64.deb) |
| Fedora, openSUSE Tumbleweed | [**librephotos-desktop-linux-x64.rpm**](https://github.com/LibrePhotos/librephotos/releases/latest/download/librephotos-desktop-linux-x64.rpm) |
| Tout autre système avec glibc 2.35 ou plus récent, ou quand vous ne voulez rien installer | [**librephotos-desktop-linux-x64.AppImage**](https://github.com/LibrePhotos/librephotos/releases/latest/download/librephotos-desktop-linux-x64.AppImage) |

Les mêmes fichiers s’y trouvent sous les noms `librephotos-desktop-<version>-linux-x64.deb`, `.rpm` et `.AppImage`. Pour vérifier un téléchargement, placez à côté de lui `SHA256SUMS-desktop-linux` de la version et lancez `sha256sum --check --ignore-missing SHA256SUMS-desktop-linux`.

**Installation.** Ouvrez un terminal dans le dossier du téléchargement :

- Ubuntu, Debian, Mint : `sudo apt install ./librephotos-desktop-linux-x64.deb`
- Fedora : `sudo dnf install ./librephotos-desktop-linux-x64.rpm`
- openSUSE : `sudo zypper install --allow-unsigned-rpm ./librephotos-desktop-linux-x64.rpm`
- AppImage : rendez-le exécutable (`chmod +x librephotos-desktop-linux-x64.AppImage`) et lancez-le. Pour l’ajouter au menu de votre bureau, utilisez un outil comme [Gear Lever](https://flathub.org/apps/it.mijorus.gearlever).

**LibrePhotos Viewer** se trouve alors dans le menu de votre bureau, et votre gestionnaire de fichiers le propose sous **Ouvrir avec**. `librephotos-viewer picture.jpg` ouvre une image depuis un terminal. Une image que vous ouvrez pendant que l’application tourne va dans la même fenêtre.

**En faire votre visionneuse de photos.** L’installation ne change jamais l’application qui ouvre vos images. Choisissez **Définir comme visionneuse de photos par défaut** dans le menu **⋮** de la visionneuse pour en faire l’application par défaut de chaque format d’image et RAW qu’elle lit, ou choisissez-la pour un format dans les réglages **Ouvrir avec** de votre gestionnaire de fichiers. L’AppImage ne peut pas le faire elle-même ; utilisez votre gestionnaire de fichiers.

**HEIC et AVIF.** L’application les ouvre avec la bibliothèque libheif. Ubuntu, Debian et Mint l’installent avec l’application, et l’AppImage apporte sa propre copie. Fedora et openSUSE ouvrent l’AVIF mais pas le HEIC, le format des photos d’iPhone, à cause de brevets ; [ajoutez les codecs](#codecs) ou utilisez l’AppImage. L’application vous prévient quand un décodeur manque.

**Les vidéos** sont lues avec les modules GStreamer de votre système, qu’Ubuntu, Debian et Mint installent avec l’application. Fedora et openSUSE omettent des formats de vidéos de téléphone comme HEVC, et l’AppImage elle-même ne lit que le WebM. Pour toute autre vidéo, l’application utilise le programme [ffmpeg](https://ffmpeg.org) de votre ordinateur. Quand il manque, ou qu’il ne peut pas lire la vidéo, l’application affiche la commande qui installe le bon pour votre système : copiez-la, exécutez-la dans un terminal et revenez à l’application. La vidéo se lit alors ; vous n’avez rien à redémarrer. Cela fonctionne aussi pour les vidéos de votre serveur LibrePhotos. Si une vidéo lue avec ffmpeg ne démarre pas dans les 10 secondes, l’application la relance une fois, et si cela échoue encore, elle indique qu’elle ne peut pas lire la vidéo. Les vidéos lues avec ffmpeg sont affichées sur 1280 pixels de large au plus et à 30 images par seconde au plus, pour qu’elles se lisent aussi de façon fluide sur des ordinateurs plus lents.

**Mise à jour.** Installez de la même façon le nouveau `.deb` ou `.rpm` ; votre bibliothèque, vos paramètres et vos modifications restent. L’AppImage sait où sont ses mises à jour : Gear Lever et [AppImageUpdate](https://github.com/AppImageCommunity/AppImageUpdate) ne téléchargent que ce qui a changé.

**Suppression.** `sudo apt remove librephotos-viewer`, `sudo dnf remove librephotos-viewer` ou `sudo zypper remove librephotos-viewer` ; supprimez le fichier AppImage. Les données de l’application restent ; pour les supprimer aussi, supprimez les dossiers `~/.local/share/com.librephotos.viewer` et `~/.cache/com.librephotos.viewer`. Vos images et leurs fichiers annexes ne s’y trouvent jamais.

**Si la fenêtre reste vide** ou scintille, souvent avec une carte graphique NVIDIA, lancez l’application avec `WEBKIT_DISABLE_DMABUF_RENDERER=1 librephotos-viewer`.

#### Codecs pour Fedora et openSUSE {#codecs}

Ce sont les commandes que l’application affiche pour les vidéos, et ce dont les photos HEIC ont besoin. Pour le HEIC, relancez ensuite l’application.

Sous Fedora, la première commande active [RPM Fusion](https://rpmfusion.org/Configuration). Le ffmpeg de Fedora lui-même (`ffmpeg-free`) ne sait pas lire le HEVC, donc la seconde le remplace. Elle ajoute aussi le HEIC :

```bash
sudo dnf install https://mirrors.rpmfusion.org/free/fedora/rpmfusion-free-release-$(rpm -E %fedora).noarch.rpm
sudo dnf install --allowerasing ffmpeg libheif-freeworld
```

Sous openSUSE, `opi` les prend dans le dépôt Packman :

```bash
sudo zypper install opi
opi codecs
```

Pour les photos HEIC, installez ensuite un paquet de plus :

```bash
sudo zypper install libheif-ffmpeg
```

## Où l’application garde ses données {#where-the-app-keeps-its-data}

| Quoi | Où |
| --- | --- |
| La bibliothèque, l’index de recherche et les paramètres | `%LOCALAPPDATA%\com.librephotos.viewer\local.db` ; pour la [version du Microsoft Store](#the-microsoft-store-build) `%LOCALAPPDATA%\Packages\<LibrePhotos Viewer's package>\LocalCache\Local\com.librephotos.viewer\local.db` |
| Les miniatures et les tuiles de zoom | `%LOCALAPPDATA%\com.librephotos.viewer\cache` et `tiles` |
| Votre connexion au serveur | l’adresse du serveur et l’utilisateur dans `settings.json` à côté de la base ; le jeton de connexion dans le Gestionnaire d’identification Windows, sur un Mac dans le trousseau de session, sous Linux dans le trousseau de votre bureau (GNOME Keyring, KWallet ou un autre Secret Service) |
| Les notes, légendes, mots-clés et dates que vous modifiez | à côté de chaque image dans un fichier annexe XMP par défaut, voir [Où les modifications sont enregistrées](./editing.md#where-edits-are-saved) |

Sur un Mac, la bibliothèque et les paramètres se trouvent dans `~/Library/Application Support/com.librephotos.viewer` et les miniatures et tuiles dans `~/Library/Caches/com.librephotos.viewer` (pour la [version du Mac App Store](#the-mac-app-store-build), les deux dans `~/Library/Containers/com.librephotos.viewer/Data`), sous Linux dans `~/.local/share/com.librephotos.viewer` et `~/.cache/com.librephotos.viewer` (ou sous `$XDG_DATA_HOME` et `$XDG_CACHE_HOME`). Supprimer le dossier réinitialise l’application ; vos images et leurs fichiers annexes n’y sont pas. Le programme lui-même se trouve dans un dossier séparé (`%LOCALAPPDATA%\Programs\LibrePhotos Viewer` quand il est installé juste pour vous, `C:\Program Files\LibrePhotos Viewer` quand il est installé pour tous), donc une mise à jour ou une désinstallation ne touche jamais aux données, sauf si vous le demandez.
