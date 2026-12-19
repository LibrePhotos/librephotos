---
title: "LibrePhotos pour Linux"
description: "LibrePhotos sur un bureau Linux, pas à pas : l’installation en une commande, le premier démarrage, l’icône dans le tableau de bord, la fermeture, votre dossier de photos, la mise à jour, la sauvegarde et la suppression. Pour les administrateurs : commandes, ports et fichiers."
sidebar_position: 6.5
---

<Since version="1.9.0" /> Cette page concerne le programme pour votre propre ordinateur Linux. Pour un NAS ou un serveur
toujours allumé, utilisez [Docker](index.md#docker).

:::tip Installer
Ouvrez un terminal, collez cette ligne et appuyez sur Entrée :

```bash
curl -fsSL https://github.com/LibrePhotos/librephotos/releases/latest/download/install-linux.sh | sh
```

Pour Ubuntu 22.04, Debian 12, Fedora 36, openSUSE Tumbleweed, Arch et les autres systèmes de cet âge ou plus récents, sur un
ordinateur avec un processeur Intel, AMD ou ARM (64 bits).
:::

## Qu’est-ce que c’est ? {#what-it-is}

LibrePhotos garde votre bibliothèque de photos sur votre ordinateur. Il lit vos photos, reconnaît ce qu’elles montrent et vous permet
de les chercher, par exemple « chien » ou « plage ».

Vous utilisez LibrePhotos dans votre navigateur web. Vos photos restent sur votre ordinateur, et LibrePhotos ne les envoie pas sur internet. Quand
vous fermez le navigateur, LibrePhotos continue de fonctionner, voir [Où est LibrePhotos ?](#panel-icon)

Si vous voulez seulement regarder les images de vos dossiers, sans les chercher selon ce qu’elles montrent, [LibrePhotos
Viewer](../user-guide/desktop/index.md) suffit. [De quel programme ai-je besoin ?](/download) vous aide à choisir.

## Comment l’installer ? {#installing}

Utilisez la commande ci-dessus, avec votre propre compte et sans `sudo`. Elle télécharge LibrePhotos (environ 200 Mo), vérifie le téléchargement, le place dans
`.local/opt/librephotos` dans votre dossier personnel et ajoute **LibrePhotos** à votre menu des applications. Ensuite, elle ouvre LibrePhotos.

Rien ne change en dehors de votre dossier personnel. Les autres personnes qui ont un compte sur cet ordinateur l’installent pour elles-mêmes.

Vous pouvez d’abord [lire le script](https://github.com/LibrePhotos/librephotos/blob/dev/apps/backend/linux/install.sh), ou
[l’installer à la main](#by-hand).

## Que se passe-t-il à la première ouverture ? {#running-it}

LibrePhotos s’ouvre tout seul. Le premier démarrage prend une minute ou deux. La page indique **LibrePhotos se
prépare** et se transforme en LibrePhotos quand c’est fini.

![La page que LibrePhotos affiche au premier démarrage : LibrePhotos se prépare. C’est le premier démarrage. Cela prend une minute ou deux. LibrePhotos s’ouvre ensuite ici tout seul.](/img/guide/first-start-getting-ready.webp)

Si la page indique autre chose, voir [Que faire s’il ne démarre pas ?](#if-it-does-not-start)

Ensuite, LibrePhotos pose trois questions courtes :

1. Ce que vous voulez faire avec vos photos.
2. Votre nom et un mot de passe. Vous vous connectez avec eux.
3. Où se trouvent vos photos, voir [Quel dossier choisir ?](#photo-folder)

LibrePhotos lit ensuite vos photos. Les premières apparaissent après quelques secondes, et les autres suivent toutes seules.
[Premiers pas](../user-guide/first-steps.md#first-time-setup-wizard) en dit plus sur les questions.

Pour reconnaître ce qui figure sur vos photos, LibrePhotos télécharge environ 1 Go une seule fois. Ensuite, vous pouvez saisir ce que vous
cherchez dans la zone de recherche en haut.

## Où est LibrePhotos ? Je ne vois aucune fenêtre. {#panel-icon}

LibrePhotos fonctionne en arrière-plan et affiche ses pages dans votre navigateur. Son icône, le logo LibrePhotos, se trouve dans le tableau de bord,
à côté de l’horloge. Faites un clic droit dessus pour voir son menu :

- En haut, en gris, ce que fait LibrePhotos, par exemple **LibrePhotos est en cours d’exécution**.
- **Ouvrir mes photos** ouvre LibrePhotos dans votre navigateur.
- **Démarrer avec l’ordinateur**, voir [LibrePhotos doit-il démarrer avec mon ordinateur ?](#start-at-login)
- **Aide** ouvre cette page.
- **Plus** contient **Rechercher des mises à jour**, **Ouvrir le dossier de données** et **Ouvrir les journaux**.
- **Quitter LibrePhotos**.

KDE Plasma, Xfce, Cinnamon, MATE, LXQt et Ubuntu affichent l’icône. GNOME sur Fedora, Debian et Arch n’a pas de place pour
de telles icônes, sauf si vous installez l’extension [AppIndicator and KStatusNotifierItem
Support](https://extensions.gnome.org/extension/615/appindicator-support/). Vous n’avez pas besoin de l’icône : LibrePhotos lui-même
propose tout ce qui se trouve dans son menu.

## Comment quitter LibrePhotos ? {#quitting}

Cliquez sur le bouton rond avec vos initiales en haut à droite de LibrePhotos et choisissez **Quitter LibrePhotos**, ou choisissez-le
dans le menu de l’icône du tableau de bord.

La page indique alors **LibrePhotos est fermé** et comment le rouvrir. LibrePhotos demande d’abord confirmation quand il
travaille encore sur vos photos ou quand des photos sont encore en cours d’envoi. Seuls les administrateurs, comme la personne qui a installé
LibrePhotos, voient cet élément, et seulement dans un navigateur sur cet ordinateur.

Fermer le navigateur ne quitte pas LibrePhotos. Fermer votre session sur l’ordinateur, si.

## Comment le rouvrir ? {#opening-again}

Cliquez sur **LibrePhotos** dans votre menu des applications. Cela fonctionne aussi quand LibrePhotos est déjà ouvert. Ou tapez `librephotos` dans un
terminal.

Si vous ouvrez un favori de LibrePhotos alors qu’il est fermé, la page indique **LibrePhotos est fermé** et comment l’ouvrir.
Elle reprend toute seule dès que LibrePhotos fonctionne de nouveau.

## Quel dossier choisir ? {#photo-folder}

La liste affiche votre dossier Images, chaque disque connecté avec son nom, vos dossiers Bureau, Documents et Téléchargements,
et les autres dossiers de votre dossier personnel. Cliquez sur le dossier qui contient vos photos. Les dossiers qu’il contient sont inclus.

Vous pourrez choisir un autre dossier plus tard dans **Administration > Utilisateurs**.

### Mes photos sont sur un disque externe {#external-drive}

Branchez le disque et ouvrez-le une fois dans votre gestionnaire de fichiers, pour que Linux le connecte. Il apparaît dans la liste après quelques
secondes. Cliquez sur le dossier qui contient vos photos.

Vous pouvez ensuite débrancher le disque. Vous pouvez toujours parcourir vos photos et les chercher, car LibrePhotos
en garde des copies plus petites sur votre ordinateur. Voir [Photos sur un disque
externe](../user-guide/library.md#external-drive).

## LibrePhotos doit-il démarrer avec mon ordinateur ? {#start-at-login}

C’est à vous de décider. Ce n’est pas activé tant que vous ne l’activez pas. Quand vous ouvrez LibrePhotos pour la deuxième fois et qu’il contient des photos, il
vous pose la question une fois : **Ouvrir LibrePhotos automatiquement au démarrage de l’ordinateur ?**

Vous pouvez le modifier à tout moment :

- dans le menu de l’icône du tableau de bord, avec **Démarrer avec l’ordinateur**, ou
- dans **Administration** sous **Paramètres du site**, avec **Ouvrir LibrePhotos automatiquement au démarrage de cet ordinateur**.

Quand il démarre avec votre ordinateur, il n’ouvre pas votre navigateur.

## Que faire s’il ne démarre pas ? {#if-it-does-not-start}

La page dans votre navigateur indique ce qui s’est passé. Vos photos sont en sécurité dans tous ces cas.

| La page indique | Que faire |
| --- | --- |
| **LibrePhotos n’a pas pu démarrer** | Ouvrez **LibrePhotos** de nouveau. La même page reprend alors toute seule. Si elle indique la même chose, redémarrez l’ordinateur et réessayez. |
| **LibrePhotos n’est plus ouvert** | Il a été fermé, ou il s’est arrêté tout seul. Ouvrez **LibrePhotos** de nouveau. |
| **Il n’y a pas assez d’espace libre sur cet ordinateur** | Supprimez ce dont vous n’avez plus besoin et ouvrez **LibrePhotos** de nouveau. |
| **Un autre programme gêne** | Redémarrez l’ordinateur et ouvrez **LibrePhotos** avant les autres programmes. Si le problème persiste, voir [Utiliser un autre port](#using-another-port). |

S’il ne démarre toujours pas, la raison se trouve vers la fin du fichier `console.log` dans le dossier
`~/.local/share/LibrePhotos/logs`. Si vous avez rouvert LibrePhotos depuis, elle se trouve dans `console.previous.log`.

Pour demander de l’aide, envoyez la fin de ce fichier avec votre question. Lisez-la d’abord : elle peut contenir des noms de
vos photos et de vos dossiers.

## Puis-je voir mes photos sur mon téléphone ? {#other-devices}

LibrePhotos ne s’ouvre que sur cet ordinateur tant que vous n’autorisez pas d’autres appareils. Pour un téléphone, une tablette ou un autre ordinateur de votre réseau
domestique :

1. Cliquez sur l’icône de téléphone (**Téléphone et famille**) en haut à droite sur cet ordinateur.
2. Cliquez sur **L’ouvrir aux autres appareils**.
3. Pointez l’appareil photo de votre téléphone vers le code sur la page, et connectez-vous avec votre nom et votre mot de passe. La page
   explique aussi comment [sauvegarder le téléphone](../user-guide/other-devices.md#back-up-your-phone).

Si le téléphone ne trouve rien, un pare-feu est peut-être en cause. Ouvrez-y le port de LibrePhotos :

```bash
sudo ufw allow 8000/tcp                                             # Ubuntu
sudo firewall-cmd --permanent --add-port=8000/tcp && sudo firewall-cmd --reload   # Fedora, openSUSE
```

[Téléphone et autres appareils](../user-guide/other-devices.md) explique comment le refermer.

## J’ai oublié mon mot de passe {#forgotten-password}

Ouvrez un terminal, tapez ceci avec le nom que vous utilisez pour vous connecter, et choisissez-en un nouveau :

```bash
librephotos manage changepassword heinz
```

## Comment mettre à jour ? {#updating}

Une mise à jour remplace le programme et garde votre bibliothèque : vos photos, albums, personnes, utilisateurs et réglages sont tous toujours
là ensuite.

### Mettre à jour depuis LibrePhotos {#update-from-the-app}

Quand une version plus récente est disponible, l’**Administration** affiche une carte **Mise à jour disponible**, et le menu de l’icône du tableau de bord
contient un élément de mise à jour.

1. Cliquez sur **Télécharger la mise à jour** sur la carte. LibrePhotos télécharge la nouvelle version tout en continuant de fonctionner.
2. Quand elle est prête, cliquez sur **Redémarrer pour mettre à jour**. Si LibrePhotos travaille encore sur vos photos, il demande d’abord confirmation. Ce
   travail reprend après le redémarrage.
3. LibrePhotos se ferme, met la nouvelle version en place et s’ouvre de nouveau. La page de votre navigateur se recharge toute seule.

### Mettre à jour avec la commande {#update-by-hand}

Quittez LibrePhotos et exécutez de nouveau la [commande d’installation](#installing).

### Revenir à la version précédente {#going-back}

1. Quittez LibrePhotos.
2. Échangez les deux dossiers du programme :

   ```bash
   cd ~/.local/opt
   mv librephotos librephotos-new
   mv librephotos-old librephotos
   ```

3. Si la nouvelle version a mis à jour la base de données, remettez la copie d’avant la mise à jour : la plus récente
   dans `db/backups` du dossier de données, comme l’explique [Restaurer une sauvegarde](upgrading.md#restore).
4. Ouvrez **LibrePhotos**.

## Comment sauvegarder ma bibliothèque ? {#backing-up}

Vos photos restent dans vos propres dossiers : sauvegardez-les comme d’habitude. Ce que LibrePhotos sait à leur sujet, comme les
albums, les noms des personnes et les favoris, se trouve dans son dossier de données.

1. Quittez LibrePhotos.
2. Copiez le dossier `~/.local/share/LibrePhotos`, par exemple sur un disque externe. Dans votre gestionnaire de fichiers, appuyez sur
   **Ctrl+H** dans votre dossier personnel pour voir `.local`.

Le dossier `db` et `protected_media/secret.key` qu’il contient sont les éléments que vous ne pouvez pas retrouver en relisant vos photos
de nouveau.

## Comment supprimer LibrePhotos ? {#uninstalling}

```bash
~/.local/opt/librephotos/uninstall.sh
```

Cela quitte LibrePhotos et supprime le programme, son entrée dans le menu des applications et son démarrage avec l’ordinateur.

Vos photos dans vos propres dossiers ne sont pas touchées. Votre bibliothèque reste dans `~/.local/share/LibrePhotos`, si bien que LibrePhotos la
retrouve quand vous l’installez de nouveau plus tard. Pour supprimer aussi la bibliothèque, ajoutez `--delete-data`.

## Pour les administrateurs {#administrators}

Le reste de cette page est technique. Vous n’en avez pas besoin pour utiliser LibrePhotos.

### Ce que contient le programme {#inside-the-program}

C’est le même programme que les apps [Windows](windows-standalone.md) et [Mac](macos.md) : le serveur d’API, le frontend web,
les workers de tâches, chaque service d’apprentissage automatique, ExifTool et ffmpeg, compilés avec
[Nuitka](https://nuitka.net/), si bien qu’aucun Python, Docker ni serveur de base de données n’a besoin d’être installé. La base de données est SQLite.
Il répond sur `http://127.0.0.1:8000/`, ou sur [une autre adresse](#using-another-port) quand un autre programme utilise celle-ci.

Il requiert glibc 2.35 ou plus récent, donc il ne fonctionne pas sur Alpine, ainsi que Perl, le langage dans lequel ExifTool est écrit. Presque tous les bureaux Linux
ont Perl, et le script d’installation le vérifie. ffmpeg est la version minimale propre à LibrePhotos, sous licence GPL
(version 2 ou ultérieure).

Les notifications, le menu du tableau de bord et les pages que LibrePhotos affiche pendant son démarrage utilisent la langue de votre
ordinateur, en anglais, en allemand ou en français pour l’instant. `LIBREPHOTOS_LANGUAGE=en`, `=de` ou `=fr` la remplace.

### Où vont les choses {#where-things-go}

| Quoi | Où |
| --- | --- |
| Le programme | `~/.local/opt/librephotos` |
| La base de données, les miniatures, les modèles, la clé secrète | `~/.local/share/LibrePhotos` |
| Les journaux (`console.log`, `update.log`, ...) | `~/.local/share/LibrePhotos/logs` |
| Le port utilisé quand 8000 est pris | `web-port.json` dans le dossier de données |
| L’entrée du menu des applications et ses icônes | `~/.local/share/applications/com.librephotos.server.desktop`, `~/.local/share/icons/hicolor` |
| La commande | `~/.local/bin/librephotos` |
| Démarrer avec l’ordinateur | `~/.config/autostart/com.librephotos.server.desktop` |
| Vos photos | là où elles sont ; LibrePhotos ne les déplace pas et ne les copie pas |

`XDG_DATA_HOME` et `XDG_CONFIG_HOME` déplacent ces dossiers.

### Installer à la main {#by-hand}

Chaque version contient `librephotos-linux-x64.zip` et `librephotos-linux-arm64.zip`, chacun aussi avec la version dans son nom,
et leurs sommes de contrôle dans `SHA256SUMS-linux-x64` et `SHA256SUMS-linux-arm64` :

```bash
sha256sum -c SHA256SUMS-linux-x64 --ignore-missing
unzip librephotos-linux-x64.zip -d ~/.local/opt
~/.local/opt/librephotos/librephotos app-menu on
```

`app-menu on` ajoute l’entrée du menu des applications et la commande `librephotos`, et `app-menu off` les supprime.

Le script d’installation accepte `--version=1.9.0` pour une version précise et `--no-start`. `LIBREPHOTOS_FOLDER` choisit un autre
dossier :

```bash
curl -fsSL https://github.com/LibrePhotos/librephotos/releases/latest/download/install-linux.sh | LIBREPHOTOS_FOLDER=/opt/photos/librephotos sh
```

### Exécuter une commande {#running-a-command}

```bash
librephotos --help
librephotos manage createadmin admin admin@example.com
librephotos --data-dir /mnt/photos/LibrePhotos run
librephotos start-at-login on
```

Quittez d’abord LibrePhotos quand vous le lancez à la main, ou utilisez un autre dossier de données. `manage <command>` exécute n’importe quelle commande
`manage.py` sur le même dossier de données ; les options comme `--data-dir` se placent avant `manage`. Si votre shell ne trouve pas
`librephotos`, fermez puis rouvrez votre session, ou utilisez `~/.local/bin/librephotos`.

Sans bureau, par exemple par SSH, LibrePhotos démarre sans icône et sans ouvrir de navigateur. Pour un
ordinateur toujours allumé, [Docker](index.md#docker) est le meilleur choix.

### Utiliser un autre port {#using-another-port}

LibrePhotos affiche ses pages sur le port 8000. Quand un autre programme utilise ce port, LibrePhotos en prend un libre tout seul,
ouvre la bonne adresse et garde ce port pour la fois suivante. [La façon dont le port est
choisi](windows-administrators.md#using-another-port) est la même que sous Windows.

Pour choisir le port vous-même, par exemple pour un favori qui ne doit jamais changer :

```bash
librephotos run --port 8080
```

LibrePhotos ne remplace jamais un port que vous avez indiqué : quand il est pris, LibrePhotos le dit et ne démarre pas. Les services ont
leurs propres ports, à partir de 8001 ; les variables `SIDECAR_PORT_*` de [Variables d’environnement](environment-variables.md)
les déplacent.

### Les fichiers d’une mise à jour {#update-files}

LibrePhotos télécharge la version depuis GitHub et la vérifie avec les sommes de contrôle de la version. À côté du dossier du programme :

- Le téléchargement va dans `librephotos-1.9.1.partial` et est décompressé dans `librephotos-1.9.1`.
- Avec **Redémarrer pour mettre à jour**, `librephotos` est renommé en `librephotos-old` et le nouveau dossier en `librephotos`. Le menu des applications,
  la commande et le démarrage avec l’ordinateur continuent de lancer le même chemin.
- `librephotos-old` reste comme moyen de [revenir à la version précédente](#going-back). Chaque mise à jour écrit `update.log` dans le
  dossier des journaux.

La carte renvoie plutôt aux étapes à la main quand LibrePhotos ne peut pas écrire à côté de son dossier, ou quand le dossier de données ou un
dossier de photos se trouve à l’intérieur.

### Venir de Docker {#coming-from-docker}

Il n’y a pas d’importation depuis une installation Docker : la base de données enregistre les chemins des photos tels que le conteneur les voit
(`/data/...`). Vous pouvez commencer avec une bibliothèque vide et analyser de nouveau les mêmes dossiers. Les photos, les dates, les lieux, les objets et
les visages reviennent depuis les fichiers, mais les albums, les noms de visages, les favoris et les autres modifications faites dans LibrePhotos, non.

### Le compiler soi-même {#building-it-yourself}

[L’app Linux](../development/contribution/backend/linux-app.md) contient les étapes.
