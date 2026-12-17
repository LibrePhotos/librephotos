import React from "react";
import Link from "@docusaurus/Link";
import { chooserFor } from "@site/src/data/whichProgram";
import type { UseCase } from "@site/src/pages/use-cases/_shared/UseCasePage";

const USE_CASE: UseCase = {
  slug: "archivists",
  pageTitle: "LibrePhotos pour les archivistes et les généalogistes",
  description:
    "Comment LibrePhotos sert les archives familiales, les collections d’histoire locale et les archives d’associations : des fichiers qui restent où ils sont, dates, légendes, droits et visages en XMP standard, reconnaissance de texte, et ce qu’il ne fait pas encore.",
  title: "Une archive qui reste dans vos dossiers et dans des formats ouverts.",
  lead: (
    <>
      Pour une archive familiale, une collection d’histoire locale ou les photos d’une association. LibrePhotos indexe les
      dossiers que vous tenez déjà, les rend cherchables par personnes, lieux, dates et texte, et peut écrire ce que vous
      découvrez sur chaque photo en XMP standard à côté du fichier.
    </>
  ),
  hero: {
    kind: "app",
    id: "albums",
    alt: "La page Albums : vos propres albums, les personnes et les collections d’objets, de tags, de lieux, d’événements et de dossiers",
  },
  problemsLead: (
    <>
      Les questions que posent les collections, et comment LibrePhotos répond à chacune. Chaque réponse renvoie à la page
      de la documentation qui l’explique en détail.
    </>
  ),
  problems: [
    {
      said: "La structure des dossiers, c’est l’archive. Aucun programme ne doit la réorganiser.",
      title: "Indexé sur place, et consultable dossier par dossier",
      body: (
        <p>
          Une analyse lit vos dossiers et ne déplace, ne renomme ni n’écrase jamais un fichier. La vue{" "}
          <strong>Dossiers</strong> montre les photos dans votre propre arborescence. Les fichiers ne bougent que si vous
          choisissez <strong>Déplacer vers un dossier…</strong> ou les renommez vous-même d’après leur date. Un dossier sur
          un disque débranché est ignoré, pas vidé.
        </p>
      ),
      links: [
        { label: "La vue Dossiers", to: "/docs/user-guide/viewing-photos#folders" },
        { label: "Dossiers de la bibliothèque", to: "/docs/user-guide/library#library-folders" },
        { label: "Photos manquantes", to: "/docs/user-guide/missing-photos" },
      ],
    },
    {
      said: "La moitié des numérisations n’a pas de date, et le reste a la date du scanner.",
      title: "Trouver les photos sans date et les dater d’un coup",
      body: (
        <p>
          <strong>Sans horodatage</strong> liste chaque photo qui n’a pas de date. Sélectionnez un carton entier de
          numérisations, et <strong>Modifier la date et l’heure…</strong> donne à toutes la même date ou décale un groupe
          d’une même durée. Les règles de date choisissent la balise de métadonnées ou la partie du nom de fichier d’où
          vient une date.
        </p>
      ),
      links: [
        { label: "Sans horodatage", to: "/docs/user-guide/viewing-photos#without-timestamp" },
        {
          label: "Changer la date de nombreuses photos",
          to: "/docs/user-guide/photo-details#changing-the-date-of-many-photos",
        },
        { label: "Règles de date", to: "/docs/user-guide/settings/date-rules" },
      ],
    },
    {
      said: "Seule ma grand-mère savait qui étaient tous ces gens.",
      title: "Des visages regroupés, nommés une fois, gardés dans le fichier",
      body: (
        <p>
          Les visages sont détectés et regroupés par ressemblance. Vous nommez une personne une fois et confirmez ou
          refusez les suggestions, et vous pouvez tracer un cadre autour d’un visage que l’analyse a manqué. Les noms que
          digiKam ou un autre outil a écrits comme régions de visage sont lus, et{" "}
          <strong>Écrire les noms des personnes dans vos fichiers photo</strong> réécrit vos noms comme régions de visage
          MWG standard.
        </p>
      ),
      links: [
        { label: "Reconnaissance faciale", to: "/docs/user-guide/face-recognition" },
        {
          label: "Ajouter un visage que l’analyse a manqué",
          to: "/docs/user-guide/face-recognition#add-a-face-the-scan-missed",
        },
        {
          label: "Écrire les visages dans vos fichiers",
          to: "/docs/user-guide/face-recognition#writing-face-tags-to-your-files",
        },
      ],
    },
    {
      said: "Cartes postales, lettres et coupures de presse : je dois pouvoir chercher les mots qui y figurent.",
      title: "Reconnaissance de texte, quand vous l’activez",
      body: (
        <p>
          La reconnaissance de texte (OCR) lit le texte qu’elle trouve sur vos photos avec un modèle qui tourne sur votre
          serveur. Le texte devient cherchable, peut être sélectionné et copié dans la visionneuse, et aide à séparer les
          documents des photos. Elle est désactivée sur une nouvelle installation : un administrateur choisit d’abord un
          modèle, et seul le propriétaire d’une photo voit son texte.
        </p>
      ),
      links: [
        { label: "Activer", to: "/docs/user-guide/text-recognition#enabling" },
        { label: "Chercher du texte", to: "/docs/user-guide/text-recognition#searching-for-text" },
      ],
    },
    {
      said: "Les descriptions doivent voyager avec les fichiers.",
      title: "Des légendes dans le fichier, et des suggestions pour commencer",
      body: (
        <p>
          Une légende que vous tapez est enregistrée avec la photo et, quand la réécriture est activée, écrite dans les
          champs de description du fichier. Un modèle de légendes sur votre serveur peut proposer une description qui
          nomme les personnes reconnues et le lieu. La légende générée reste séparée de la vôtre : la recherche la trouve,
          mais elle ne devient votre légende que si vous cliquez dessus, et elle n’est jamais écrite dans le fichier.
        </p>
      ),
      links: [
        { label: "Légendes", to: "/docs/user-guide/image-captioning" },
        { label: "Ce que LibrePhotos écrit", to: "/docs/user-guide/exif-data#what-librephotos-writes" },
      ],
    },
    {
      said: "On sait où la plupart ont été prises. En 1962, il n’y avait pas de GPS.",
      title: "Définir les lieux à la main",
      body: (
        <p>
          Choisissez un endroit sur la carte ou collez des coordonnées, pour une photo ou toute une sélection. Les noms de
          lieux sont cherchés sur votre propre serveur par défaut, et une photo avec une position apparaît sur la carte
          et dans Lieux.
        </p>
      ),
      links: [
        { label: "Définir un lieu à la main", to: "/docs/user-guide/places#setting-a-location-manually" },
        { label: "Lieux", to: "/docs/user-guide/places" },
      ],
    },
    {
      said: "Nous devons dire qui détient les droits de chaque image.",
      title: "Auteur, copyright et licence",
      body: (
        <p>
          Chaque photo a un auteur, une mention de copyright et une licence choisie dans une liste fixe qui comprend les
          licences Creative Commons, CC0 et la Public Domain Mark. Définissez-les pour une photo ou pour plusieurs,
          lisez-les dans les fichiers et réécrivez-les en XMP avec les autres modifications.
        </p>
      ),
      links: [{ label: "Copyright et licences", to: "/docs/user-guide/rights" }],
    },
    {
      said: "La famille et les chercheurs doivent voir la collection, pas la modifier.",
      title: "Partager pour regarder, pas pour modifier",
      body: (
        <p>
          Partagez un album avec d’autres utilisateurs qui peuvent seulement le regarder, partagez toute votre
          bibliothèque en lecture seule, ou envoyez un lien public avec une date d’expiration. Ce que les visiteurs voient
          de chaque photo, comme les dates, les lieux et les noms, dépend de vos réglages de partage public.
        </p>
      ),
      links: [
        { label: "Partage", to: "/docs/user-guide/sharing" },
        { label: "Partager toute votre bibliothèque", to: "/docs/user-guide/sharing#sharing-your-whole-library" },
      ],
    },
    {
      said: "Si ce programme disparaît un jour, le travail ne doit pas disparaître avec lui.",
      title: "Le savoir reste dans des fichiers standard",
      body: (
        <p>
          Quand la réécriture est activée, les dates, légendes, lieux, tags, droits et visages nommés sont en XMP, que
          digiKam et d’autres outils lisent. Un téléchargement ZIP contient les fichiers sidecar avec leurs fichiers.
          LibrePhotos est sous licence MIT et tourne sur du matériel que vous contrôlez.
        </p>
      ),
      links: [
        { label: "Les fichiers sidecar dans un téléchargement", to: "/docs/user-guide/exif-data#sidecars-in-a-download" },
        { label: "Annuler la réécriture", to: "/docs/user-guide/exif-data#undoing-write-back" },
      ],
    },
  ],
  dayLead: "Une journée de travail avec un carton de tirages de famille, du scanner à la boîte de réception d’un cousin.",
  day: [
    {
      when: "Matin",
      title: "Numériser le carton",
      body: (
        <p>
          Vous numérisez un carton de tirages dans un dossier nommé d’après lui. La prochaine analyse de votre
          bibliothèque les récupère sans toucher au dossier.
        </p>
      ),
    },
    {
      when: "Dates",
      title: "Donner au carton sa décennie",
      body: (
        <p>
          Dans <strong>Sans horodatage</strong>, vous sélectionnez les nouvelles numérisations et, avec{" "}
          <strong>Définir</strong>, leur donnez la date écrite au dos de la page d’album.
        </p>
      ),
    },
    {
      when: "Personnes",
      title: "Nommer les visages",
      body: (
        <p>
          Sur la page Visages, les nouveaux visages sont à côté des personnes que vous avez nommées la semaine dernière.
          Vous confirmez les correspondances et nommez le seul nouveau visage que votre tante a reconnu.
        </p>
      ),
    },
    {
      when: "Texte",
      title: "Trouver la carte postale",
      body: (
        <p>
          Avec la reconnaissance de texte activée, une recherche du nom d’une rue trouve la carte postale où il est
          imprimé au recto.
        </p>
      ),
    },
    {
      when: "Après-midi",
      title: "L’écrire une fois",
      body: (
        <p>
          Vous tapez une légende, définissez le lieu et la licence. Avec{" "}
          <strong>Enregistrer dans un fichier sidecar</strong> activé, chaque modification est aussi écrite dans le
          fichier sidecar XMP à côté de la numérisation.
        </p>
      ),
    },
    {
      when: "Soir",
      title: "Montrer à la famille",
      body: (
        <p>
          Vous mettez les meilleures numérisations dans un album et le partagez avec le compte de votre cousin, qui peut
          le regarder mais ne peut rien y changer.
        </p>
      ),
    },
  ],
  gapsLead: "Ce dont une collection peut avoir besoin et que LibrePhotos n’offre pas aujourd’hui.",
  gaps: [
    {
      title: "Pas de dates approximatives",
      body: "Une date est un jour avec une heure. Il n’y a pas de champ pour « vers 1950 » ou pour une année seule : choisissez une date de remplacement et dites-le dans la légende.",
    },
    {
      title: "Un propriétaire par photo",
      body: (
        <>
          Plusieurs bénévoles ne peuvent pas chacun posséder et modifier la même collection depuis leur propre compte (
          <Link href="https://github.com/LibrePhotos/librephotos/issues/395">#395</Link>). Utilisez un compte d’archive
          partagé, comme{" "}
          <Link to="/docs/user-guide/sharing#setup-1-a-family-account">un compte familial</Link>.
        </>
      ),
    },
    {
      title: "Mots-clés à plat",
      body: "Les hiérarchies de mots-clés ne gardent que leur dernier niveau, et il n’y a ni vocabulaire contrôlé ni thésaurus.",
    },
    {
      title: "Les titres sont lus, pas écrits",
      body: "Le titre d’une photo est lu dans le fichier mais pas réécrit, et il n’y a pas de champs de métadonnées personnalisés.",
    },
    {
      title: "Le texte reconnu est stocké en clair",
      body: "Le texte de l’OCR est en clair dans la base de données, y compris le texte des lettres et des pièces d’identité. Réfléchissez-y avant de l’activer.",
    },
    {
      title: "Pas de connexion à deux facteurs",
      body: "Les comptes se connectent avec un mot de passe ou via votre propre fournisseur d’authentification unique ; LibrePhotos n’a pas de second facteur à lui.",
    },
  ],
  start: {
    lead: (
      <>
        <p>
          Installez LibrePhotos sur une machine qui peut accéder aux dossiers de l’archive, indiquez-lui ces dossiers et
          lancez la première analyse. Elle ne fait que lire.
        </p>
        <p>
          Décidez tôt si LibrePhotos peut écrire dans vos fichiers, et si vous utilisez des fichiers sidecar ou les
          fichiers eux-mêmes.
        </p>
      </>
    ),
    actions: [
      { label: "Installer LibrePhotos", to: chooserFor("find"), filled: true },
      { label: "Premiers pas", to: "/docs/user-guide/first-steps" },
      { label: "Données Exif", to: "/docs/user-guide/exif-data" },
    ],
    note: (
      <>
        Pour un serveur sans accès à internet, voir{" "}
        <Link to="/docs/user-guide/offline-setup">Utilisation hors ligne</Link>.
      </>
    ),
  },
  faq: [
    {
      q: "LibrePhotos modifie-t-il ou déplace-t-il mes fichiers ?",
      a: (
        <p>
          Pas de lui-même. Une analyse ne fait que lire. Les fichiers ne sont écrits que si vous réglez{" "}
          <strong>Écrire les modifications dans les fichiers</strong>, et ne sont déplacés ou renommés que si vous le
          choisissez. Une photo supprimée va dans la corbeille, où elle reste jusqu’à ce que son propriétaire la vide,
          sauf si un administrateur règle une suppression automatique.
        </p>
      ),
    },
    {
      q: "Plusieurs bénévoles peuvent-ils travailler sur la même collection ?",
      a: (
        <p>
          Pas comme copropriétaires. Une collection peut appartenir à un compte partagé auquel les bénévoles se
          connectent, et d’autres utilisateurs peuvent recevoir <strong>Peut ajouter des photos</strong> sur un album pour
          y ajouter des photos de leur propre bibliothèque. Voir{" "}
          <Link to="/docs/user-guide/sharing#sharing-photos-in-a-family">Partager des photos en famille</Link>.
        </p>
      ),
    },
    {
      q: "Fonctionne-t-il sans aucune connexion internet ?",
      a: (
        <p>
          Oui, une fois les modèles en place : téléchargez-les une fois et copiez-les, comme le décrit la page{" "}
          <Link to="/docs/user-guide/offline-setup">Utilisation hors ligne</Link>. Les noms de lieux viennent par défaut
          d’une base de données sur votre serveur, et les fonds de carte peuvent être désactivés.
        </p>
      ),
    },
    {
      q: "Que se passe-t-il quand le disque de l’archive n’est pas branché ?",
      a: (
        <p>
          Un dossier de bibliothèque qui ne peut pas être lu affiche <strong>Introuvable</strong>, et les analyses
          l’ignorent sans marquer ses photos comme manquantes. Si une analyse devait marquer d’un coup une grande partie
          d’une bibliothèque comme manquante, elle s’arrête et demande si la bibliothèque est montée.
        </p>
      ),
    },
    {
      q: "La légende générée est-elle assez bonne pour être publiée ?",
      a: (
        <p>
          Voyez-la comme un brouillon. Elle vient d’un petit modèle sur votre serveur et peut se tromper. Elle ne devient
          votre légende que si vous cliquez dessus, et elle n’est jamais écrite dans vos fichiers.
        </p>
      ),
    },
  ],
};

export default USE_CASE;
