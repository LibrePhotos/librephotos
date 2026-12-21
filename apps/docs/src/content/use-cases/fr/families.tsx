import React from "react";
import Link from "@docusaurus/Link";
import Since from "@site/src/components/Since";
import { chooserFor } from "@site/src/data/whichProgram";
import type { UseCase } from "@site/src/pages/use-cases/_shared/UseCasePage";

const USE_CASE: UseCase = {
  slug: "families",
  pageTitle: "LibrePhotos pour les familles",
  description:
    "Comment LibrePhotos sert un foyer : un compte et une bibliothèque pour chaque personne, le partage d’albums, de personnes et de bibliothèques entières, les visages, les événements et les souvenirs, et ce qu’il ne fait pas encore, comme la sauvegarde du téléphone.",
  title: "Les photos de la famille au même endroit, sur un ordinateur à la maison.",
  lead: (
    <>
      Chacun a son propre compte et sa propre bibliothèque. Vous décidez ce que vous partagez et avec qui : un album, les
      photos d’une personne, ou tout. Les visages, les lieux, les événements et les souvenirs sont calculés sur votre
      propre machine.
    </>
  ),
  hero: {
    kind: "app",
    id: "timeline",
    alt: "Chronologie d’une bibliothèque d’exemple : la bande des souvenirs, puis les photos groupées par jour, les plus récentes en premier, avec le lieu de chaque jour",
  },
  problemsLead: (
    <>
      Ce que rencontrent les familles, et ce que LibrePhotos y répond. Une chose d’abord : LibrePhotos n’a pas encore
      d’application mobile publiée à lui. Lisez <a href="#not-yet">ce qu’il ne fait pas encore</a> avant de décider.
    </>
  ),
  problems: [
    {
      said: "Nos photos sont éparpillées sur quatre téléphones et deux portables.",
      title: "Une bibliothèque pour chaque personne, sur un seul serveur",
      body: (
        <p>
          Un administrateur crée un compte pour chaque personne, chacun avec son propre dossier, ou laisse LibrePhotos
          créer un dossier pour chaque nouvel utilisateur. Les photos arrivent par glisser-déposer dans le navigateur, ou
          par tout outil qui les copie dans ce dossier, et une analyse planifiée les récupère.
        </p>
      ),
      links: [
        { label: "Gérer plusieurs utilisateurs", to: "/docs/user-guide/managing-users" },
        { label: "Importer", to: "/docs/user-guide/upload" },
        { label: "Analyser selon un planning", to: "/docs/user-guide/auto-scan#scan-on-a-schedule" },
      ],
    },
    {
      said: "Je veux les photos des enfants prises par mon conjoint dans ma chronologie. Pas ses captures d’écran.",
      title: "Partager toute une bibliothèque, ou une personne",
      body: (
        <p>
          Partagez votre bibliothèque avec votre conjoint, choisissez ce qu’il voit, et il peut activer{" "}
          <strong>Afficher dans ma chronologie</strong>. Ou partagez une personne, comme votre enfant : les autres ne
          voient que les photos où vous avez nommé ce visage et l’avez approuvé pour le partage.
        </p>
      ),
      links: [
        { label: "Partager toute votre bibliothèque", to: "/docs/user-guide/sharing#sharing-your-whole-library" },
        { label: "Partager une personne", to: "/docs/user-guide/sharing#sharing-a-person" },
      ],
    },
    {
      said: "On a pris tous les deux des photos à l’anniversaire. Maintenant, elles sont à deux endroits.",
      title: "Des albums où d’autres peuvent ajouter des photos",
      body: (
        <p>
          Donnez à quelqu’un <strong>Peut ajouter des photos</strong> sur un album et il y ajoute des photos de sa propre
          bibliothèque. Rien n’est copié, chaque photo reste à son propriétaire, et tous les membres de l’album peuvent
          commenter et aimer.
        </p>
      ),
      links: [
        {
          label: "Des albums où d’autres peuvent ajouter des photos",
          to: "/docs/user-guide/sharing#albums-others-can-add-to",
        },
        { label: "Commentaires et j’aime", to: "/docs/user-guide/sharing#comments-and-likes" },
      ],
    },
    {
      said: "Mamie ne veut pas d’un compte de plus. Elle veut les photos.",
      title: "Liens, diaporamas et codes QR",
      body: (
        <p>
          Un lien public vers un album s’ouvre dans n’importe quel navigateur, avec une date d’expiration si vous voulez,
          et un lien de diaporama le lit en plein écran. <Since version="1.7.0" /> Chaque lien public a aussi un code QR
          à scanner sur l’écran.
        </p>
      ),
      links: [
        { label: "Liens publics", to: "/docs/user-guide/public-links#public-album-sharing-via-link" },
        { label: "Lien de diaporama", to: "/docs/user-guide/public-links#slideshow-link" },
      ],
    },
    {
      said: "Où est la photo de Papi au lac ? C’était il y a des années.",
      title: "Retrouver des personnes et des lieux",
      body: (
        <p>
          Les visages sont regroupés en personnes que vous nommez, et les photos avec une position reçoivent des noms de
          lieux. Cherchez par le nom d’une personne ou d’une ville, ou par ce qu’on voit sur une photo, comme « chien dans
          la neige ». La recherche par contenu marche dès le départ, sans rien à activer.
        </p>
      ),
      links: [
        { label: "Reconnaissance faciale", to: "/docs/user-guide/face-recognition" },
        { label: "Rechercher", to: "/docs/user-guide/search" },
        { label: "Chercher selon ce qu’on voit sur une photo", to: "/docs/user-guide/search#semantic-search" },
      ],
    },
    {
      said: "On prend des milliers de photos et on ne les regarde jamais.",
      title: "Souvenirs, événements et une Rétrospective chaque année",
      body: (
        <p>
          La bande des Souvenirs au-dessus de la chronologie montre ce que vous avez pris ce jour-là les années
          précédentes. Les événements regroupent une sortie dans un album nommé d’après le moment et le lieu. Autour de
          Noël, chacun peut revoir son année en photos dans la <strong>Rétrospective</strong>.
        </p>
      ),
      links: [
        { label: "Souvenirs", to: "/docs/user-guide/memories" },
        { label: "Événements", to: "/docs/user-guide/albums#events" },
      ],
    },
    {
      said: "Tout ce qu’on a est dans Google Photos.",
      title: "Apporter un export Google Takeout",
      body: (
        <p>
          Mettez l’export décompressé dans votre dossier. L’analyse lit les fichiers JSON que Google ajoute, donc les
          dates, les lieux et les descriptions que seul Google Photos connaissait suivent.
        </p>
      ),
      links: [{ label: "Importer un export Google Takeout", to: "/docs/user-guide/google-takeout" }],
    },
    {
      said: "Certaines photos ne regardent personne d’autre.",
      title: "Privé jusqu’à ce que vous partagiez",
      body: (
        <p>
          Chaque photo appartient à une personne, et les autres ne voient que ce que cette personne partage.{" "}
          <strong>Masquées</strong> retire une photo de toutes les vues, et <strong>Archives</strong> la retire de la
          chronologie et des souvenirs.
        </p>
      ),
      links: [
        { label: "Masquées", to: "/docs/user-guide/viewing-photos#hidden" },
        { label: "Archives", to: "/docs/user-guide/viewing-photos#archive" },
      ],
    },
  ],
  showcase: {
    eyebrow: "Sur un téléphone",
    title: "L’application web marche dans le navigateur du téléphone",
    body: (
      <>
        <p>
          En attendant la sortie de l’application officielle, chacun dans la famille peut ouvrir LibrePhotos dans le
          navigateur de son téléphone ou de sa tablette. L’affichage s’adapte à l’écran, avec les pages principales dans
          une barre en bas.
        </p>
        <p>
          Pour sauvegarder un téléphone Android, l’application tierce UhuruPhotos peut envoyer les photos à LibrePhotos.
          Elle est en bêta ouverte sur Google Play.
        </p>
      </>
    ),
    shot: {
      kind: "app",
      id: "timeline",
      phone: true,
      alt: "Chronologie d’une bibliothèque d’exemple : la bande des souvenirs, puis les photos groupées par jour, les plus récentes en premier, avec le lieu de chaque jour, sur un téléphone",
    },
    links: [{ label: "Applications mobiles", to: "/docs/user-guide/mobile" }],
  },
  dayLead: "Un samedi dans un foyer avec un serveur partagé.",
  day: [
    {
      when: "Matin",
      title: "Les photos d’hier sont là",
      body: (
        <p>
          Les photos copiées de votre téléphone hier soir sont dans la chronologie : l’analyse de chaque heure les a
          trouvées dans votre dossier. La bande des Souvenirs montre le même week-end il y a trois ans.
        </p>
      ),
    },
    {
      when: "Avant le déjeuner",
      title: "Approuver les nouvelles photos pour les grands-parents",
      body: (
        <p>
          Vous confirmez les suggestions de visages pour votre fille. Sa page indique que trois nouvelles photos attendent
          d’être partagées avec les grands-parents ; vous en décochez une et approuvez le reste.
        </p>
      ),
    },
    {
      when: "Après-midi",
      title: "Un seul album pour l’anniversaire",
      body: (
        <p>
          Votre conjoint ajoute ses photos de la fête à l’album que vous avez créé, et votre frère laisse un commentaire
          sur le gâteau.
        </p>
      ),
    },
    {
      when: "Soir",
      title: "Diaporama sur grand écran",
      body: (
        <p>
          Vous ouvrez l’album dans le navigateur de l’ordinateur du salon et lancez le diaporama. Mamie reçoit le lien par
          message et regarde chez elle.
        </p>
      ),
    },
  ],
  gapsLead: "Les limites qu’une famille remarquera le plus. Lisez-les avant de faire passer tout le monde.",
  gaps: [
    {
      title: "Pas d’application mobile publiée à lui",
      body: (
        <>
          L’application officielle LibrePhotos pour Android et iOS n’est pas encore publiée. La sauvegarde automatique
          d’un téléphone demande UhuruPhotos (Android, tierce, bêta) ou un outil de synchronisation qui copie dans votre
          dossier. LibrePhotos n’a pas d’application iPhone que vous pouvez installer aujourd’hui.
        </>
      ),
    },
    {
      title: "Pas de bibliothèque possédée en commun",
      body: (
        <>
          Chaque photo a un seul propriétaire. Une bibliothèque partagée que plusieurs personnes modifient n’est pas
          encore possible (<Link href="https://github.com/LibrePhotos/librephotos/issues/395">#395</Link>), et les
          personnes que quelqu’un partage avec vous ne peuvent pas être ajoutées à votre propre page Personnes (
          <Link href="https://github.com/LibrePhotos/librephotos/issues/632">#632</Link>). Les noms que vous
          avez donnés aux visages se partagent : les autres les reçoivent{" "}
          <Link to="/docs/user-guide/sharing#sharing-names">comme suggestions sur leurs propres photos</Link>.
        </>
      ),
    },
    {
      title: "Quelqu’un doit gérer le serveur",
      body: "LibrePhotos tourne sur un ordinateur chez vous ou sur un serveur que vous louez, et cette personne fait les mises à jour et les sauvegardes.",
    },
    {
      title: "Pas de diffusion sur la télé",
      body: "Il n’y a ni Chromecast, ni AirPlay, ni application pour la télé ; un diaporama se lit dans un navigateur.",
    },
    {
      title: "Pas de limite de stockage par personne",
      body: "Chaque utilisateur peut remplir le disque ; il n’y a pas de quotas.",
    },
    {
      title: "Pas d’envoi par des invités ni de liens avec mot de passe",
      body: "Ajouter des photos demande un compte, et les liens publics ne peuvent pas demander de mot de passe.",
    },
  ],
  start: {
    lead: (
      <>
        <p>
          Installez LibrePhotos sur un ordinateur à la maison : le PC ou le Mac familial, ou un NAS ou un petit serveur
          domestique avec Docker. Un NAS qui reste allumé permet à tout le monde de regarder à tout moment.
        </p>
        <p>Créez ensuite un compte pour chaque personne et donnez un dossier à chacune.</p>
      </>
    ),
    actions: [
      { label: "Installer LibrePhotos", to: chooserFor("share"), filled: true },
      { label: "Gérer plusieurs utilisateurs", to: "/docs/user-guide/managing-users" },
      { label: "Partager en famille", to: "/docs/user-guide/sharing#sharing-photos-in-a-family" },
    ],
    note: (
      <>
        Le <Link to="/docs/user-guide/sharing#sharing-photos-in-a-family">guide du partage en famille</Link> compare cinq
        façons d’organiser un foyer.
      </>
    ),
  },
  faq: [
    {
      q: "Peut-on analyser le même dossier à deux ?",
      a: (
        <p>
          Non. LibrePhotos refuse un dossier d’analyse qui chevauche celui d’un autre utilisateur. Utilisez un compte
          familial pour un dossier partagé, ou partagez entre bibliothèques personnelles. Voir{" "}
          <Link to="/docs/user-guide/faq#can-two-users-share-one-photo-folder">la FAQ</Link>.
        </p>
      ),
    },
    {
      q: "Est-ce que ça marche sur un iPhone ?",
      a: (
        <p>
          Dans le navigateur, oui. LibrePhotos n’a pas encore d’application iPhone à installer, et UhuruPhotos est pour
          Android seulement. Les photos d’un iPhone peuvent arriver dans LibrePhotos par import dans le navigateur ou par
          un outil de synchronisation qui les copie dans votre dossier.
        </p>
      ),
    },
    {
      q: "Puis-je le faire tourner sur le PC familial sous Windows ?",
      a: (
        <p>
          Oui. <Link to="/docs/installation/windows-standalone">LibrePhotos pour Windows</Link> n’a pas besoin de
          Docker. <Since version="1.8.0" /> Les autres ouvrent les photos dans leur navigateur, aussi sur leur téléphone,
          à la maison sur le même Wi-Fi : voir{" "}
          <Link to="/docs/user-guide/other-devices">Téléphone et autres appareils</Link>. Le PC doit être allumé pendant
          qu’ils regardent. Jusqu’à la 1.7.0, laisser entrer d’autres appareils demandait une commande.
        </p>
      ),
    },
    {
      q: "Les enfants verront-ils mes photos privées ?",
      a: (
        <p>
          Seulement si vous les partagez. Chaque personne voit sa propre bibliothèque et ce que les autres ont partagé
          avec elle. Si tout le monde se connecte avec un seul identifiant partagé, tout le monde voit tout.
        </p>
      ),
    },
    {
      q: "Combien ça coûte ?",
      a: (
        <p>
          Rien. LibrePhotos est open source sous licence MIT, sans version payante. Vous payez l’ordinateur et les disques
          sur lesquels il tourne.
        </p>
      ),
    },
  ],
};

export default USE_CASE;
