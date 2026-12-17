import React, { type ReactNode } from "react";
import Link from "@docusaurus/Link";
import useBaseUrl from "@docusaurus/useBaseUrl";
import Since from "@site/src/components/Since";
import { chooserFor } from "@site/src/data/whichProgram";
import type { UseCase } from "@site/src/pages/use-cases/_shared/UseCasePage";

function ViewerLink({ children }: { children: ReactNode }): ReactNode {
  return <a href={useBaseUrl("/viewer")}>{children}</a>;
}

const USE_CASE: UseCase = {
  slug: "photographers",
  pageTitle: "LibrePhotos pour les photographes",
  description:
    "Comment LibrePhotos sert les photographes amateurs et semi-pros : paires RAW+JPEG, notes en étoiles, fichiers sidecar XMP partagés avec digiKam, darktable et Lightroom, recherche par exposition, et ce qu’il ne fait pas encore.",
  title: "Vos fichiers RAW, vos notes et vos fichiers sidecar, sur un serveur que vous gérez vous-même.",
  lead: (
    <>
      LibrePhotos indexe les dossiers où arrivent vos cartes mémoire. Une paire RAW+JPEG reste une seule photo. Les notes
      et les mots-clés que vous avez mis dans digiKam, darktable ou Lightroom suivent depuis les fichiers sidecar XMP, et
      ce que vous changez dans LibrePhotos peut y être réécrit.
    </>
  ),
  hero: {
    kind: "app",
    id: "lightbox",
    alt: "Une photo dans la visionneuse avec son panneau d’informations : légende, personnes, date, fichier, le lieu sur une carte, tags, droits et les albums où elle se trouve",
  },
  problemsLead: (
    <>
      Des problèmes courants, dits comme les photographes les disent, et ce que LibrePhotos y répond. Chaque réponse
      renvoie à la page de la documentation qui l’explique en détail.
    </>
  ),
  problems: [
    {
      said: "Je shoote en RAW+JPEG, et les autres applications me montrent chaque prise deux fois.",
      title: "Une photo par prise, avec son fichier RAW",
      body: (
        <p>
          Quand un fichier RAW et un JPEG ont le même nom dans le même dossier, par exemple <code>IMG_001.CR2</code> et{" "}
          <code>IMG_001.jpg</code>, l’analyse en fait une seule photo avec un badge <strong>RAW</strong>. Les deux fichiers
          restent dans votre bibliothèque, et le téléchargement de la photo contient chacun de ses fichiers. Le filtre de
          recherche <strong>Avec un fichier RAW</strong> les trouve.
        </p>
      ),
      links: [
        { label: "Paires RAW+JPEG", to: "/docs/user-guide/stacks-and-file-variants#rawjpeg-pairs" },
        { label: "Filtres de recherche", to: "/docs/user-guide/search#search-filters" },
      ],
    },
    {
      said: "Mes notes et mes mots-clés vivent dans digiKam. Je ne les refais pas.",
      title: "Les fichiers sidecar sont lus, sous les deux formes de nom",
      body: (
        <p>
          Une analyse lit <code>IMG_2.xmp</code> (Lightroom) et <code>IMG_2.jpg.xmp</code> (digiKam, darktable), ainsi
          que le fichier sidecar du fichier RAW d’une photo, comme <code>IMG_2.CR2.xmp</code>. Les notes, mots-clés,
          légendes, la date, la position et les régions de visage nommées de ces fichiers sidecar arrivent sur la photo,
          et chaque mot-clé devient un tag.
        </p>
      ),
      links: [
        { label: "Quels fichiers sidecar sont lus", to: "/docs/user-guide/exif-data#which-sidecars-are-read" },
        { label: "Ce que LibrePhotos lit", to: "/docs/user-guide/exif-data#what-librephotos-reads" },
      ],
    },
    {
      said: "Si je change quelque chose dans le navigateur, darktable doit le voir aussi.",
      title: "Les modifications réécrites dans le fichier sidecar, si vous le voulez",
      body: (
        <p>
          Réglez <strong>Écrire les modifications dans les fichiers</strong> sur{" "}
          <strong>Enregistrer dans un fichier sidecar</strong> : une note, une date, une rotation, une légende, un lieu,
          un tag ou un copyright que vous changez est alors écrit dans le fichier sidecar déjà présent, en gardant les
          tags de l’autre application. <strong>Écrire les noms des personnes dans vos fichiers photo</strong> y ajoute
          aussi les visages nommés. C’est désactivé par défaut : tant que vous ne l’activez pas, LibrePhotos n’écrit
          jamais dans vos fichiers.
        </p>
      ),
      links: [
        { label: "Ce que LibrePhotos écrit", to: "/docs/user-guide/exif-data#what-librephotos-writes" },
        { label: "Quel fichier sidecar est écrit", to: "/docs/user-guide/exif-data#which-sidecar-is-written" },
      ],
    },
    {
      said: "Je trie avec des étoiles, pas avec un simple cœur.",
      title: "Notez de une à cinq étoiles",
      body: (
        <p>
          Réglez <strong>Comment vous marquez vos meilleures photos</strong> sur <strong>Étoiles</strong>. Dans la
          visionneuse, les touches <code>1</code> à <code>5</code> donnent la note et <code>0</code> l’efface, et la
          grille montre les étoiles de chaque photo. C’est la même note de 0 à 5 qui est lue dans les métadonnées du
          fichier et écrite dedans.
        </p>
      ),
      links: [{ label: "Noter les photos avec des étoiles", to: "/docs/user-guide/viewing-photos#rating-photos-with-stars" }],
    },
    {
      said: "Je veux toutes les photos que j’ai prises au 50 mm à f/1.8.",
      title: "Chercher par appareil, objectif et exposition",
      body: (
        <p>
          Les filtres de recherche affinent les résultats par marque d’appareil, appareil et objectif, par ISO, ouverture
          et focale, par note et par date de prise de vue. <strong>Toutes les métadonnées</strong> dans la visionneuse
          liste chaque balise de métadonnées qu’ExifTool trouve dans le fichier et ses fichiers sidecar, notes du
          fabricant comprises.
        </p>
      ),
      links: [
        { label: "Filtres de recherche", to: "/docs/user-guide/search#search-filters" },
        { label: "Toutes les métadonnées", to: "/docs/user-guide/exif-data#all-metadata" },
      ],
    },
    {
      said: "Les rafales et les copies presque identiques enterrent les bonnes images.",
      title: "Piles et doublons",
      body: (
        <p>
          Les rafales sont reconnues aux noms de fichiers, aux heures de prise de vue et aux marqueurs de rafale de
          l’appareil, et affichées comme une seule pile. La détection des doublons trouve les copies exactes et les
          photos qui se ressemblent beaucoup, et vous laisse vérifier chaque groupe avant que quoi que ce soit aille à
          la corbeille.
        </p>
      ),
      links: [
        { label: "Piles", to: "/docs/user-guide/stacks-and-file-variants#stacks" },
        { label: "Détection des doublons", to: "/docs/user-guide/duplicate-detection" },
      ],
    },
    {
      said: "Je veux juste redresser un horizon, pas ouvrir le développeur RAW.",
      title: "Un éditeur de photos qui garde l’original",
      since: "1.7.0",
      body: (
        <p>
          L’éditeur intégré recadre, redresse, règle la lumière et la couleur, et a des filtres. Un fichier RAW seul est
          développé par le serveur à partir de ses données RAW. La retouche est enregistrée comme des réglages à côté de
          la photo, donc votre fichier n’est jamais modifié et vous pouvez revenir à l’original à tout moment.
        </p>
      ),
      links: [
        { label: "Retoucher des photos", to: "/docs/user-guide/editing-photos" },
        { label: "Les fichiers RAW dans l’éditeur", to: "/docs/user-guide/editing-photos#raw-files" },
      ],
    },
    {
      said: "Quand je montre mon travail, les gens doivent savoir comment ils peuvent l’utiliser.",
      title: "Copyright, auteur et licence",
      body: (
        <p>
          Donnez à une photo, à une sélection ou à toutes vos nouvelles photos une mention de copyright, un auteur et une
          licence comme CC BY 4.0. Ils sont lus dans les champs standard XMP, IPTC et EXIF, réécrits quand la réécriture
          est activée, et montrés sur les pages publiques. Les albums se partagent par un lien qui expire, et quand un
          administrateur active la galerie publique, vous pouvez choisir d’y montrer vos photos publiques.
        </p>
      ),
      links: [
        { label: "Copyright et licences", to: "/docs/user-guide/rights" },
        { label: "Liens publics", to: "/docs/user-guide/public-links#public-album-sharing-via-link" },
      ],
    },
  ],
  showcase: {
    eyebrow: "Application de bureau, aperçu",
    title: "LibrePhotos Viewer sur votre ordinateur",
    since: "1.7.0",
    body: (
      <>
        <p>
          L’application de bureau ouvre les fichiers JPEG, HEIC, AVIF, JPEG XL et RAW d’appareil depuis l’Explorateur ou
          le Finder, et vous permet de les noter, de leur ajouter une légende et des mots-clés. Par défaut, elle
          enregistre ces changements dans un fichier sidecar XMP à côté de l’image, donc digiKam, darktable et le
          serveur LibrePhotos les voient aussi. Elle fonctionne sans serveur, et quand vous vous connectez, elle peut y
          sauvegarder vos dossiers.
        </p>
        <p>
          C’est un aperçu pour Windows et macOS. Les téléchargements sont sur la{" "}
          <ViewerLink>page de LibrePhotos Viewer</ViewerLink>.
        </p>
      </>
    ),
    shot: {
      kind: "file",
      src: "/img/use-cases/viewer-raw-photo.webp",
      alt: "LibrePhotos Viewer montre une photo RAW Nikon NEF d’une route de montagne, avec son panneau Infos : légende, cinq étoiles, l’appareil, l’objectif et l’exposition, et une note indiquant que les modifications sont dans un fichier sidecar XMP à côté de la photo",
      width: 1600,
      height: 900,
      caption: "Un fichier RAW ouvert dans l’application de bureau, avec sa note et sa légende enregistrées dans le fichier sidecar.",
    },
    links: [
      { label: "Application de bureau", to: "/docs/user-guide/desktop" },
      { label: "Où les modifications sont enregistrées", to: "/docs/user-guide/desktop/editing#where-edits-are-saved" },
    ],
  },
  dayLead:
    "Une façon dont peut se passer une soirée après une séance photo. Chaque étape est quelque chose que l’application fait aujourd’hui, sauf mention contraire.",
  day: [
    {
      when: "Soir",
      title: "Copier la carte",
      body: (
        <p>
          Vous copiez la carte mémoire dans un dossier daté de votre photothèque, comme d’habitude. Avec{" "}
          <strong>Analyser les bibliothèques automatiquement</strong> réglé sur <strong>Toutes les heures</strong>, les
          nouvelles prises apparaissent dans la chronologie sans un clic, chaque paire RAW+JPEG comme une seule photo.
        </p>
      ),
    },
    {
      when: "Tri",
      title: "Noter au clavier",
      body: (
        <p>
          Vous ouvrez la première photo et parcourez la séance avec les flèches, en appuyant sur <code>1</code> à{" "}
          <code>5</code>. Les rafales sont en piles, vous voyez donc une image par rafale.
        </p>
      ),
    },
    {
      when: "De retour dans darktable",
      title: "Les notes sont déjà là",
      body: (
        <p>
          Avec <strong>Enregistrer dans un fichier sidecar</strong> activé, vos notes sont dans les fichiers sidecar, donc
          darktable montre les mêmes étoiles quand vous ouvrez le dossier pour développer les meilleures.
        </p>
      ),
    },
    {
      when: "Plus tard",
      title: "Comparer des objectifs",
      body: (
        <p>
          Une recherche avec le filtre d’objectif et une plage d’ouverture liste toutes les prises faites avec cet
          objectif à pleine ouverture, dans des dossiers de plusieurs années.
        </p>
      ),
    },
    {
      when: "Avant d’aller dormir",
      title: "Partager le meilleur",
      body: (
        <p>
          Vous mettez les prises cinq étoiles dans un album, y appliquez la licence CC BY-NC 4.0 et envoyez un lien public
          qui expire dans 30 jours.
        </p>
      ),
    },
  ],
  gapsLead: "Mieux vaut l’entendre ici que le découvrir après la première analyse.",
  gaps: [
    {
      title: "Pas de labels de couleur ni de drapeaux retenir ou rejeter",
      body: "Les photos ont une note et un favori, rien d’autre. Les labels de couleur d’autres outils ne sont pas lus.",
    },
    {
      title: "Les hiérarchies de mots-clés sont aplaties",
      body: (
        <>
          D’un mot-clé hiérarchique, seul le dernier niveau devient un tag, donc <code>Places|USA|San Francisco</code>{" "}
          ajoute <code>San Francisco</code>. <code>HierarchicalSubject</code> n’est jamais écrit.
        </>
      ),
    },
    {
      title: "La réécriture demande un accès en écriture",
      body: "Elle est désactivée par défaut, et une bibliothèque montée en lecture seule ne peut pas être écrite : les modifications restent alors dans LibrePhotos.",
    },
    {
      title: "L’éditeur n’est pas un développeur RAW",
      body: (
        <>
          <Since version="1.7.0" /> Pas de pinceaux, de masques ni de correcteur, pas de corrections d’objectif ni de
          profils d’appareil, et pas de montage vidéo. Une paire RAW+JPEG est retouchée à partir de son JPEG.
        </>
      ),
    },
    {
      title: "Pas de géolocalisation par GPX",
      body: "Les fichiers de trace GPX ne sont pas importés. Géolocalisez d’abord dans un autre outil ; la prochaine analyse lit la nouvelle position.",
    },
    {
      title: "Pas de liens protégés par mot de passe",
      body: "Les liens publics peuvent expirer, mais ne peuvent pas demander de mot de passe.",
    },
  ],
  start: {
    lead: (
      <>
        <p>
          Installez le serveur sur la machine où sont vos photos, et indiquez-lui votre dossier de photos. La première
          analyse ne fait que lire.
        </p>
        <p>
          Pour l’application de bureau, voir la <ViewerLink>page de LibrePhotos Viewer</ViewerLink>.
        </p>
      </>
    ),
    actions: [
      { label: "Installer LibrePhotos", to: chooserFor("find"), filled: true },
      { label: "Premiers pas", to: "/docs/user-guide/first-steps" },
      { label: "LibrePhotos Viewer", to: "/viewer", plainHref: true },
    ],
    note: (
      <>
        Réglez ensuite <strong>Écrire les modifications dans les fichiers</strong> dans les{" "}
        <Link to="/docs/user-guide/settings#metadata-options">Paramètres</Link> si vous voulez vos modifications dans les
        fichiers sidecar.
      </>
    ),
  },
  faq: [
    {
      q: "LibrePhotos modifie-t-il mes fichiers RAW ?",
      a: (
        <p>
          Pas si vous ne le demandez pas. Avec <strong>Écrire les modifications dans les fichiers</strong> sur{" "}
          <strong>Désactivé</strong>, le réglage par défaut, il n’écrit jamais dans vos fichiers, et une analyse ne fait
          que lire. <strong>Enregistrer dans un fichier sidecar</strong> n’écrit que dans le fichier sidecar. L’éditeur
          de photos n’écrit jamais dans le fichier non plus.
        </p>
      ),
    },
    {
      q: "Dans quel fichier sidecar écrit-il ?",
      a: (
        <p>
          Dans celui que la photo a déjà, mis à jour sur place. S’il n’y en a pas, il crée <code>IMG_2.jpg.xmp</code>. Le
          fichier sidecar d’un RAW à côté d’un JPEG est lu mais pas écrit : la modification va dans celui du JPEG. Voir{" "}
          <Link to="/docs/user-guide/exif-data#which-sidecar-is-written">Quel fichier sidecar est écrit</Link>.
        </p>
      ),
    },
    {
      q: "Lit-il les noms de visages que j’ai mis dans digiKam ?",
      a: (
        <p>
          Oui. Les régions de visage au format MWG (<code>XMP-mwg-rs:RegionInfo</code>) avec un nom deviennent des
          visages de la personne qui porte ce nom, en plus de la reconnaissance faciale de LibrePhotos.
        </p>
      ),
    },
    {
      q: "Et un RAW qui est dans un autre dossier que son JPEG ?",
      a: <p>Il devient une photo à part. Les paires ne se forment qu’entre fichiers du même nom dans le même dossier.</p>,
    },
    {
      q: "Un téléchargement contient-il mes modifications ?",
      a: (
        <p>
          Un téléchargement ZIP contient les fichiers sidecar XMP à côté de leurs fichiers, y compris ceux que
          LibrePhotos a écrits. Voir{" "}
          <Link to="/docs/user-guide/exif-data#sidecars-in-a-download">Les fichiers sidecar dans un téléchargement</Link>.
        </p>
      ),
    },
    {
      q: "Remplace-t-il Lightroom ou darktable ?",
      a: (
        <p>
          Non. LibrePhotos est une bibliothèque que vous parcourez, où vous cherchez et que vous partagez dans un
          navigateur. Continuez à développer dans l’outil que vous utilisez ; LibrePhotos lit ce qu’il écrit dans les
          fichiers sidecar.
        </p>
      ),
    },
  ],
};

export default USE_CASE;
