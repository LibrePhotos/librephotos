---
title: "Gérer plusieurs utilisateurs"
description: "Dans ce document, j’explique comment gérer les utilisateurs"
sidebar_position: 21
---

### Gérer les utilisateurs {#manage-user}

Cliquez sur votre avatar → Administration pour accéder à votre panneau des utilisateurs.

Le panneau des utilisateurs se trouve en bas de la page, au-dessus des journaux du worker.

Vous pouvez créer, supprimer et gérer les utilisateurs de votre instance. Vous pouvez changer le chemin d’analyse, le mot de passe, le nom et l’e-mail d’un utilisateur donné.

<Since version="1.8.0" /> Si vous utilisez l’application Windows ou Mac [sans mot de passe](./other-devices.md#without-a-password), LibrePhotos vous demande d’en choisir un pour vous-même avant de pouvoir créer un second utilisateur.

<Since version="1.8.0" /> Définir ici le mot de passe d’un utilisateur le déconnecte partout en même temps, et il se reconnecte avec le nouveau mot de passe. Votre propre mot de passe et votre propre adresse e-mail se changent dans votre profil, avec votre mot de passe actuel, pas ici. La même chose se produit quand un utilisateur change son propre mot de passe dans son profil (ses autres sessions se terminent, et le navigateur qu’il a utilisé reçoit une nouvelle connexion), quand quelqu’un utilise un lien de réinitialisation du mot de passe, et quand le mot de passe change de toute autre façon, `manage.py changepassword` compris. Définir le mot de passe qu’un utilisateur a déjà ne change rien : un démarrage de conteneur qui exécute `createadmin --update` avec le même `ADMIN_PASSWORD` ne déconnecte donc personne. Une adresse e-mail que vous définissez ici est approuvée pour la connexion unique, voir [Quelles adresses sont approuvées](./settings/single-sign-on.md#which-addresses-are-trusted). Si l’utilisateur a été supprimé pendant que vous le modifiiez, l’enregistrement répond que l’utilisateur n’existe plus au lieu de ramener le compte.

<Since version="1.8.0" /> Dans l’administration Django (`/api/django-admin/`), on ne peut pas ajouter d’utilisateurs, le hachage du mot de passe d’un utilisateur et **Email trusted** sont affichés en lecture seule, le personnel qui n’est pas superutilisateur ne peut ni ouvrir, ni modifier, ni supprimer un superutilisateur, seul un superutilisateur peut modifier **Superuser status**, **Staff status**, les groupes et les permissions d’un utilisateur, et seul un superutilisateur peut ajouter, modifier ou supprimer des groupes. Enregistrer un utilisateur là-bas n’écrit que les champs que vous avez modifiés, et une adresse e-mail que vous y changez est approuvée pour la connexion unique. Les connexions échouées à l’administration Django comptent comme les connexions échouées à LibrePhotos, et sa page **Change password** limite les anciens mots de passe erronés comme le fait le profil et vous déconnecte partout ailleurs une fois le mot de passe changé.

<Since version="1.8.0" /> Les photos, les personnes, Mes albums (**Album users**) et les événements (**Album autos**) sont en lecture seule dans l’administration Django, comme l’étaient déjà les tâches : vous pouvez les lister, les filtrer, les ouvrir et les supprimer, et **Deduplicate faces** s’exécute toujours sur des photos sélectionnées, mais vous ne pouvez pas en ajouter ni en modifier là-bas. Jusqu’à la 1.7.0, leurs formulaires enregistraient toute la ligne telle qu’elle était à l’ouverture de la page : enregistrer annulait donc, sans message, ce qu’une analyse, un worker ou une autre personne avait changé entre-temps. Modifiez-les dans LibrePhotos lui-même. En supprimer une dans l’administration Django retire la ligne et prévient les applications synchronisées, comme avant ; cela ne supprime pas le fichier d’une photo du disque.

<Since version="1.5.0" /> La flèche circulaire à côté du dossier d’analyse d’un utilisateur analyse tout de suite la bibliothèque de cet utilisateur, la même analyse que le bouton **Analyser** de sa page Bibliothèque : la tâche est la sienne et apparaît dans sa liste de tâches. Pendant qu’elle s’exécute, la flèche affiche sa progression. Après avoir corrigé le chemin d’analyse d’un utilisateur, vous pouvez donc l’analyser sans vous connecter en tant que lui. Sur votre propre page Bibliothèque, **Modifiez les dossiers de photos dans la zone d’administration** sous **Analyser la bibliothèque** mène à ce tableau. <Since version="1.8.0" /> Jusqu’à la 1.7.0, ce lien s’appelait **Change scan directories in the Admin area**.

**À noter :**
Dans LibrePhotos, le système de fichiers fait foi pour l’organisation des photos. Cela signifie que la structure des dossiers détermine la façon dont les photos sont regroupées et accessibles dans l’application.

Pour isoler les utilisateurs et leurs collections de photos, créez un sous-dossier pour chaque utilisateur dans le dossier que vous avez défini comme `scanDirectory` dans votre fichier `.env`, le dossier que LibrePhotos monte en tant que `/data`. Dans LibrePhotos, ils apparaissent comme `/data/user1`, `/data/user2`, etc., et c’est le chemin que vous attribuez comme dossier d’analyse de chaque utilisateur. Créez les dossiers avant de les attribuer : LibrePhotos n’accepte que des dossiers qui existent déjà sous `/data`. Ainsi, les utilisateurs ne voient et ne manipulent que les photos de leurs dossiers désignés.

<Since version="1.5.0" /> Vous pouvez créer un tel dossier dans la boîte de dialogue de modification de l’utilisateur : choisissez le dossier dans lequel il se place, cliquez sur **Nouveau dossier** au-dessus de la liste des dossiers, saisissez son nom et appuyez sur Entrée. Le nouveau dossier est aussitôt choisi comme dossier d’analyse. Seuls les administrateurs peuvent créer des dossiers, uniquement dans `/data`, et un nom ne peut pas contenir `/` ou `\`, être `.` ou `..`, ni être un nom que Windows refuse (comme `CON` ou `a:b`). Si LibrePhotos n’a pas le droit d’écrire dans le dossier, la boîte de dialogue le dit ; créez alors le dossier sur l’hôte.

### Noms d’utilisateur {#usernames}

Les majuscules et les minuscules ne font aucune différence dans un nom d’utilisateur : `Anna` et `anna` sont le même nom. Les gens se connectent avec leur nom en majuscules ou en minuscules, sur le web, dans les applications mobile et de bureau, avec l’authentification Basic et dans l’administration Django.

<Since version="1.8.0" /> Les nouveaux noms sont enregistrés en minuscules, quelle que soit la façon dont le compte est créé : première configuration, inscription libre, **Créer un utilisateur** dans la zone d’administration, `createadmin`, `createuser` et la première connexion via la connexion unique. Un nom qu’un autre compte a déjà dans une autre casse est refusé comme déjà pris, y compris quand vous renommez un utilisateur. Une connexion via la connexion unique dont le nom est pris reçoit un compte avec un autre nom et n’est jamais reliée au compte existant à cause de son nom. Renommer `Anna` en `anna` fonctionne. Les comptes dont les noms ont des majuscules les gardent jusqu’à ce que vous les renommiez ; enregistrer d’autres modifications pour un tel utilisateur ne change pas le nom.

#### Se connecter avec votre nom {#sign-in-name}

<Since version="1.8.0" /> La première configuration ne demande qu’un nom et en fait le nom d’utilisateur, voir [Quel est votre nom ?](./first-steps.md#name). Sur la page de connexion, vous pouvez saisir l’un ou l’autre : `heinz` ou `Heinz Müller`, en majuscules ou en minuscules. Cela fonctionne pour tous les comptes qui ont un prénom ou un nom, aussi dans les applications et avec l’authentification Basic. Un nom d’utilisateur passe toujours en premier. Quand deux comptes ont le même nom, par exemple un père et son fils, le mot de passe décide. Si leurs mots de passe sont aussi identiques, ou si plus de deux comptes ont le nom, le nom ne connecte personne, et chacun utilise son nom d’utilisateur. Le nom complet compte, pas des morceaux de celui-ci. Un administrateur voit chaque nom d’utilisateur dans la zone d’administration sous **Utilisateurs**.

#### Des noms qui ne diffèrent que par la casse {#names-that-differ-only-in-case}

Jusqu’à la 1.7.0, seul le nom exact était comparé : deux comptes pouvaient donc avoir des noms qui ne diffèrent que par la casse, et celui avec des majuscules ne pouvait plus se connecter sur le web. Si votre serveur a deux comptes de ce genre, les deux peuvent se reconnecter après la mise à niveau :

- Le nom exact est cherché en premier : chacun entre donc dans son propre compte en saisissant son nom tel qu’il est affiché dans la zone d’administration.
- Si le mot de passe ne correspond pas à ce compte, il est essayé sur les autres comptes du même nom, celui en minuscules d’abord, puis le plus ancien. Les deux entrent donc avec n’importe quelle graphie, tant que leurs mots de passe diffèrent.

Rien n’est fusionné ni renommé. Renommez l’un des deux pour mettre fin à la confusion.

<Since version="1.8.0" /> Une page publique (`/public/Anna`) s’ouvre sous le nom en majuscules ou en minuscules : un lien copié avec des majuscules ou en minuscules montre donc les mêmes photos. Quand deux comptes ont de tels noms, `/public/Anna` montre les photos du compte nommé exactement `Anna`, et `/public/anna` celles de `anna` ; un nom sans correspondance exacte ouvre le compte en minuscules, puis le plus ancien. Les comptes désactivés sont ignorés, et seules les photos publiques sont affichées. Jusqu’à la 1.7.0, l’application web mettait le nom en minuscules avant de demander la page : la page publique d’un compte dont le nom a des majuscules était donc vide.

<Since version="1.8.0" /> `manage.py createuser <name> <email> --update` définit le mot de passe du compte nommé exactement comme vous l’avez saisi, et seulement ensuite celui d’un autre compte de ce nom dans une autre casse. Jusqu’à la 1.7.0, elle cherchait le nom en minuscules : elle pouvait donc changer le mot de passe d’un autre compte que celui que vous aviez nommé.

<Since version="1.8.0" /> `manage.py createadmin <name> <email> --update` fait la même chose pour un superutilisateur, et choisit toujours un superutilisateur avant un compte qui n’en est pas un. Jusqu’à la 1.7.0, elle cherchait le nom en minuscules : avec deux superutilisateurs, elle pouvait donc changer le mot de passe d’un autre compte que celui que vous aviez nommé.

<Since version="1.8.0" /> Un lien d’album sur une page publique (`/public/Anna?album=...`) ouvre cet album pour le nom en majuscules ou en minuscules. Quand deux comptes ont de tels noms, l’album ne s’ouvre que sur la page du compte qui le possède. Le titre **Mes photos publiques** et les actions sur vos propres photos demandent encore que l’adresse écrive exactement votre nom d’utilisateur, puisqu’un autre compte peut avoir le même nom dans une autre casse. Jusqu’à la 1.7.0, la partie album comparait aussi le nom exactement : un lien copié dans une autre casse montrait donc les photos publiques au lieu de l’album.

### Changer le dossier d’analyse d’un utilisateur {#changing-a-users-scan-directory}

<Since version="1.8.0" /> La liste des dossiers de la boîte de dialogue de modification s’ouvre jusqu’au dossier actuel de l’utilisateur et propose toujours tous les autres dossiers que vous pouvez choisir, même quand le dossier actuel a disparu, par exemple parce que son disque n’est pas connecté. La boîte de dialogue peut être enregistrée alors que le dossier a disparu, tant que vous ne le changez pas. Jusqu’à la 1.7.0, la liste n’affichait que le dossier actuel et les dossiers qu’il contient ; un autre dossier devait être saisi.

<Since version="1.5.0" /> Quand vous dirigez un utilisateur vers un autre dossier, ses photos de l’ancien dossier restent les siennes : rien ne passe à un autre utilisateur. La boîte de dialogue de modification compte les photos de l’utilisateur en dehors du nouveau dossier et demande quoi en faire avant l’enregistrement :

- **Les garder dans la bibliothèque de l’utilisateur** (par défaut) : rien ne change, comme avant.
- **Les placer dans la corbeille de l’utilisateur** : après l’enregistrement, une tâche (Mettre à la corbeille les photos hors de la bibliothèque, affichée dans la liste des tâches) les place dans la corbeille de l’utilisateur. Les fichiers sur le disque ne sont pas touchés, et l’utilisateur peut restaurer les photos depuis la corbeille jusqu’à ce qu’elle soit vidée. Le bouton Enregistrer devient rouge et indique combien de photos il déplace.

Les photos du dossier d’importation de l’utilisateur, de ses [autres dossiers de bibliothèque](#several-library-folders-per-user) et les copies de son Nextcloud comptent comme à l’intérieur. Si le dossier d’analyse d’un autre utilisateur contient les mêmes fichiers, la prochaine analyse de cet utilisateur les ajoute à sa propre bibliothèque.

Les dossiers d’analyse de différents utilisateurs ne doivent pas se chevaucher. Chaque photo appartient à exactement un utilisateur : LibrePhotos refuse donc un dossier d’analyse identique au dossier d’analyse d’un autre utilisateur, situé à l’intérieur ou au-dessus, et nomme l’utilisateur avec lequel il entre en conflit. En particulier, dès qu’un utilisateur analyse `/data` lui-même, aucun autre utilisateur ne peut recevoir un dossier sous `/data` : donnez donc à chaque utilisateur un dossier à lui, administrateur compris. Les installations qui ont déjà des dossiers d’analyse qui se chevauchent continuent de fonctionner et ces utilisateurs peuvent toujours être modifiés ; seul le changement d’un dossier d’analyse vers un dossier qui chevauche est refusé. Deux utilisateurs dont les dossiers d’analyse se chevauchent reçoivent chacun leur propre photo d’un fichier que les deux analysent, avec ses propres miniatures et ses propres vignettes de visages. <Since version="1.4.0" /> Jusqu’à la 1.3.0, la photo du second utilisateur partageait une clé interne avec celle du premier : l’un ou l’autre pouvait donc se voir refuser une photo à lui ou voir la rotation de l’autre. LibrePhotos 1.4.0 répare ces photos une fois au démarrage, en copiant leurs miniatures et leurs vignettes de visages : le premier démarrage prend donc un peu plus de temps et le dossier des miniatures grossit de ces copies.

Si votre compte administrateur analyse déjà `/data` et que vous voulez ajouter d’autres utilisateurs, déplacez les photos de l’administrateur dans un sous-dossier comme `/data/admin`, définissez-le comme dossier d’analyse de l’administrateur et lancez une analyse. Les photos déplacées sont rapprochées de leurs entrées existantes par leur contenu : les notes, les visages et les albums sont donc conservés ; voir [Photos manquantes](./missing-photos.md) pour savoir comment fonctionne ce rapprochement.

<Since version="1.8.0" /> **Ne plus utiliser ce dossier**, sous la liste des dossiers de la boîte de dialogue de modification, retire le dossier à l’utilisateur une fois que vous enregistrez. Les photos que LibrePhotos affiche déjà restent dans leur bibliothèque et rien n’est supprimé dans le dossier, mais LibrePhotos ne cherche plus de nouvelles photos là-bas, et l’utilisateur ne peut plus importer. Une analyse en cours à ce moment n’importe plus rien. Un utilisateur qui a [d’autres dossiers de bibliothèque](#several-library-folders-per-user) doit d’abord y renoncer. Un administrateur trouve le même bouton pour son propre dossier sous **Paramètres → Compte et dossier de photos**. Jusqu’à la 1.7.0, un dossier ne pouvait être remplacé que par un autre.

### Plusieurs dossiers de bibliothèque par utilisateur {#several-library-folders-per-user}

<Since version="1.5.0" /> La bibliothèque d’un utilisateur peut s’étendre sur plus d’un dossier, par exemple un dossier à lui et un dossier familial partagé, ou un second disque. Le dossier d’analyse reste le dossier principal de l’utilisateur (les importations vont en dessous, sauf si un dossier d’importation est défini) ; d’autres dossiers s’ajoutent dans la boîte de dialogue de modification de l’utilisateur, sous **Dossiers de la bibliothèque** :

1. Ouvrez l’utilisateur dans la zone d’administration et cliquez sur **Ajouter un dossier** sous **Dossiers de la bibliothèque**.
2. Choisissez un dossier dans l’arborescence (ou saisissez son chemin) et cliquez sur **Ajouter un dossier**. Il doit déjà exister sous `/data`.
3. Lancez une analyse : chaque analyse lit désormais tous les dossiers de la bibliothèque.

La même liste se trouve sur la page **Bibliothèque** de cet utilisateur ; en tant qu’administrateur, vous pouvez y ajouter et y retirer vos propres dossiers. Ajouter ou retirer un dossier dans la boîte de dialogue s’applique tout de suite, sans **Enregistrer**.

Les règles des dossiers d’analyse valent pour chaque dossier de bibliothèque : un dossier ne peut pas être identique à un dossier de la bibliothèque d’un autre utilisateur (dossier d’analyse, dossier d’importation ou autre dossier), ni situé à l’intérieur ou au-dessus, et l’erreur nomme l’utilisateur avec lequel il entre en conflit. Dans une même bibliothèque, les dossiers ne peuvent pas non plus se chevaucher : un dossier à l’intérieur du dossier d’analyse fait déjà partie de la bibliothèque. Un dossier d’analyse qui contiendrait l’un des autres dossiers de l’utilisateur est refusé jusqu’à ce que vous retiriez ce dossier.

<Since version="1.8.0" /> Les règles valent aussi quand deux administrateurs changent des dossiers en même temps : la vérification et le changement se font l’un après l’autre, et le second changement est donc refusé quand il entre en conflit avec le premier. Jusqu’à la 1.7.0, deux changements faits au même moment pouvaient passer tous les deux et laisser deux utilisateurs avec des dossiers qui se chevauchent.

**Retirer…** dans le menu d’un dossier le sort de la bibliothèque. Ses fichiers restent sur le disque et ses photos restent à l’utilisateur, hors de la bibliothèque ; cochez **Placer aussi ses photos dans la corbeille de l’utilisateur** pour les placer dans la corbeille juste après, comme quand le dossier d’analyse change. Le dossier principal ne se retire pas ici : choisissez un autre dossier de photos dans la boîte de dialogue de modification, ou **Ne plus utiliser ce dossier** une fois les autres dossiers retirés.

<Since version="1.8.0" /> Pendant que ses photos sont placées dans la corbeille, chacune est revérifiée : si vous rajoutez le dossier, remettez le dossier d’analyse ou déplacez des photos dans la bibliothèque entre-temps, ces photos restent. Une photo qui est déplacée vers un autre dossier à ce moment-là est aussi laissée tranquille. Le résultat de la tâche, dans la liste des tâches, indique combien de photos sont allées à la corbeille (`trashed_count`) et combien sont encore hors de la bibliothèque (`still_outside_count`). Jusqu’à la 1.7.0, chaque photo qui était hors de la bibliothèque au démarrage de la tâche allait à la corbeille.

<Since version="1.8.0" /> Une analyse en cours au moment où vous changez le dossier d’analyse, le dossier d’importation ou les dossiers de bibliothèque d’un utilisateur n’importe rien d’un dossier qui n’est plus dans la bibliothèque. L’entrée de l’analyse dans la liste des tâches indique alors combien de fichiers elle n’a pas importés pour cette raison. Jusqu’à la 1.7.0, elle importait les fichiers qu’elle avait déjà trouvés dans l’ancien dossier.

Un dossier qui ne peut pas être lu (un disque débranché) est affiché comme **Introuvable** et ignoré par les analyses ; ses photos ne sont pas marquées comme manquantes.

Chaque utilisateur peut aussi exclure des sous-dossiers de sa propre bibliothèque, depuis la page **Bibliothèque** ; voir [Exclure des sous-dossiers](./library.md#leaving-subfolders-out).

Pour que plusieurs utilisateurs voient les mêmes photos, gardez les photos dans la bibliothèque d’un utilisateur et partagez-les depuis là : les albums et les photos individuelles peuvent être partagés avec d’autres utilisateurs de l’instance, voir [Partage](./sharing.md). [Partager des photos en famille](./sharing.md#sharing-photos-in-a-family) compare les configurations qu’un foyer peut utiliser.

Bien que l’application enregistre les métadonnées (par exemple les étiquettes, les albums, les données de reconnaissance faciale) utilisateur par utilisateur dans sa base de données, elle ne restreint pas par nature l’accès aux photos elles-mêmes. Les permissions d’accès doivent être gérées par le système de fichiers et les chemins.

La séparation ne gardera pas non plus les photos « privées », car l’administrateur du système hôte peut voir toutes les images.

## Supprimer un utilisateur {#deleting-a-user}

L’icône rouge de corbeille dans la ligne d’un utilisateur supprime ce compte. Les comptes administrateurs ne peuvent pas être supprimés : l’icône est donc grisée pour eux.

Supprimer un utilisateur supprime le compte, qui ne peut donc plus se connecter, mais ne supprime pas la bibliothèque de l’utilisateur. Ses photos, ses albums, ses étiquettes et ses piles restent dans la base de données et sont confiés à un compte de substitution désactivé appelé `deleted`, qui ne peut pas se connecter et n’est pas listé dans la zone d’administration. Rien n’est supprimé du disque : les fichiers d’origine et leurs miniatures restent où ils sont. Si les photos doivent aussi disparaître, elles doivent être supprimées de la bibliothèque de cet utilisateur tant que le compte existe (voir [Corbeille](./trash.md)).

Depuis la 1.3.0, supprimer un utilisateur désactive aussi tout ce qui est à lui et que des personnes sans compte pouvaient ouvrir : liens d’albums publics, liens de photos et photos publiques. Ces liens cessent de fonctionner pour quiconque les ouvre. Personne ne peut se connecter en tant que `deleted` : personne ne pourrait donc les désactiver plus tard. Les liens laissés actifs par des utilisateurs supprimés avec une version plus ancienne sont désactivés quand vous passez à la 1.3.0. <Since version="1.8.0" /> Cela comprend un lien que l’utilisateur active pendant que la suppression est encore en cours.

<Since version="1.8.0" /> Supprimer un utilisateur qui a beaucoup de photos prend un moment. Si l’utilisateur crée une pile, nomme un visage ou en dessine un entre-temps, sur un autre appareil par exemple, cette requête attend la suppression puis le déconnecte, au lieu d’échouer avec une erreur du serveur. La pile ou le nom va soit à `deleted` avec le reste de la bibliothèque, soit n’est pas enregistré. Un regroupement de visages de sa part qui se termine après la suppression s’arrête comme annulé, pas comme échoué.

Les albums et les photos que l’utilisateur a partagés avec d’autres utilisateurs de l’instance restent partagés. Ces utilisateurs continuent de les voir, désormais possédés par `deleted`. Les photos que d’autres utilisateurs avaient partagées avec l’utilisateur supprimé sont retirées des albums de l’utilisateur supprimé, pour que les personnes avec qui ces albums sont partagés ne puissent pas les ouvrir plus tard. Les photos restent dans les bibliothèques de leurs propriétaires.

Un utilisateur supprimé après un autre peut avoir un album ou une étiquette du même nom que ceux que `deleted` détient déjà. Deux albums ne sont jamais mélangés en un seul : personne ne voit donc les photos d’un utilisateur par les partages d’un autre :

- Un album créé par l’utilisateur reçoit son nom d’utilisateur ajouté à son titre, par exemple `Holiday (bob)`, et garde ses photos et les utilisateurs avec qui il est partagé.
- Un album généré (un événement, un jour, un lieu ou un objet) est abandonné. Ses photos sont conservées.
- Une étiquette est fusionnée avec l’étiquette du même nom. Les étiquettes ne sont partagées avec personne.

<Since version="1.8.0" /> Vous pouvez supprimer autant d’utilisateurs que vous voulez, l’un après l’autre. En 1.7.0, seul le premier utilisateur dont les photos avaient été analysées pour les visages pouvait être supprimé : chacun des suivants répondait par une erreur et restait, même quand le premier avait été supprimé avec une version plus ancienne. Rien n’était perdu, et supprimer de nouveau l’utilisateur fonctionne après la mise à jour. Les visages de tous les utilisateurs supprimés restent avec leurs photos.

Deux utilisateurs supprimés peuvent avoir eu des photos du même fichier, par exemple quand le dossier d’un utilisateur supprimé a été donné à un nouvel utilisateur qui est supprimé plus tard lui aussi. Les deux photos restent, chacune avec sa propre légende, ses propres personnes et ses propres partages, et tous ceux avec qui une photo est partagée continuent de voir et de télécharger le même fichier.

## Dossier d’importation {#upload-folder}

Les photos importées par l’interface web ou sauvegardées par l’application mobile sont écrites dans un dossier `uploads` à l’intérieur du dossier d’analyse de l’utilisateur : `/data/user1/uploads/web/`. La boîte de dialogue de modification de l’utilisateur dans la zone d’administration affiche le dossier où atterrissent les importations sous le dossier d’analyse.

Depuis la 1.3.0, vous pouvez mettre les importations d’un utilisateur ailleurs : choisissez un dossier dans le champ **Dossier d’importation** de la même boîte de dialogue. Il est vérifié comme un dossier d’analyse : il doit déjà exister sous `/data`, et il ne doit pas être à l’intérieur, au-dessus ou identique au dossier d’analyse d’un autre utilisateur ou au dossier d’importation d’un autre utilisateur. Un dossier à l’intérieur du propre dossier d’analyse de l’utilisateur convient. Les photos importées sont analysées dans la bibliothèque de celui qui les a importées : un dossier d’importation compte donc comme faisant partie des fichiers de cet utilisateur, et la même règle refuse aussi un dossier d’analyse qui est à l’intérieur, au-dessus ou identique au dossier d’importation d’un autre utilisateur ; l’erreur nomme l’utilisateur et indique si cela entre en conflit avec sa bibliothèque ou son dossier d’importation. Comme pour les dossiers d’analyse, une valeur qui chevauche déjà est conservée quand vous enregistrez l’utilisateur sans la changer. Les importations vont alors dans `<upload folder>/web/`. Videz le champ pour revenir à la valeur par défaut.

Les photos importées appartiennent toujours à l’utilisateur qui les a importées. Si le dossier d’importation est en dehors du dossier d’analyse de l’utilisateur, les photos apparaissent quand même dans sa bibliothèque, mais une analyse du dossier d’analyse ne regarde pas dans ce dossier et la vue par dossiers ne le liste pas.

<Since version="1.8.0" /> Quand LibrePhotos n’a pas le droit d’écrire dans le dossier d’importation, parce qu’il est en lecture seule ou appartient à un autre utilisateur du système, une importation se termine par un message qui le dit : un administrateur voit le dossier et ce qu’il faut faire, les autres utilisateurs sont invités à prévenir leur administrateur. Un disque plein se termine par un message qui le dit : un administrateur voit le dossier, les autres utilisateurs sont invités à libérer de l’espace ou à prévenir leur administrateur. Réessayez l’importation une fois le dossier réparé. Une importation qui n’était pas terminée est retirée du serveur au bout d’un jour. Jusqu’à la 1.7.0, les deux cas répondaient par une erreur du serveur.


## Donner automatiquement son propre dossier à chaque utilisateur {#giving-each-user-their-own-folder-automatically}

Administration → Paramètres du site a un interrupteur **Créer un dossier pour chaque nouvel utilisateur**, désactivé par défaut. Activé, créer un utilisateur (depuis le panneau d’administration, depuis l’inscription libre ou via la connexion unique) crée aussi `/data/<username>` et l’attribue comme dossier d’analyse de cet utilisateur : vous n’avez donc plus à créer le dossier sur l’hôte et à l’attribuer à la main pour chaque compte.

Cela ne fonctionne que lorsque votre propre dossier d’analyse est un sous-dossier comme `/data/admin`, pas `/data` lui-même. Les dossiers d’analyse de différents utilisateurs ne peuvent pas se chevaucher (voir plus haut) : tant qu’un utilisateur analyse `/data`, chaque dossier `/data/<username>` est refusé.

Ce qu’il ne fait délibérément pas :

- Il n’écrase jamais un dossier d’analyse que vous avez saisi dans le formulaire de création. Un chemin explicite l’emporte.
- Il ne fait jamais échouer la création d’un compte. Si `/data` est en lecture seule, si le nom d’utilisateur ne désigne pas un simple dossier (comme `.` ou `..`), ou si le dossier chevaucherait un dossier qu’un autre utilisateur analyse déjà, le compte est quand même créé, mais sans dossier d’analyse, et la raison est écrite dans le journal du backend. Rien n’est créé sur le disque dans ce cas. Attribuez un dossier à la main ensuite.
- Il ne donne pas à un compte inscrit librement ou via la connexion unique un dossier qui existe déjà. Sinon, n’importe qui pouvant s’inscrire pourrait s’emparer de, disons, `/data/family` en choisissant simplement `family` comme nom d’utilisateur. Un tel compte est créé sans dossier d’analyse. Quand **vous** créez un utilisateur dans le panneau d’administration et que `/data/<username>` existe déjà, ce dossier est attribué, puisque vous pouvez voir ce qu’il contient.
- Il ne touche pas aux utilisateurs existants. Seuls les comptes créés pendant que l’interrupteur est activé reçoivent un dossier.

## Inscription des utilisateurs {#user-registration}

Cliquez sur votre avatar → Administration pour accéder au réglage d’inscription des utilisateurs.

Vous pouvez aussi activer l’inscription des utilisateurs, où les utilisateurs peuvent créer eux-mêmes un compte. Ils ne peuvent pas changer le chemin, ce qui signifie que l’administrateur garde le contrôle total.

Sauf si [Créer un dossier pour chaque nouvel utilisateur](#giving-each-user-their-own-folder-automatically) est activé, un compte inscrit librement est créé sans dossier d’analyse : le nouvel utilisateur voit donc une bibliothèque vide et on lui dit de contacter son administrateur s’il essaie d’analyser ou d’importer. Après l’inscription de quelqu’un, ouvrez la zone d’administration, modifiez son compte dans le panneau des utilisateurs en bas de la page et définissez son chemin d’analyse comme décrit plus haut.

## Comment changer le mot de passe administrateur quand vous ne pouvez pas vous connecter {#change-admin-password}

<Since version="1.8.0" /> Dans les applications Windows et Mac, cliquez sur **En choisir un nouveau sur cet ordinateur** sur la page de connexion de l’ordinateur où tourne LibrePhotos, voir [Si vous avez oublié votre mot de passe](./other-devices.md#forgotten-password). Windows ou votre Mac demande si c’est bien vous.

Si cela ne fonctionne pas là, utilisez une commande. LibrePhotos peut continuer de tourner. `[username]` est le nom avec lequel vous vous connectez. Si vous n’avez jamais eu de mot de passe, omettez le nom.

- **Windows** : appuyez sur **Touche Windows + R**, saisissez `cmd` et appuyez sur Entrée. Allez dans [le dossier de LibrePhotos](../installation/windows-administrators.md#running-a-command) et exécutez :

  ```bat
  start /wait librephotos.exe manage changepassword [username]
  ```

- **Mac** : ouvrez **Terminal** et exécutez :

  ```bash
  "/Applications/LibrePhotos Server.app/Contents/MacOS/LibrePhotos Server" manage changepassword [username]
  ```

La commande demande deux fois le nouveau mot de passe. Vous ne le voyez pas pendant que vous le saisissez. Connectez-vous ensuite avec votre nom et le nouveau mot de passe. Sans nom, la commande prend l’unique compte, et liste les noms s’il y en a plusieurs.

Sur toute autre installation, la personne qui fait tourner LibrePhotos peut définir un nouveau mot de passe pour n’importe quel compte avec la commande `manage.py changepassword`. <Since version="1.8.0" /> La page de connexion le dit quand aucun e-mail n’est configuré. Dans Docker :

```bash
docker exec -it [backend container name] python manage.py changepassword [username]
```

Installé depuis les sources, exécutez `python manage.py changepassword [username]` dans `apps/backend`, avec les mêmes variables d’environnement que LibrePhotos lui-même. La commande demande deux fois le nouveau mot de passe, et tous ceux qui étaient connectés avec l’ancien doivent se reconnecter.

Avec Docker, il y a deux autres moyens :

- 1. Si votre `.env` définit les identifiants de l’administrateur, le mot de passe est réinitialisé à chaque démarrage du conteneur du backend. Les clés sont `userName`, `userPass` et `adminEmail` (transmises au backend sous les noms `ADMIN_USERNAME`, `ADMIN_PASSWORD` et `ADMIN_EMAIL`), et le nom d’utilisateur comme le mot de passe doivent être non vides. Elles ne figurent pas dans le modèle `librephotos.env` fourni : ajoutez-les vous-même, voir [Variables du compte administrateur](../installation/environment-variables.md#admin-account-variables) pour le comportement complet.
- 2. Si l’envoi d’e-mails est configuré sur votre instance, la page de connexion affiche un lien **Mot de passe oublié ?** qui envoie un lien de réinitialisation par e-mail à l’adresse de votre compte. Cela ne fonctionne qu’une fois l’e-mail configuré (Administration → Paramètres du site → E-mail) et si le compte a une adresse e-mail : prévoyez donc les deux *avant* d’être bloqué. Derrière le proxy fourni, définissez aussi `frontendBaseUrl` dans votre `.env` (transmis au backend sous le nom `FRONTEND_BASE_URL`) pour que le lien envoyé par e-mail pointe vers votre adresse publique plutôt que vers l’adresse interne.
