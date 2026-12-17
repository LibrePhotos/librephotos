---
title: "Rapports d’erreurs"
description: "Les rapports d’erreurs enregistrés, ce qu’ils contiennent, et comment les partager avec les mainteneurs ou avec votre propre serveur"
sidebar_position: 18
---

<Since version="1.6.0" />

Quand quelque chose se passe mal, LibrePhotos enregistre un rapport de l’erreur sur votre serveur. Rien ne quitte le serveur tant qu’un administrateur ne le décide pas : les erreurs sont conservées, nettoyées, pour que vous puissiez encore les partager plus tard, ou jamais.

Le backend (le serveur web et les workers en arrière-plan) comme l’application web enregistrent leurs erreurs ici. L’application web transmet ses erreurs à votre serveur, jamais directement à un serveur de rapports. <Since version="1.7.0" /> Une erreur dont la pile ne contient aucune ligne des propres scripts de l’application web, comme celle qu’une extension du navigateur déclenche dans la page, n’est pas enregistrée. Une erreur d’un onglet resté ouvert pendant une mise à jour, qui n’a pas pu charger une partie de l’ancienne application web, ne l’est pas non plus : l’onglet [se recharge tout seul](../installation/upgrading.md#open-pages) à la place. Elle est enregistrée si le rechargement effectué une minute avant n’a pas aidé. <Since version="1.9.0" /> Une promesse rejetée sans valeur (`Promise.reject()`) n’est pas enregistrée non plus : elle apparaissait comme « Error: undefined » sans ligne à indiquer.

Un problème avec l’un de vos fichiers, plutôt qu’avec LibrePhotos, est un avertissement dans le journal et non un rapport. <Since version="1.7.0" /> Cela inclut une vidéo que ffmpeg ne peut pas du tout ouvrir (« Invalid data found when processing input »), le plus souvent un enregistrement interrompu avant que l’appareil photo ou le téléphone ait fini de l’écrire, ou une copie arrêtée à mi-chemin : l’analyse la liste parmi ses fichiers en échec, et la vidéo n’a pas de miniature tant qu’une copie complète ne remplace pas le fichier.

<Since version="1.8.0" /> Il en va de même pour une vidéo que ffmpeg ouvre mais dans laquelle il ne trouve aucune image : aucune image qu’il peut décoder, ou aucune piste vidéo. La musique n’est pas non plus une vidéo : un morceau (`.m4a`, `.mp3`, `.flac` et d’autres fichiers audio) de la bibliothèque est ignoré par l’analyse sans avertissement, même si son conteneur indique MP4. Jusqu’à la version 1.7.0, un morceau dans un conteneur MP4 était pris pour une vidéo et chaque tentative de créer sa miniature enregistrait un rapport. L’envoi d’un morceau est aussi refusé. Les morceaux que la version 1.7.0 avait déjà importés restent dans la bibliothèque comme des vidéos sans image : supprimez-les dans LibrePhotos, et une analyse ultérieure ne les reprend pas. Une Motion Photo dont la vidéo ne peut pas être extraite, parce que le fichier a disparu ou que le disque est plein, est aussi un avertissement, et la photo est conservée sans son mouvement.

<Since version="1.7.0" /> L’application Windows n’enregistre plus de rapport quand un navigateur coupe sa connexion alors que le serveur répond encore, par exemple un onglet fermé ou rechargé pendant le chargement de la page. La boucle d’événements Windows de Python l’enregistre dans le journal comme « Exception in callback _ProactorBasePipeTransport._call_connection_lost() » avec une `ConnectionResetError` (WinError 10054) ou WinError 10022 ; rien n’allait mal, et le journal affiche toujours la ligne.

<Since version="1.8.0" /> Une panne du réseau ou de la base de données autour de LibrePhotos ne crée pas non plus de rapport : une base de données inaccessible pendant que LibrePhotos s’y connecte, par exemple le temps que son conteneur redémarre, le téléchargement d’un modèle d’IA qui échoue encore après sa dernière tentative ou qui s’arrête parce que le disque est plein, et un [fournisseur de connexion qui ne répond pas](settings/single-sign-on.md#when-something-goes-wrong). Le journal contient un avertissement, et une tâche qui avait besoin du modèle échoue et en donne la raison. Une requête qui échoue sur une connexion à la base de données qui fonctionne, et un serveur de modèles qui répond par une erreur, sont toujours signalés.

<Since version="1.9.0" /> Arrêter ou mettre à jour LibrePhotos alors qu’un navigateur garde encore une réponse ouverte, généralement une vidéo qu’il a mise en pause ou chargée en partie, ne crée plus non plus de rapport. Le serveur attend une telle réponse pendant un moment (20 secondes dans Docker, `--timeout-graceful-shutdown`), puis y met fin et consigne « Cancel 1 running task(s), timeout graceful shutdown exceeded » ; le navigateur interroge de nouveau le serveur redémarré. Le journal contient aussi un avertissement qui nomme la requête interrompue, comme `GET /media/video/... was still answering when the server stopped`. Toute autre erreur d’une requête est toujours signalée.

## Les choix {#the-choices}

**Administration > Rapports d’erreurs** décide où vont les nouveaux rapports :

- **Désactivé : garder les rapports sur ce serveur** (par défaut). Les rapports sont enregistrés et rien n’est envoyé.
- **Mon propre serveur** : votre propre projet [GlitchTip](https://glitchtip.com) ou [Sentry](https://sentry.io). Indiquez son DSN dans [`SENTRY_DSN`](../installation/environment-variables.md#error-reporting) et redémarrez ; d’ici là, ce choix est grisé.
- **Partager avec les mainteneurs de LibrePhotos** : le suivi d’erreurs des mainteneurs, à `errors.librephotos.app`. Il nous aide à trouver et à corriger des bogues dont nous n’entendrions sinon parler que dans un ticket.

<Since version="1.8.0" /> LibrePhotos pose la question une seule fois à ses administrateurs, quand le premier rapport a été enregistré : une boîte de dialogue **Aider à corriger les bogues de LibrePhotos ?** avec les mêmes choix et **Pas maintenant**. Tant que rien ne va mal, il ne demande rien. Jusqu’à la version 1.7.0, la configuration initiale posait la question dans une étape à part, et un serveur antérieur aux rapports d’erreurs la posait juste après la mise à jour. Le premier administrateur qui répond répond pour le serveur : la question ne revient pas, sur aucun appareil, et le choix peut être modifié à tout moment sous **Administration > Rapports d’erreurs**.

Activer le partage alors que des rapports sont enregistrés pose d’abord une deuxième question : **Envoyer aussi les rapports enregistrés ?** Elle liste les rapports enregistrés. **Seulement les nouveaux rapports** les laisse sur votre serveur ; **Les envoyer aussi** les envoie également.

## La page Rapports d’erreurs {#the-error-reports-page}

**Rapports d’erreurs** (lié depuis le réglage, à `/admin/error-reports`) liste les rapports enregistrés, du plus récent au plus ancien : l’erreur, si elle vient du serveur ou de l’application web, quand elle s’est produite pour la dernière fois, combien de fois, la version, et si elle a été envoyée. Chaque rapport propose :

- **Envoyer une fois** : envoyer uniquement ce rapport, sans activer le partage. Il va au serveur choisi sous Rapports d’erreurs, ou aux mainteneurs tant que c’est désactivé.
- **Télécharger** : enregistrer le rapport dans un fichier JSON, exactement ce qui serait envoyé.
- **E-mail** : ouvrir votre application de messagerie avec un message aux mainteneurs (`bugs@reports.niaz.omg.lol`) qui nomme l’erreur. Les liens de messagerie ne peuvent pas joindre de fichiers : joignez donc le fichier enregistré par **Télécharger**. Cela fonctionne aussi pour un serveur sans accès à internet. L’adresse est reçue par le [pont de messagerie des rapports](https://github.com/LibrePhotos/librephotos/tree/dev/tools/report-mail-bridge) des mainteneurs, qui fonctionne sur un serveur en Allemagne : il transmet les fichiers de rapport valides au suivi d’erreurs des mainteneurs et rejette tout le reste du message, y compris votre adresse, l’objet et le texte. Un message sans fichier de rapport valide est conservé 30 jours avec votre adresse, l’objet, le texte et les pièces jointes pour que les mainteneurs puissent le lire, puis il est supprimé.
- **Supprimer** : le retirer de votre serveur.

**Tout envoyer** envoie tous les rapports pas encore envoyés ; **Tout supprimer** les retire tous. Les rapports déjà envoyés restent sur le serveur auquel ils sont allés.

Au maximum 30 rapports sont conservés, aucun de plus de 30 jours. La même erreur de nouveau dans la journée compte comme une occurrence supplémentaire du même rapport. <Since version="1.8.0" /> Cela vaut quand deux processus (le serveur et un worker) rencontrent la même erreur au même moment : un seul rapport est créé et envoyé, l’autre compte comme sa deuxième occurrence. Jusqu’à la version 1.7.0, ils pouvaient créer deux rapports, et quand l’envoi était activé, les deux étaient envoyés.

<Since version="1.9.0" /> Après une mise à jour, la même erreur de la nouvelle version est un nouveau rapport, même dans la journée : quand le partage est activé, il est envoyé, si bien que les mainteneurs apprennent qu’un correctif n’a pas aidé. Jusqu’à la version 1.8.0, elle était comptée sur le rapport de la version précédente et n’était pas envoyée.

## Ce que contient un rapport {#what-a-report-holds}

Un rapport est un [événement Sentry](https://develop.sentry.dev/sdk/data-model/event-payloads/) reconstruit à partir d’une liste d’autorisations, si bien qu’un champ que LibrePhotos ne connaît pas ne passe jamais. Il contient :

- l’identifiant, l’heure, le niveau (`error`), la plateforme et le nom du logger de l’événement, la version de LibrePhotos et l’environnement (`production`). <Since version="1.9.0" /> Un serveur qui exécute une build de `dev` ou du code source donne sa version sous la forme `dev+` suivi des dix premiers caractères de son commit, comme `dev+36c95c9c7f`, au lieu de `dev` seul ;
- le type et le message de l’erreur, et sa pile : fichier, fonction, ligne et colonne, et jusqu’à cinq lignes de code autour de chaque ligne ;
- pour une erreur consignée, le message du journal avec ses valeurs remplies ;
- le nom et la version du SDK de rapports d’erreurs, de l’environnement Python, du système d’exploitation et du navigateur, et pour une erreur de l’application web le User-Agent du navigateur ;
- pour une erreur du serveur, la méthode HTTP et le modèle d’URL (comme `/api/photos/{pk}/`), jamais l’adresse elle-même ;
- si elle vient du serveur ou de l’application web.

<Since version="1.9.0" /> Un rapport indique aussi comment LibrePhotos fonctionne, avec des mots d’une courte liste fixe, pour que les mainteneurs puissent distinguer un problème Docker d’un problème de l’application Windows :

| Balise | Valeurs |
| --- | --- |
| `install` | `docker`, `windows-app`, `mac-app`, `linux-app` ou `source` |
| `db` | `sqlite` ou `postgresql` |
| `role` | le processus : `web`, `worker`, un sidecar comme `thumbnail`, ou une commande de gestion comme `scan` ou `migrate` |
| `os` | `linux`, `windows` ou `macos` |
| `arch` | le processeur : `x86_64` ou `arm64` |
| `origin` | `shell`, uniquement pour une erreur de code saisi dans un shell (`python -c`, `manage.py shell`) plutôt que de LibrePhotos lui-même |

Une erreur du serveur contient aussi le nom et la version du système d’exploitation (la version de Windows ou de macOS, sous Linux la version du noyau comme `6.8.0`, avec `wsl2` ou `linuxkit` ajouté pour Docker Desktop) et la version de Python. Une erreur de l’application web ne reçoit que `install` et `db`. Ces informations viennent de LibrePhotos lui-même, jamais de l’erreur, et aucune ne désigne une personne, un dossier ou un ordinateur.

Avant qu’un rapport soit enregistré, chaque texte qu’il contient est nettoyé. Les éléments suivants sont remplacés par des marqueurs comme `<library>`, `<name>` ou `<email>` :

- les chemins sous un dossier de bibliothèque, le dossier de données et le dossier des médias, les autres chemins absolus et les dossiers personnels ;
- les noms de fichiers des photos, des vidéos, des fichiers RAW et des fichiers annexes ;
- les noms d’utilisateur, les prénoms et noms et les adresses e-mail des utilisateurs, et les noms des personnes, des albums, des événements et des étiquettes ;
- les adresses e-mail, les adresses IP, les URL et les noms d’hôte de ce serveur.

<Since version="1.7.0" /> Un nom n’est remplacé que dans le texte d’un message, pas dans les noms de code (fichiers, modules, fonctions, types d’erreurs) que la pile liste. Un nom qui est un nombre, un mot comme « from » ou « not », ou une méthode HTTP comme « POST » est laissé tel quel, si bien qu’une étiquette portant ce nom ne l’efface pas de chaque rapport.

Un rapport ne contient jamais : vos photos, la requête (son adresse, ses paramètres, son corps, ses cookies et ses en-têtes, jetons de connexion compris), l’utilisateur connecté, les fils d’Ariane, les variables locales, les données supplémentaires, les balises que l’erreur portait (seules celles ci-dessus sont définies), les paquets installés, les autres threads, le nom du serveur, ni sa ligne de commande et ses dossiers.

Les chemins du code propre de LibrePhotos sont conservés, rendus relatifs (`api/photos/files.py`, `site-packages/django/...`), pour que la pile reste lisible. Les fichiers de script de l’application web sont conservés sous forme de simples chemins (`/assets/index-abc123.js`).

L’envoi d’un rapport est une requête HTTPS de votre serveur vers le serveur choisi, sans rien d’autre sur votre serveur. Ce serveur voit l’adresse IP de votre serveur, comme avec toute connexion.

## Pour votre propre serveur {#for-your-own-server}

[`SENTRY_DSN`](../installation/environment-variables.md#error-reporting) accepte le DSN d’un projet GlitchTip ou Sentry. Votre serveur reçoit les mêmes rapports nettoyés que les mainteneurs recevraient. [`ERROR_REPORTING_MAINTAINERS_DSN`](../installation/environment-variables.md#error-reporting) contient le projet des mainteneurs ; laissez-le vide pour rendre le partage avec les mainteneurs indisponible sur votre serveur.
