---
title: "LibrePhotos pour Windows : pour les administrateurs"
sidebar_label: "LibrePhotos pour Windows"
description: "Comment fonctionne LibrePhotos pour Windows : le zip, la mise à jour à la main, les fichiers, les processus, les options, les commandes et les ports."
---

Cette page s’adresse aux personnes qui veulent savoir comment fonctionne LibrePhotos pour Windows, ou qui l’exécutent d’une manière inhabituelle. Pour
l’usage de tous les jours, voir [LibrePhotos pour Windows](windows-standalone.md).

## Ce que c’est {#what-it-is}

Un seul dossier, `librephotos\`, qui contient `librephotos.exe` et tout ce dont il a besoin : le serveur d’API,
le frontend web, les workers de tâches, chaque sidecar d’apprentissage automatique, ExifTool et ffmpeg. Le backend
est compilé avec [Nuitka](https://nuitka.net/), donc aucun Python, Docker ou serveur de base de données n’a besoin
d’être installé. La base de données est SQLite, la même configuration que le [déploiement en un seul conteneur](unified-deployment.md)
avec sa base de données interne.

ffmpeg est la version minimale propre à LibrePhotos, sous licence GPL (version 2 ou ultérieure). Sa licence et la liste de
ses composants se trouvent dans `ffmpeg_bin\LICENSE.txt` à l’intérieur du dossier, et son code source est dans la version dont son wheel
provient ; voir [La version de ffmpeg](../development/contribution/backend/ffmpeg-build.md).

Il est prévu pour une bibliothèque sur votre propre PC, que d’autres peuvent aussi ouvrir depuis leur téléphone sur le même réseau (voir
[Puis-je voir mes photos sur mon téléphone ?](windows-standalone.md#other-devices)). Pour un serveur toujours allumé, ou pour PostgreSQL, utilisez l’un
des déploiements Docker.

LibrePhotos garde deux choses séparées :

- Le **dossier du programme** : le dossier `librephotos` avec `librephotos.exe`, issu du programme d’installation
  (`%LOCALAPPDATA%\Programs\LibrePhotos\librephotos`) ou du zip. Une mise à jour le remplace.
- Le **dossier de données**, `%LOCALAPPDATA%\LibrePhotos` : la base de données (utilisateurs, albums, personnes, paramètres),
  les miniatures, les modèles d’apprentissage automatique et les journaux. Une mise à jour le garde, et chaque copie du
  programme utilise le même.

Vos photos restent dans vos propres dossiers. LibrePhotos les lit là et ne les déplace jamais dans
l’un ou l’autre dossier.

## L’exécuter depuis le zip {#running-it}

Le zip portable, [**librephotos-windows-x64.zip**](https://github.com/LibrePhotos/librephotos/releases/latest/download/librephotos-windows-x64.zip),
fonctionne sans programme d’installation. Chaque version depuis la 1.2.0 le propose sous **Assets** sur la [page des
versions](https://github.com/LibrePhotos/librephotos/releases).

<Since version="1.4.0" /> Le même zip est aussi disponible sous le nom `librephotos-<version>-windows-x64.zip`, pour qu’un
fichier téléchargé indique de quelle version il vient, à côté de `SHA256SUMS` pour [vérifier votre
téléchargement](#checking-your-download). Une nouvelle version ne devient la dernière que lorsque son zip Windows
est joint, quelques heures après sa publication ; d’ici là, ce lien donne la version précédente.

1. Téléchargez `librephotos-windows-x64.zip`. Il fait environ 170 Mo. Pour être sûr qu’il est arrivé
   complet, [vérifiez-le](#checking-your-download).
2. Ouvrez votre dossier **Téléchargements**, faites un clic droit sur `librephotos-windows-x64.zip` et choisissez **Extraire
   tout...**.
3. Dans la zone sous **Les fichiers seront extraits dans ce dossier**, remplacez le chemin proposé par un
   dossier de votre dossier utilisateur, par exemple `C:\Users\<you>\LibrePhotos-app` (avec votre nom d’utilisateur Windows
   à la place de `<you>`), et cliquez sur **Extraire**. [Choisir un dossier](#choosing-a-folder) explique pourquoi.
   Windows crée le dossier et y place un dossier `librephotos`.
4. Ouvrez `C:\Users\<you>\LibrePhotos-app\librephotos` et double-cliquez sur `librephotos.exe`. Windows
   peut afficher **Windows a protégé votre ordinateur**, car le programme n’est pas signé : cliquez sur **Informations complémentaires**,
   puis sur **Exécuter quand même**.
5. Aucune fenêtre ne s’ouvre : LibrePhotos tourne en arrière-plan avec une icône dans la zone de notification (la
   zone de notification, en bas à droite), et votre navigateur ouvre `http://127.0.0.1:8000/`. Pendant que le premier démarrage met en place
   la base de données, la page indique « LibrePhotos se prépare » et se transforme en LibrePhotos toute seule.
   Windows 11 peut placer une nouvelle icône derrière la flèche **^** (**Afficher les icônes cachées**) à côté de l’horloge ;
   faites-la glisser de là vers la barre des tâches pour la garder visible.
6. Dites ce que vous aimeriez faire et saisissez votre nom, voir
   [Les premières questions](../user-guide/first-steps.md#first-time-setup-wizard). Choisissez ensuite le dossier
   qui contient vos photos, voir [Choisir votre dossier de photos](windows-standalone.md#photo-folder). LibrePhotos commence à le lire
   tout de suite.

Les modèles pour la reconnaissance des visages, les tags, les légendes et la recherche sémantique sont téléchargés une fois pendant
la configuration initiale, dans le dossier de données ; cela demande une connexion internet. <Since version="1.8.0" />
Vos photos apparaissent pendant le téléchargement.

Pour démarrer LibrePhotos depuis le bureau la prochaine fois, faites un clic droit sur `librephotos.exe` et choisissez **Afficher
plus d’options** → **Envoyer vers** → **Bureau (créer un raccourci)** (sous Windows 10 : directement **Envoyer vers**).

S’il ne peut pas démarrer, la page de votre navigateur ou une boîte de message indique ce qui s’est passé ; voir [S’il
ne démarre pas](windows-standalone.md#if-it-does-not-start).

## Comment mettre à jour à la main ? {#update-by-hand}

**La version installée :** quittez LibrePhotos, puis téléchargez et lancez le nouveau
[LibrePhotos-Setup.exe](https://github.com/LibrePhotos/librephotos/releases/latest/download/LibrePhotos-Setup.exe).
Il garde votre bibliothèque et vos choix. Les étapes ci-dessous concernent le zip.

Les étapes supposent que le programme se trouve dans `C:\Users\<you>\LibrePhotos-app\librephotos` ; utilisez votre propre
dossier s’il est ailleurs.

1. [Sauvegardez](windows-standalone.md#backing-up) la base de données. <Since version="1.4.0" /> La nouvelle version fait aussi elle-même une copie de la base de données
   avant de la modifier (voir plus bas), mais une copie sur un autre disque est le moyen sûr de
   revenir en arrière.
2. [Quittez LibrePhotos](windows-standalone.md#quitting) et attendez que son icône de la zone de notification disparaisse, ce qui prend quelques
   secondes.
3. Téléchargez le nouveau `librephotos-windows-x64.zip` depuis la [page des
   versions](https://github.com/LibrePhotos/librephotos/releases), et lisez les notes de cette version : certaines
   demandent de faire quelque chose une fois après la mise à jour.
4. Dans l’Explorateur de fichiers, ouvrez `C:\Users\<you>\LibrePhotos-app`, faites un clic droit sur le dossier `librephotos`,
   choisissez **Renommer** et appelez-le `librephotos-old`. Si Windows indique que le dossier est utilisé,
   LibrePhotos tourne encore : attendez un moment et réessayez, ou terminez `librephotos.exe` dans le Gestionnaire des
   tâches.

   Ne décompressez pas la nouvelle version par-dessus l’ancien dossier. Les fichiers encore utilisés ne peuvent pas être
   remplacés, et les fichiers que la nouvelle version n’a plus restent en place, donc le dossier peut finir par contenir un
   mélange des deux versions. L’ancien dossier est aussi votre moyen de revenir en arrière.
5. Faites un clic droit sur le nouveau zip, choisissez **Extraire tout...**, et extrayez-le de nouveau dans
   `C:\Users\<you>\LibrePhotos-app`. Vous avez maintenant un nouveau dossier `librephotos` à côté de
   `librephotos-old`. Les raccourcis vers `librephotos\librephotos.exe` continuent de fonctionner.
6. Double-cliquez une fois sur `librephotos.exe` dans le nouveau dossier `librephotos`. Si la version apporte des
   changements de base de données, le premier démarrage met la base de données à jour, et le navigateur affiche « LibrePhotos se
   met à jour » entre-temps ([ce que dit la page](upgrading.md#updating-screen)). Cela peut prendre quelques
   minutes avec une grande bibliothèque : attendez, et ne le relancez pas entre-temps.
7. Vérifiez que LibrePhotos fonctionne : connectez-vous et ouvrez quelques photos et albums. Supprimez ensuite le
   dossier `librephotos-old`. Gardez-le un moment si vous pourriez vouloir [revenir en arrière](windows-standalone.md#going-back).

<Since version="1.4.0" /> Ce que fait le premier démarrage après une mise à jour :

- Il copie la base de données dans `db\backups` du dossier de données avant de rien modifier. La copie
  porte le nom de la nouvelle version et l’heure, et contient la base de données telle que l’ancienne version l’a laissée.
  Les trois copies les plus récentes sont gardées. S’il n’y a pas
  assez d’espace disque libre pour la copie, LibrePhotos ne démarre pas, et une boîte de message indique combien
  d’espace libérer. Voir [Sauvegardes automatiques](upgrading.md#sqlite-backups).
- L’icône de la zone de notification indique **Mise à jour de la base de données (3 sur 7)** pendant son travail, et une notification indique
  que la base de données est en cours de mise à jour.
- Après une mise à jour depuis la 1.3.0 ou plus ancienne, il déplace la clé secrète de `logs\secret.key` vers
  `protected_media\secret.key`.

Si la nouvelle version ne démarre pas, la boîte de message indique pourquoi, et `console.log` dans le dossier des journaux
(zone de notification : **Plus** > **Ouvrir les journaux**) donne les détails. Vous pouvez toujours [revenir en arrière](windows-standalone.md#going-back) vers l’ancienne version.

## J’utilise le zip. Comment passer à la version installée ? {#moving-to-the-installed-version}

<Since version="1.7.0" /> Un LibrePhotos que vous avez décompressé vous-même peut passer à la version installée : une entrée du menu
Démarrer, une icône sur le bureau, un démarrage facultatif à la connexion, et **Désinstaller** dans les Paramètres de Windows. Votre bibliothèque
ne bouge pas : la version installée utilise le même dossier de données, donc vos photos, albums, personnes,
utilisateurs et paramètres sont tous là.

À partir de la 1.6.0 ou de la 1.5.x, [mettez d’abord à jour depuis LibrePhotos](windows-standalone.md#update-from-the-app) vers cette version comme d’habitude :
ces versions ne connaissent que le zip, donc la mise à jour arrive encore sous forme de zip. Ensuite :

1. Dans le navigateur, ouvrez **Administration**. Tant que LibrePhotos tourne depuis un dossier décompressé, une carte **Passer à
   la version installée** s’y trouve. Cliquez sur **Passer à la version installée** (ou
   faites un clic droit sur l’icône LibrePhotos de la zone de notification et choisissez **Passer à la version installée**).
2. LibrePhotos télécharge depuis GitHub le programme d’installation de la version qu’il exécute dans le
   dossier `updates` du dossier de données, et le vérifie par rapport au `SHA256SUMS` de la version, comme il
   vérifie une mise à jour.
3. Quand la carte indique que le programme d’installation est prêt, cliquez sur **Redémarrer pour terminer le passage** (zone de notification : **Redémarrer
   pour terminer le passage**).
4. LibrePhotos se ferme, s’installe dans `%LOCALAPPDATA%\Programs\LibrePhotos` sans aucune fenêtre
   et démarre de là avec les mêmes options (`--data-dir`, `--port`, ...). Après une minute, la page du
   navigateur se recharge toute seule, et une notification indique où se trouve l’ancien dossier.

Ce qui reste et ce qui change :

- Le dossier dans lequel vous avez décompressé (par exemple `C:\Users\<you>\LibrePhotos-app`, avec `librephotos` et
  `librephotos-old` dedans) reste tel quel : c’est le moyen de revenir en arrière. Plus rien n’en tourne. Supprimez-le
  quand tout fonctionne, avec les raccourcis que vous avez faits vers lui.
- Un raccourci vers l’ancien `librephotos.exe` qui est encore là (sur le bureau, dans le dossier Démarrage,
  dans le Planificateur de tâches) démarre à la place la version installée.
- Un dossier de données à vous (`--data-dir`) et le dossier de photos de plus haut niveau (`--photos`) vont dans la nouvelle
  entrée du menu Démarrer. Les autres options, comme `run --port 8080`, n’y vont pas : ajoutez-les à ce raccourci comme dans
  [Utiliser un autre port](#using-another-port).
- Si vous avez ouvert LibrePhotos à votre réseau (`run --host 0.0.0.0`), le Pare-feu Windows redemande une fois,
  pour le nouveau dossier du programme. La règle de l’ancien dossier peut disparaître : **Sécurité Windows > Pare-feu et
  protection du réseau > Autoriser une application via le pare-feu**.
- Le programme d’installation téléchargé est supprimé après le passage. Son journal, `setup.log`, se trouve à côté de `update.log`
  dans le dossier des journaux.

Si le programme d’installation échoue, ou que la version installée ne démarre pas, LibrePhotos redémarre depuis
l’ancien dossier et une boîte de message indique pourquoi ; `update.log` dans le dossier des journaux donne les détails, et la
carte propose de nouveau le passage.

Lancer `LibrePhotos-Setup.exe` vous-même fonctionne aussi : quittez d’abord le LibrePhotos décompressé (le programme
d’installation refuse tant qu’il tourne), installez, et démarrez LibrePhotos depuis le menu Démarrer. Il utilise le même
dossier de données, donc votre bibliothèque est là. Les raccourcis vers l’ancien dossier démarrent alors encore l’ancienne
version, qui refuse de démarrer une fois que la version installée a mis à jour la base de données : supprimez l’ancien dossier et ses raccourcis.

Pour revenir à la copie décompressée, désinstallez LibrePhotos (voir [Désinstaller](windows-standalone.md#uninstalling)) et démarrez
de nouveau `librephotos.exe` dans l’ancien dossier. Si la version installée a mis à jour la base de données entre-temps, remettez la base de données d’avant comme dans [Revenir en arrière](windows-standalone.md#going-back).

## Passer de la 1.3.0 ou plus ancienne {#upgrading-from-130-or-older}

<Since version="1.4.0" /> Jusqu’à la 1.3.0, LibrePhotos sous Windows prenait l’heure de l’horloge de votre PC pour de l’UTC quand il
enregistrait la date d’ajout d’une photo et quand il vérifiait si un fichier avait changé depuis la dernière analyse.
À l’ouest de Greenwich (UTC moins quelques heures, comme sur le continent américain), une analyse normale pouvait donc ignorer un fichier
que vous aviez modifié dans ces heures après une analyse, et les lieux et les visages des photos ajoutées peu après
une exécution antérieure n’étaient pas recherchés. Lancez une réanalyse complète une fois après la mise à niveau : dans la page **Bibliothèque**, dans
la section **Analyser la bibliothèque**, cliquez sur la flèche à côté de **Analyser** et choisissez **Réanalyser** (ou **Réanalyser toutes les
photos** dans la palette de commandes Ctrl+K). À l’est de Greenwich, rien n’a été manqué. Dans les deux cas, les heures
dans **Ajoutés récemment** restent décalées de votre décalage UTC pour les photos ajoutées avant la mise à niveau.

## Choisir un dossier {#choosing-a-folder}

Placez le dossier du programme dans votre propre dossier utilisateur, par exemple `C:\Users\<you>\LibrePhotos-app`.
Windows vous y laisse modifier des fichiers sans droits d’administrateur, donc une mise à jour consiste simplement à décompresser,
et LibrePhotos peut créer les noms de processus supplémentaires dont il a besoin à côté de `librephotos.exe` (voir [Ce que sont
les processus](#what-the-processes-are)).

Évitez ces endroits :

- `C:\Program Files` : y décompresser, et chaque mise à jour ensuite, demande des droits d’administrateur, et
  chaque processus apparaît comme `librephotos.exe`.
- Le Bureau, Documents, ou un autre dossier que OneDrive sauvegarde : les fichiers du programme se synchronisent alors
  vers le cloud.
- Le dossier que **Extraire tout...** propose, `Downloads\librephotos-windows-x64` : cela fonctionne, mais il est
  facilement supprimé quand vous faites le ménage dans Téléchargements, et vous vous retrouvez alors avec le programme dans
  `Downloads\librephotos-windows-x64\librephotos\`.

Quel que soit le dossier choisi, la bibliothèque est la même : le dossier de données ne dépend pas de l’endroit où se trouve
le programme.

## Vérifier votre téléchargement {#checking-your-download}

<Since version="1.4.0" /> Chaque version liste les sommes de contrôle SHA-256 de ses zips (<Since version="1.7.0" /> et de
ses programmes d’installation) dans un fichier appelé `SHA256SUMS`, sous **Assets** à côté du zip. Si la somme de contrôle de votre téléchargement est la même, le
fichier est arrivé complet et c’est celui qu’a produit la compilation de la version. Cela ne dit pas qui a fait la compilation :
le programme n’est pas encore signé.

1. Téléchargez `SHA256SUMS` depuis la même version que le zip, dans le même dossier (en général
   **Téléchargements**).
2. Ouvrez ce dossier dans l’Explorateur de fichiers, cliquez sur la barre d’adresse, saisissez `powershell` et appuyez sur Entrée.
3. Collez ces lignes dans la fenêtre bleue et appuyez sur Entrée :

   ```powershell
   $zip = "librephotos-windows-x64.zip"
   $line = Select-String -Path SHA256SUMS -SimpleMatch -Pattern "  $zip" | Select-Object -First 1
   (Get-FileHash $zip -Algorithm SHA256).Hash -eq $line.Line.Split(" ")[0]
   ```

   Pour le programme d’installation (`LibrePhotos-Setup.exe`) ou un fichier avec la version dans son nom, mettez ce
   nom à la place dans la première ligne.

`True` signifie que le téléchargement est bon. `False` signifie que le fichier est incomplet ou n’est pas celui de la version : supprimez-le
et téléchargez-le de nouveau. Vous pouvez aussi comparer à l’œil : `Get-FileHash librephotos-windows-x64.zip`
affiche le **Hash**, et `SHA256SUMS` (ouvrez-le avec le Bloc-notes) contient la même valeur en minuscules
devant le nom du fichier.

## Ce que fait le programme d’installation {#installer-details}

Le programme d’installation contient tout le programme et ne télécharge rien pendant l’installation. Pour être sûr qu’il est arrivé complet,
[vérifiez-le](#checking-your-download).

| Quoi | Où |
|---|---|
| Dossier du programme | `%LOCALAPPDATA%\Programs\LibrePhotos\librephotos` |
| Entrée du menu Démarrer | **LibrePhotos** (et l’icône sur le bureau, sauf si vous l’avez décochée) |
| Démarrer à la connexion | Seulement si vous l’avez choisi : une entrée **LibrePhotos** dans **Paramètres > Applications > Démarrage** |
| Entrée dans **Paramètres > Applications > Applications installées** | **LibrePhotos**, avec sa version et **Désinstaller** |
| Dossier de données | Inchangé : `%LOCALAPPDATA%\LibrePhotos`, le même que celui qu’utilise le zip |

Lancer le programme d’installation d’une version plus récente par-dessus un LibrePhotos installé le met à jour ; quittez d’abord LibrePhotos
(le programme d’installation le dit s’il tourne encore, et attend quand il est en train de se fermer). <Since version="1.8.0" /> LibrePhotos Viewer peut
rester ouvert. La version que vous aviez reste dans
`%LOCALAPPDATA%\Programs\LibrePhotos\librephotos-old`, comme après une [mise à jour depuis
LibrePhotos](windows-standalone.md#update-from-the-app). En général, vous n’en avez pas besoin : le LibrePhotos installé [se met à jour
tout seul](windows-standalone.md#update-from-the-app) de la même façon que le zip.

<Since version="1.8.0" /> Une mise à jour laisse vos choix tels quels : une icône de bureau que vous avez supprimée ne revient pas, et
LibrePhotos ne s’ouvre tout seul que s’il le faisait avant. Le programme d’installation ne redemande pas.

Si vous avez utilisé le zip avant, voir [Passer à la version installée](#moving-to-the-installed-version).

## Ce que fait une mise à jour {#update-on-disk}

Ce qui se passe sur votre disque, à côté du dossier du programme (par exemple dans `C:\Users\<you>\LibrePhotos-app`) :

- Le téléchargement va dans `librephotos-1.5.0.partial` et est décompressé dans `librephotos-1.5.0`. Rien d’autre
  ne change avant que vous redémarriez ; quitter LibrePhotos entre-temps ne pose pas de problème, et le prochain démarrage sait
  que la mise à jour est prête.
- Avec **Redémarrer pour mettre à jour**, l’ancien dossier `librephotos` est renommé en `librephotos-old` et
  `librephotos-1.5.0` en `librephotos`. Les raccourcis vers `librephotos\librephotos.exe` continuent de fonctionner. La
  nouvelle version démarre avec les mêmes options que l’ancienne (`--data-dir`, `--port`, ...).
- <Since version="1.9.0" /> Si Windows retient encore un fichier dans l’un de ces dossiers un instant
  (un antivirus qui le lit, un processus de l’ancienne version qui se ferme encore), LibrePhotos réessaie
  le renommage pendant 10 secondes au plus ; `update.log` indique combien de temps il a attendu. Si le dossier est encore
  utilisé après cela, chaque renommage est annulé, l’ancienne version redémarre et une boîte de message indique pourquoi.
- `librephotos-old` reste : c’est le moyen de [revenir à la version précédente](windows-standalone.md#going-back). Le
  `librephotos-old` de la mise à jour d’avant est supprimé, mais seulement une fois que la nouvelle version a démarré et
  répond, et seulement s’il ne contient que cette version : tout ce que vous y avez mis vous-même le
  garde là. Un journal de chaque mise à jour se trouve dans `update.log` dans le dossier des journaux (zone de notification : **Plus** > **Ouvrir les journaux**).

LibrePhotos ne télécharge que depuis la page des versions de LibrePhotos sur github.com, en HTTPS, et vérifie
le zip par rapport au fichier `SHA256SUMS` de la même version, comme le fait à la main [Vérifier votre
téléchargement](#checking-your-download) : un téléchargement endommagé est supprimé et non installé,
et une version sans `SHA256SUMS` ne peut pas être installée ainsi. Cela prouve que le téléchargement est le
fichier de la version ; cela ne prouve pas qui a fait la version. Les fichiers de la version ne sont pas encore signés :
quand le projet aura choisi comment les signer, LibrePhotos vérifiera aussi une signature de
`SHA256SUMS` avant d’installer.

LibrePhotos ne peut pas se mettre à jour tout seul, et la carte renvoie à la place vers [Comment mettre à jour à la main ?](#update-by-hand), quand il
ne peut pas remplacer son propre dossier :

- le dossier du programme se trouve à un endroit où il ne peut pas écrire à côté, comme `C:\Program Files` (voir [Choisir
  un dossier](#choosing-a-folder)) ;
- le dossier de données (`--data-dir`) est à l’intérieur du dossier du programme, qu’une mise à jour remplace ;
- un dossier de photos est à l’intérieur du dossier du programme : le dossier de photos de plus haut niveau (`--photos`), le dossier d’analyse
  ou d’import d’un utilisateur, ou un dossier de bibliothèque. Gardez vos photos en dehors du dossier du programme.

Avec la version installée (voir [Installation](windows-standalone.md#installing)), la même chose se passe dans
`%LOCALAPPDATA%\Programs\LibrePhotos` : `librephotos-1.8.0` à côté de `librephotos`, puis `librephotos-old`
ensuite. L’entrée du menu Démarrer continue de lancer `librephotos\librephotos.exe`, et **Paramètres > Applications >
Applications installées** affiche la nouvelle version une fois qu’elle a démarré.

## Installer sans questions {#silent-install}

Pour un script, un outil de déploiement ou le Microsoft Store, le programme d’installation s’exécute sans aucune fenêtre :

```bat
LibrePhotos-Setup.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP-
```

| Option | Ce qu’elle fait |
|---|---|
| `/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP-` | Aucune fenêtre, aucune boîte de message, aucun redémarrage |
| `/TASKS="desktopicon,autostart"` | L’icône du bureau et le démarrage à la connexion. `/TASKS=""` n’active ni l’un ni l’autre. Sans cette option, une première installation place l’icône sur le bureau et laisse le démarrage à la connexion tel qu’il est, et une mise à jour laisse les deux tels qu’ils sont. `autostart` réactive aussi le démarrage quand il avait été désactivé dans **Paramètres > Applications > Démarrage**. Jusqu’à la 1.7.0, les deux étaient désactivés sans elle |
| `/DATADIR="D:\LibrePhotos"` | Les raccourcis et le démarrage à la connexion utilisent ce dossier de données (`--data-dir`) ; conservé pour les installations suivantes |
| `/PHOTOS="D:\"` | La même chose pour le seul dossier d’où les photos peuvent venir (`--photos`) |
| `/LOG="C:\Temp\setup.log"` | Écrit un journal de l’installation |

Il se termine avec 0 quand LibrePhotos est installé. 7 signifie qu’il n’a pas installé parce que LibrePhotos tourne :
quittez-le et relancez le programme d’installation. <Since version="1.8.0" /> Quand LibrePhotos est en train de se fermer, le programme d’installation l’attend, jusqu’à une
minute. La désinstallation fonctionne de la même façon :
`"%LOCALAPPDATA%\Programs\LibrePhotos\unins000.exe" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART`. Elle
garde le dossier de données.

## Le redémarrer {#starting-again}

Un seul LibrePhotos tourne par dossier de données. Le démarrer de nouveau pendant qu’il tourne ouvre simplement la fenêtre
de celui qui tourne. <Since version="1.4.0" /> Un démarrage pendant que le premier démarre encore affiche la
notification « Un instant, s’il vous plaît », l’attend, puis ouvre le navigateur ; rien
d’autre ne se passe. Dès que le premier affiche sa page de démarrage, un deuxième démarrage ouvre tout de suite le navigateur sur cette
page. <Since version="1.8.0" /> Un démarrage échoué ne bloque plus le suivant pendant que sa boîte de message est
ouverte.

<Since version="1.8.0" /> Sous macOS et Linux, chaque processus d’arrière-plan de LibrePhotos retient aussi le dossier de données, pas
seulement le principal. Quand le processus principal a été arrêté de force (Forcer à quitter, un plantage), un démarrage juste après attend,
avec la même notification, que les anciens processus d’arrière-plan se soient arrêtés (ils le remarquent en une demi-minute environ)
puis démarre tout seul. Sous Windows, les anciens processus d’arrière-plan se terminent avec le principal, comme avant.

Démarré depuis un terminal à la place, il y affiche son journal et Ctrl-C l’arrête ; `--no-tray` laisse l’icône
de côté. Sans terminal, cette sortie va dans `console.log` dans le dossier des journaux. <Since version="1.4.0" /> Le journal du
démarrage précédent est gardé sous le nom `console.previous.log` à côté, pour qu’un démarrage échoué puisse
encore être expliqué après que vous avez réessayé. Pour les commandes, voir [Exécuter une commande](#running-a-command).

## Ce que fait quitter {#what-quitting-does}

Seul un administrateur voit **Quitter LibrePhotos** dans le menu du compte, et seulement dans un navigateur sur le PC où tourne LibrePhotos. Un téléphone ou
un autre ordinateur ne peut pas le fermer, ni une page qui atteint LibrePhotos par un reverse proxy.

Quitter arrête tout : les workers et les processus d’apprentissage automatique sont des enfants de
`librephotos.exe` et s’arrêtent avec lui, aussi quand il est terminé depuis le Gestionnaire des tâches.

<Since version="1.8.0" /> Quitter laisse les workers finir la photo sur laquelle ils sont avant d’arrêter les processus
d’apprentissage automatique, ce qui peut prendre jusqu’à une demi-minute pendant qu’une tâche tourne. La tâche continue au prochain démarrage.
Dans un terminal, un deuxième Ctrl-C saute cette attente.

<Since version="1.8.0" /> Quitter ferme aussi la [fenêtre](windows-standalone.md#app-window). LibrePhotos demande au processus de navigateur qu’il a
lancé de fermer cette fenêtre, et le termine s’il est encore là au bout de cinq secondes. Il ne termine rien d’autre : ni
votre propre navigateur, ni un processus qu’il n’a pas lancé. Un redémarrage pour mise à jour laisse la fenêtre ouverte, et la fenêtre
continue avec la nouvelle version.

## Ce que sont les processus {#what-the-processes-are}

LibrePhotos tourne comme une poignée de processus, chacun sous son propre nom dans l’onglet **Détails** du Gestionnaire des tâches,
dans `tasklist` et dans le Moniteur de ressources, pour que vous voyiez quelle partie est occupée :

| Processus | Ce qu’il fait |
|---|---|
| `librephotos.exe` | Celui que vous avez lancé : serveur web et API. Le fermer arrête tous les autres. |
| `librephotos-jobs.exe` | Exécute la file d’attente des tâches d’arrière-plan (analyses, miniatures, tâches d’apprentissage automatique). |
| `librephotos-worker.exe` | Les workers et les auxiliaires de la file d’attente des tâches ; deux workers par défaut. |
| `librephotos-thumbnails.exe` | Miniatures des photos RAW. |
| `librephotos-metadata.exe` | Lit et écrit les métadonnées EXIF/XMP (ExifTool). |
| `librephotos-faces.exe` | Détection et reconnaissance des visages. |
| `librephotos-similarity.exe` | L’index des photos similaires. |
| `librephotos-tags.exe` | Tags automatiques, et les embeddings d’images et de texte pour la recherche sémantique. |
| `librephotos-captions.exe` | Légendes des images. |
| `librephotos-ocr.exe` | Reconnaissance de texte, sauf si son modèle est réglé sur **Aucun**. |
| `librephotos-nature.exe` | <Since version="1.9.0" /> Animaux et plantes, une fois le pack nature activé et son modèle téléchargé. |

Les noms supplémentaires sont des liens physiques vers `librephotos.exe` créés à côté de lui au premier démarrage ;
ils ne prennent pas d’espace disque en plus. Si le dossier est en lecture seule, ils ne peuvent pas être créés, et chaque
processus apparaît simplement comme `librephotos.exe`. Les processus d’apprentissage automatique n’écoutent que sur
`127.0.0.1`.

<Since version="1.8.0" /> La [fenêtre](windows-standalone.md#app-window) est un `msedge.exe` (ou `chrome.exe`, `brave.exe`) lancé avec
`--app` et un `--user-data-dir` dans le dossier de données. Ce n’est pas un enfant de `librephotos.exe`, donc terminer LibrePhotos
depuis le Gestionnaire des tâches laisse la fenêtre ouverte.

## Où vont les choses {#where-things-go}

| Quoi | Où |
|---|---|
| Base de données | `db` dans le dossier de données, `%LOCALAPPDATA%\LibrePhotos\db` (`--data-dir` pour déplacer tout le dossier de données ; gardez-le sur un disque local, pas sur un lecteur réseau, voir [Une base de données SQLite endommagée](upgrading.md#sqlite-malformed)) |
| Sauvegardes de la base de données faites avant une mise à jour | <Since version="1.4.0" /> `%LOCALAPPDATA%\LibrePhotos\db\backups` (voir [Mise à niveau](upgrading.md#sqlite-backups)) |
| Clé secrète | `%LOCALAPPDATA%\LibrePhotos\protected_media\secret.key` (1.3.0 et plus ancien : `logs\secret.key`, voir plus bas) |
| Miniatures, photos de profil, modèles d’apprentissage automatique | `%LOCALAPPDATA%\LibrePhotos\protected_media` |
| Journaux | `%LOCALAPPDATA%\LibrePhotos\logs` (zone de notification : **Plus** > **Ouvrir les journaux**) |
| <Since version="1.8.0" /> Le port qu’il utilise quand 8000 est pris | `%LOCALAPPDATA%\LibrePhotos\web-port.json` (voir [Utiliser un autre port](#using-another-port)) |
| <Since version="1.8.0" /> Ce qui ouvre LibrePhotos dans votre navigateur sans mot de passe ; nouveau à chaque démarrage | `%LOCALAPPDATA%\LibrePhotos\open.key` (voir [Sans mot de passe](../user-guide/other-devices.md#without-a-password)) |
| <Since version="1.8.0" /> La connexion et les paramètres de la [fenêtre](windows-standalone.md#app-window) | `%LOCALAPPDATA%\LibrePhotos\app-window`, et `app-window.json` à côté tant que la fenêtre est ouverte |
| Photos | Restent là où elles sont, voir [Choisir votre dossier de photos](windows-standalone.md#photo-folder) (`--photos D:\Pictures` n’autorise que ce dossier) |

Pour ouvrir le dossier de données, choisissez **Plus** > **Ouvrir le dossier de données** dans le menu de la zone de notification, ou saisissez
`%LOCALAPPDATA%\LibrePhotos` dans la barre d’adresse de l’Explorateur de fichiers et appuyez sur Entrée.

## Options {#options}

```
librephotos.exe --help
librephotos.exe run --port 8080 --no-browser
librephotos.exe run --browser-tab
librephotos.exe --data-dir D:\LibrePhotos --photos D:\Pictures
librephotos.exe --data-dir D:\LibrePhotos run --port 8080
librephotos.exe manage createadmin -u admin admin@example.com
librephotos.exe manage <any manage.py command>
```

<Since version="1.8.0" /> `run --browser-tab`, ou la variable d’environnement `LIBREPHOTOS_OPEN_IN=browser`, ouvre
LibrePhotos dans un onglet de votre navigateur web au lieu d’[une fenêtre à part](windows-standalone.md#app-window). `--no-browser` n’ouvre
rien.

`--data-dir` et `--photos` appartiennent à `librephotos.exe` lui-même, donc ils viennent avant `run` ou
`manage` : `librephotos.exe run --data-dir D:\LibrePhotos` est refusé, et après `manage` ils sont
transmis à la commande, qui ne les connaît pas.

Deux workers d’arrière-plan exécutent les tâches d’analyse, de miniatures et d’apprentissage automatique. Cela convient à un PC à un seul utilisateur ;
définissez `WORKER_CONCURRENCY` avant de lancer `librephotos.exe` pour en utiliser plus (chaque worker est une copie complète du
backend, quelques centaines de Mo de RAM).

Les [variables d’environnement](environment-variables.md) des images Docker fonctionnent aussi, définies dans la
console avant de lancer `librephotos.exe` ; les options de dossier de données ci-dessus ne renseignent que `BASE_DATA` et
`BASE_LOGS` quand elles ne sont pas définies. `PHOTOS` revient au même que `--photos`. Un `SECRET_KEY` par défaut est généré et conservé dans
`protected_media\secret.key` dans le dossier de données (versions après la 1.3.0 ; la 1.3.0 et les plus anciennes le gardaient dans
le dossier des journaux, et une version plus récente le déplace à son premier démarrage).

## Dossiers que LibrePhotos ne propose pas {#photos-option}

Ne sont pas proposés les dossiers de Windows et de vos programmes (`C:\Windows`, `C:\Program Files`,
`C:\ProgramData`), `AppData` et le dossier de données de LibrePhotos lui-même. Utilisez `--photos` pour autoriser un tel dossier ; alors
seuls lui et son contenu peuvent être choisis.

<Since version="1.10.0" /> Tout autre dossier du lecteur où se trouve Windows peut être choisi, comme `C:\Photos`.
Avant, seuls les dossiers de votre dossier utilisateur pouvaient l’être.

## Exécuter une commande {#running-a-command}

Certaines notes de version demandent d’exécuter une commande une fois après une mise à jour. `librephotos.exe` est un programme
Windows sans fenêtre propre, donc `cmd` et PowerShell ne l’attendent pas ; `start /wait` fait attendre
`cmd` et garde la sortie dans l’ordre :

1. Démarrez une fois la nouvelle version, comme d’habitude, pour qu’elle mette la base de données à jour. Elle peut continuer de tourner
   pendant que la commande s’exécute.
2. Appuyez sur **touche Windows + R**, saisissez `cmd` et appuyez sur Entrée.
3. Allez dans le dossier du programme (les guillemets comptent si le chemin contient des espaces) :

   ```bat
   cd /d "C:\Users\<you>\LibrePhotos-app\librephotos"
   ```

4. Exécutez la commande, par exemple le nettoyage des miniatures de [Mise à niveau](upgrading.md#strip-thumbnail-metadata) :

   ```bat
   start /wait librephotos.exe manage strip_thumbnail_metadata
   ```

   Avec un autre dossier de données, mettez `--data-dir` avant `manage` :

   ```bat
   start /wait librephotos.exe --data-dir D:\LibrePhotos manage strip_thumbnail_metadata
   ```

Les tubes fonctionnent aussi : `librephotos.exe manage strip_thumbnail_metadata | more`.

## Utiliser un autre port {#using-another-port}

LibrePhotos affiche ses pages sur le port 8000, donc son adresse est `http://127.0.0.1:8000/`.
<Since version="1.8.0" /> Si un autre programme utilise déjà ce port (un serveur de développement, un autre outil
auto-hébergé), LibrePhotos prend un port libre tout seul :

- Il essaie d’abord 8020 à 8039, puis 18020 à 18039 et 28020 à 28039. Le navigateur, **Ouvrir mes photos**
  de l’icône de la zone de notification et un deuxième démarrage ouvrent tous la bonne adresse.
- La première fois, une notification indique « LibrePhotos a une nouvelle adresse ». Un favori avec le port 8000 ouvre
  l’autre programme tant que celui-ci tourne ; enregistrez un nouveau favori.
- Le port est écrit dans `web-port.json` dans le dossier de données, et LibrePhotos le réutilise chaque fois que 8000
  est pris. Dès que 8000 est de nouveau libre, LibrePhotos répond sur 8000 et sur ce port, donc les deux favoris fonctionnent.
  Supprimez le fichier pendant que LibrePhotos est fermé pour oublier le port.

Si vous voulez un port fixe, choisissez-le vous-même. LibrePhotos ne remplace jamais un port que vous avez donné : quand il est
pris, LibrePhotos ne démarre pas, et le message nomme le programme qui l’utilise et son identifiant de processus.
Avec `--host 0.0.0.0` et sans `--port`, il utilise toujours 8000, car les autres appareils, comme l’application pour téléphone,
ont cette adresse.

1. Faites un clic droit sur `librephotos.exe` et choisissez **Afficher plus d’options** → **Créer un raccourci** (sous Windows
   10 : directement **Créer un raccourci**).
2. Faites un clic droit sur le nouveau raccourci, choisissez **Propriétés**, et ajoutez ` run --port 8080` à la fin de
   **Cible**, après le guillemet fermant :

   ```
   "C:\Users\<you>\LibrePhotos-app\librephotos\librephotos.exe" run --port 8080
   ```

3. Démarrez désormais LibrePhotos avec ce raccourci. Le navigateur et **Ouvrir mes photos** de l’icône de la zone de notification
   utilisent alors le port 8080.

Tout port libre au-dessus de 1024 convient. Windows réserve certaines plages de ports pour Hyper-V, WSL ou Docker ; si le
message indique que LibrePhotos ne peut pas utiliser le port, choisissez-en un autre (`netsh interface ipv4 show
excludedportrange protocol=tcp` liste les plages réservées).

Les services d’arrière-plan utilisent les ports 8002 à 8013 sur `127.0.0.1`. Si un autre programme en retient un,
LibrePhotos ne démarre pas : la page indique « Un autre programme gêne », et `console.log` dans
le [dossier des journaux](windows-standalone.md#if-it-does-not-start) liste chaque port bloqué avec le programme qui le retient, par exemple `Port 8010 (exif): python.exe, process ID 4321`. Fermez ce
programme, ou déplacez le service avec sa variable `SIDECAR_PORT_<NAME>` (le nom entre parenthèses, voir
[Variables d’environnement](sign-in-and-security.md#internal-service-address)). Les variables d’environnement
ne tiennent pas dans un raccourci, donc démarrez LibrePhotos depuis un petit fichier `.cmd` à côté de lui
à la place, par exemple `LibrePhotos.cmd` :

```bat
@echo off
set SIDECAR_PORT_EXIF=18010
start "" "%~dp0librephotos.exe"
```

## Le construire soi-même {#building-it-yourself}

```powershell
cd apps\backend
py -3.14 -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt -r requirements.standalone.txt
.\.venv\Scripts\pip install --no-deps -r requirements.nodeps.txt
.\.venv\Scripts\python scripts\build_standalone.py --zip
```

Cela construit le frontend (Node 26 et Bun dans le PATH ; `--skip-frontend` réutilise `apps/frontend/dist`),
rassemble les fichiers statiques et compile le backend ; Nuitka a besoin des outils de build C++ de Visual Studio et
télécharge le reste lui-même. Comptez bien plus d’une heure pour le premier build, les suivants sont beaucoup
plus rapides grâce au cache de Nuitka. Le résultat arrive dans `apps\backend\build\standalone\librephotos\`.
Les paquets qui lisent leur propre version à l’import, comme django-allauth, reçoivent leurs métadonnées de distribution
via `DISTRIBUTION_METADATA` dans le script de build, car Nuitka ne trouve pas cet appel tout seul.
Avec `--zip`, le zip et `SHA256SUMS` se trouvent à côté de ce dossier.

Pour vérifier un build comme le fait le workflow de publication, exécutez le zip sur un dossier de données neuf : le script
le démarre sur des ports libres, crée un administrateur, vérifie chaque service d’arrière-plan qui n’a pas besoin de modèle,
analyse trois photos d’exemple, lui demande d’en afficher une dans l’Explorateur de fichiers <Since version="1.8.0" />, puis termine `librephotos.exe` et échoue s’il reste un de ses processus.
<Since version="1.8.0" /> Il le démarre ensuite une seconde fois en allemand et le quitte comme le fait le menu du compte.

```powershell
.\.venv\Scripts\python scripts\smoke_standalone.py build\standalone\librephotos-windows-x64.zip
```

<Since version="1.8.0" /> Avec `--explorer`, il affiche chaque photo d’exemple trois fois et échoue si l’Explorateur de fichiers
ne la sélectionne pas. Exécutez-le sur votre propre bureau : sur un runner GitHub, le script n’a trouvé aucune sélection de l’Explorateur de fichiers à lire, donc là il vérifie seulement
que le programme dit avoir affiché le fichier.

<Since version="1.7.0" /> Le programme d’installation est construit à partir de ce dossier avec [Inno Setup 6](https://jrsoftware.org/isinfo.php)
(`ISCC.exe` à son emplacement habituel, ou définissez `ISCC`) ; il arrive à côté du zip, et `--checksums` l’ajoute
à `SHA256SUMS` :

```powershell
.\.venv\Scripts\python scripts\build_installer.py --checksums
```

La façon dont le programme d’installation, ses mises à jour et le passage depuis le zip s’articulent, et ce dont le Microsoft Store
a besoin, se trouve dans [Le programme d’installation Windows](../development/contribution/backend/windows-installer.md).

## Versions antérieures {#earlier-versions}

En quoi les versions plus anciennes différaient, de la plus récente à la plus ancienne.

**Jusqu’à la 1.7.0**

- [L’exécuter depuis le zip](#running-it) : la première analyse attendait que les modèles soient téléchargés.
- [Le redémarrer](#starting-again) : après un plantage, LibrePhotos démarrait tout de suite et mettait la base de données à jour pendant que les anciens workers y écrivaient encore.
- [Le redémarrer](#starting-again) : un démarrage pendant que le premier démarrait encore indiquait « LibrePhotos démarre déjà ». Après un démarrage échoué, le suivant attendait sa boîte de message, jusqu’à dix minutes.
- [Ce que fait quitter](#what-quitting-does) : les processus d’apprentissage automatique s’arrêtaient d’abord, donc quitter pendant **Analyser les visages** pouvait faire échouer la tâche avec « Face service unreachable ».
- [Utiliser un autre port](#using-another-port) : LibrePhotos ne démarrait pas tant qu’un autre programme utilisait le port 8000.

**Jusqu’à la 1.3.0**

- [L’exécuter depuis le zip](#running-it) : le navigateur ne s’ouvrait qu’après les premières migrations.
- [Comment mettre à jour à la main ?](#update-by-hand) : le premier démarrage après une mise à jour ne faisait que mettre la base de données à jour, et rien ne s’affichait avant l’ouverture du navigateur.
- [Le redémarrer](#starting-again) : un deuxième démarrage pendant la mise à jour de la base de données du premier lançait une deuxième copie, qui pouvait afficher une erreur et arrêter les services d’arrière-plan de la première copie.
- [Utiliser un autre port](#using-another-port) : LibrePhotos démarrait bien qu’un port d’un service d’apprentissage automatique soit pris, et ce service échouait pour chaque photo de l’analyse suivante, avec la raison seulement dans `console.log`.
