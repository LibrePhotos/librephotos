---
title: "Téléphone et autres appareils"
description: "Ouvrez LibrePhotos sur votre téléphone, avec ou sans mot de passe sur votre propre ordinateur"
sidebar_position: 1.5
---

Cette page concerne les programmes pour [Windows](../installation/windows-standalone.md), [Mac](../installation/macos.md) et <Since version="1.9.0" /> [Linux](../installation/linux.md). Avec Docker, LibrePhotos est ouvert aux autres appareils dès le départ : ouvrez son adresse et connectez-vous.

<Since version="1.8.0" /> Les applications Windows et Mac ne s’ouvrent que sur l’ordinateur où elles tournent, tant que vous ne dites pas le contraire. Jusqu’à la 1.7.0, il fallait une commande pour cela, et un démarrage à l’ouverture de session l’ignorait.

## Ai-je besoin d’un mot de passe ? {#without-a-password}

<Since version="1.9.0" /> Sous Linux, oui : vous en choisissez un quand LibrePhotos demande votre nom. Sous Windows et sur un Mac,
non, tant que LibrePhotos ne s’ouvre que sur votre ordinateur. Ouvrez LibrePhotos et vous voyez vos photos.

Toute personne qui utilise votre compte sur cet ordinateur peut voir vos photos. Les autres comptes du même ordinateur ne le peuvent pas : LibrePhotos ne laisse entrer que la fenêtre qu’il a ouverte lui-même.

Si quelqu’un d’autre utilise votre ordinateur, donnez-lui son propre compte dans Windows ou sur votre Mac. Un mot de passe LibrePhotos ne remplace pas cela : vos photos restent des fichiers dans vos dossiers, et toute personne qui utilise votre compte peut les y ouvrir.

Vous pouvez [laisser votre ordinateur demander qui vous êtes](#ask-each-time), ou définir un mot de passe dans **Menu du compte > Profil**. Un mot de passe devient nécessaire dès que d’autres appareils ouvrent LibrePhotos.

Si LibrePhotos affiche **Ouvrir vos photos** au lieu de vos photos, par exemple dans un autre navigateur, cliquez sur **Ouvrir LibrePhotos**. Une nouvelle fenêtre s’ouvre avec vos photos.

Un mot de passe, une fois défini, ne peut plus être retiré.

## Mon ordinateur peut-il demander qui je suis à la place ? {#ask-each-time}

Oui. LibrePhotos peut demander ce que vous utilisez de toute façon pour votre ordinateur : votre code PIN, votre visage, votre empreinte ou votre mot de passe dans Windows, Touch ID ou le mot de passe sur un Mac. Vous n’avez besoin d’aucun mot de passe pour LibrePhotos.

Cliquez sur **Laisser Windows demander qui je suis à chaque fois** (sur un Mac **Laisser mon Mac demander qui je suis à chaque fois**) quand LibrePhotos demande votre nom, ou activez-le plus tard dans **Menu du compte > Profil**. Votre ordinateur demande aussitôt, pour que vous sachiez que cela marche.

Ensuite, il demande

- quand vous ouvrez LibrePhotos et qu’il était fermé depuis 15 minutes, ou que votre navigateur a été fermé entre-temps,
- quand le programme a été arrêté, par exemple parce que l’ordinateur était éteint,
- après **Se déconnecter**,
- avant que vous choisissiez un mot de passe, changiez votre adresse e-mail, ouvriez LibrePhotos aux autres appareils, ou désactiviez cette option.

Une fenêtre ouverte reste ouverte. Fermez-la ou verrouillez l’ordinateur (**touche Windows + L**, sur un Mac **Contrôle + Commande + Q**) quand vous partez.

Cela écarte les personnes qui s’installent à votre ordinateur pendant votre absence. Cela n’écarte pas celles qui connaissent votre code PIN ou votre mot de passe. Et cela ne protège que LibrePhotos : vos photos restent des fichiers dans vos dossiers, et toute personne qui utilise votre compte peut les y ouvrir.

Si votre compte Windows n’a pas de mot de passe, Windows n’a rien à demander, et LibrePhotos le dit. Si vous ne pouvez plus le confirmer plus tard, par exemple parce que vous avez retiré le mot de passe de votre compte Windows, définissez un mot de passe LibrePhotos avec [la commande](./managing-users.md#change-admin-password) et connectez-vous avec.

Dès que vous avez un mot de passe LibrePhotos, par exemple pour votre téléphone, vous vous connectez avec lui, et votre ordinateur ne demande plus rien.

## Comment ouvrir LibrePhotos sur mon téléphone ? {#open-for-others}

Sur l’ordinateur où LibrePhotos tourne :

1. <Since version="1.9.0" /> Cliquez sur l’icône de téléphone (**Téléphone et famille**) en haut à droite. Jusqu’à la 1.8.0, ouvrez **Menu du compte > Administration** et cliquez sur **Voir comment** sous **Téléphone et autres appareils**. Cela fonctionne toujours.
2. Choisissez un mot de passe si vous n’en avez pas. Vous le saisirez aussi sur votre téléphone.
3. Cliquez sur **L’ouvrir aux autres appareils**. Windows ou votre Mac peut poser une question sur le réseau. Cliquez sur **Autoriser**.

![La page Téléphone et autres appareils : pour l’instant, LibrePhotos ne s’ouvre que sur cet ordinateur. L’utiliser aussi sur mon téléphone ou avec ma famille. Les téléphones et ordinateurs de votre réseau domestique peuvent alors ouvrir LibrePhotos. Votre mot de passe protège vos photos. Vos photos, albums et noms restent tous. Un bouton : L’ouvrir aux autres appareils.](/img/guide/phone-and-other-devices.webp)

Vos photos, albums et noms restent tous. Les téléphones et ordinateurs de votre réseau domestique peuvent maintenant ouvrir LibrePhotos, et votre mot de passe protège vos photos.

Sur votre téléphone :

1. Connectez-le au même Wi-Fi que l’ordinateur.
2. Pointez l’appareil photo vers le code affiché sur l’ordinateur, ou saisissez l’adresse située dessous.
3. Connectez-vous avec votre nom et votre mot de passe.

L’ordinateur doit être allumé et LibrePhotos doit y tourner. L’adresse peut changer, par exemple après un redémarrage du routeur ; la page **Téléphone et autres appareils** affiche toujours l’adresse actuelle.

Cela reste ainsi. LibrePhotos est de nouveau ouvert aux autres appareils chaque fois qu’il tourne, y compris quand il démarre avec Windows ou votre Mac.

Donnez à chaque membre de la famille [un compte](./managing-users.md) et [partagez vos photos avec eux](./sharing.md#sharing-photos-in-a-family).

## Comment sauvegarder mon téléphone ? {#back-up-your-phone}

<Since version="1.9.0" /> Cliquez sur l’icône de téléphone (**Téléphone et famille**) en haut à droite. Dès que votre téléphone peut ouvrir LibrePhotos, la page présente les deux façons de faire :

- **Android, automatique** : installez [UhuruPhotos](./mobile/index.md#uhuruphotos), connectez-vous avec l’adresse de la page et activez **Cloud backup & sync**.
- **iPhone, à la main** : scannez le code, connectez-vous et touchez l’icône d’envoi en haut. Il n’existe pas encore d’application de sauvegarde automatique pour iPhone. Cela fonctionne aussi sur Android.

Les photos vont dans votre [dossier d’envoi](./upload.md#where-are-the-files-saved). Toute personne ayant un compte voit l’icône, pas seulement les administrateurs. Seul un administrateur peut d’abord ouvrir LibrePhotos aux autres appareils.

## Pourquoi mon téléphone ne peut-il pas l’ouvrir ? {#trouble}

- Vérifiez que votre téléphone utilise votre Wi-Fi habituel, pas les données mobiles ni un Wi-Fi invité.
- **Windows, le réseau** : ouvrez **Paramètres > Réseau et Internet**, puis **Wi-Fi** ou **Ethernet** et votre réseau. Choisissez **Réseau privé**. Avec **Réseau public**, Windows n’autorise personne à entrer.
- **Windows, le pare-feu** : si vous avez cliqué sur **Annuler** quand Windows a posé la question, ouvrez **Sécurité Windows > Pare-feu et protection du réseau > Autoriser une application via le pare-feu** et cochez LibrePhotos. Windows peut demander le mot de passe d’un administrateur du PC.
- **Mac** : ouvrez **Réglages Système > Réseau > Pare-feu > Options** et autorisez **LibrePhotos Server**.
- <Since version="1.9.0" /> **Linux** : si votre ordinateur a un pare-feu, [ouvrez-y le port de LibrePhotos](../installation/linux.md#other-devices).
- **LibrePhotos indique que les autres appareils ne peuvent pas se connecter** : un autre programme est peut-être en cause. Redémarrez l’ordinateur et réessayez. Votre mot de passe est déjà enregistré.

Cela concerne votre réseau domestique. LibrePhotos répond en HTTP simple : ne l’utilisez donc pas dans un café ou un hôtel, et n’ouvrez pas le port vers Internet.

## Comment le fermer de nouveau aux autres appareils ? {#only-this-computer}

Ouvrez **Téléphone et autres appareils** sur l’ordinateur et cliquez sur **De nouveau sur cet ordinateur uniquement**. Les autres appareils ne peuvent alors plus ouvrir LibrePhotos. Votre mot de passe reste, ainsi que les comptes des autres personnes.

Faites-le avant d’emporter l’ordinateur sur un autre réseau, par exemple dans un hôtel. Sinon, LibrePhotos est aussi ouvert aux appareils de ce réseau, et seuls les mots de passe protègent vos photos.

## J’ai oublié mon mot de passe {#forgotten-password}

Sur l’ordinateur où LibrePhotos tourne, ouvrez LibrePhotos. Sous **Mot de passe oublié ?**, cliquez sur **En choisir un nouveau sur cet ordinateur**. Windows ou votre Mac demande alors si c’est bien vous :

- **Windows** demande votre code PIN, votre visage ou votre empreinte, ou le mot de passe que vous utilisez pour Windows.
- **Mac** : utilisez Touch ID ou saisissez le mot de passe de votre Mac.
- <Since version="1.9.0" /> **Linux** : LibrePhotos ne peut pas demander cela. La page indique plutôt [la commande](../installation/linux.md#forgotten-password).

Une nouvelle fenêtre s’ouvre ensuite. Saisissez-y un nouveau mot de passe dans l’heure qui suit. Tous les autres appareils doivent se reconnecter.

C’est Windows ou le Mac qui fait cette vérification. LibrePhotos n’entend que oui ou non, sauf pour le mot de passe de Windows : LibrePhotos affiche pour cela la fenêtre de Windows, le transmet à Windows et l’oublie.

Si une telle fenêtre apparaît alors que vous ne l’avez pas demandée, cliquez sur **Annuler**. Elle indique que LibrePhotos demande, et pourquoi. Rien ne change sans votre confirmation. Une fenêtre à laquelle personne ne répond compte comme annulée au bout de cinq minutes ; si elle est encore ouverte à ce moment-là, fermez-la avant de réessayer.

Si votre compte Windows n’a pas de mot de passe, il n’y a rien à vérifier. LibrePhotos le dit et ne change rien. Utilisez alors [la commande](./managing-users.md#change-admin-password), y compris quand vous ne pouvez pas confirmer pour une autre raison.

Cela s’adresse à la personne qui a installé LibrePhotos. Elle peut définir un nouveau mot de passe pour tous les autres dans **Administration > Utilisateurs**. Sur un téléphone ou un autre ordinateur, la page de connexion indique seulement où le faire.

Si la page de connexion indique plutôt une commande, un autre programme empêche d’ouvrir une fenêtre sûre. Redémarrez l’ordinateur et réessayez, ou utilisez la commande.

Pour Docker, voir [Comment changer le mot de passe administrateur](./managing-users.md#change-admin-password).

## Pour les administrateurs : démarrage avec `--host` {#host}

`run --host 0.0.0.0` fonctionne toujours comme avant et n’exige aucun choix sur la page, qui indique alors que LibrePhotos a été démarré avec une adresse propre. Pour laisser la page décider, démarrez LibrePhotos sans `--host`. La connexion sans mot de passe ne fonctionne pas avec `--host` : si vous n’avez pas encore de mot de passe, la page de connexion sur l’ordinateur vous demande d’abord d’en choisir un.

La façon dont LibrePhotos tient les autres à l’écart est décrite dans [Sans mot de passe](../development/contribution/backend/without-password.md).
