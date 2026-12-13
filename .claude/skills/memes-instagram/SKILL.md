---
name: memes-instagram
description: Créer des mèmes et des Reels mèmes Instagram pour InSeconds (compte musique et blind test) : vannes, mise en page, logo anti-recadrage, légendes. À utiliser dès que Clément demande des mèmes, un Reel mème ou une légende pour un mème.
argument-hint: [sujet ou format] (ex. 10 vannes Top 50, Reel Buff Doge)
---

# Mèmes Instagram

Compte de mèmes sur la musique et le blind test au sens large, signé discrètement InSeconds. Toujours en français, en tutoyant, sans tiret cadratin.

## Le ton (le plus important)

- Des vannes humaines sur des situations vécues : la chanson qu'on n'arrive pas à nommer, le blind test en famille, le tube qu'on chante en yaourt, la nostalgie du Top 50, les sons TikTok.
- Le mème parle au public, en « tu » ou avec un sujet neutre (« À 14 ans », « Aujourd'hui »), pas au « moi » de l'auteur.
- Des chiffres si la vanne en a besoin, mais avec parcimonie. Jamais les règles du jeu expliquées (paliers, points, barème) : ça fait robot.
- Jamais de pub dans l'image. On ne se moque jamais d'une personne réelle identifiable.
- Des références ultra connues qui ne vieillissent pas (Dragostea Din Tei, Star Ac, Top 50, version accélérée sur TikTok, Jul...). Ne pas inventer une tendance TikTok « du moment » : demander à Clément s'il en a une.

## Les formats

- Modèles de mèmes connus, pris sur imgflip (`https://api.imgflip.com/get_memes` ; l'image vierge d'un modèle est `https://i.imgflip.com/<id en base 36>.jpg`). Formats qui ont plu : Expanding Brain, Buff Doge vs Cheems, Sad Pablo Escobar, Two Buttons, Homer dans la haie, Change My Mind.
- Surtout des images (4:5 ou carré, 1080 px de large), et un Reel mème toutes les trois ou quatre publications.
- Proposer d'abord les vannes en texte (une dizaine au choix), ne générer qu'à la demande.

## La mise en page (codes de Clément)

- Police Open Sans. Titres simples en Open Sans 600 noir ; vannes posées sur l'image en Open Sans 800 blanc avec un gros contour noir (`-webkit-text-stroke` + `paint-order: stroke fill`), comme dans les applis de mèmes.
- Grille propre : marges égales, une seule taille de texte par rôle, images ni déformées ni coupées au hasard, aucun guillemet ni « : » seul en bout de ligne (espaces insécables).
- Deux lignes de texte par côté au maximum : un titre et une chute.

## Le logo

- Le mot IN//SECONDS.CC en Poppins 800, lettres bleu nuit `#0B081E`, « // » ambre `#FF9500`, espacement serré (0,03 em), opacité 60 %, sans fond, sans cadre, sans contour. Sur une zone sombre : le même en blanc à 60 %.
- Fichiers prêts, fond transparent, à 100 % d'opacité : `logo/inseconds-logo-bleu-nuit.png` et `logo/inseconds-logo-blanc.png` (régler l'opacité à 60 % à la pose).
- Placement anti-recadrage : au cœur du mème, entre deux éléments dont la blague a besoin (à la verticale entre les deux chiens, sous la chute de la dernière case, dans une bande entre deux images). Jamais collé dans un coin ni posé sur une pastille.

## Les Reels mèmes

- Vertical 1080x1920, 5 à 8 s, 30 images/s, H.264 (`libx264`, `yuv420p`, `crf 18`), assemblé avec ffmpeg à partir de captures Playwright.
- Le mème au centre de l'écran vertical, sur fond blanc ou noir uni, avec le logo dans le mème (pas dans les marges, qu'on recadre facilement).
- Structure : la situation seule pendant 1 à 2 s (le titre ou la première case), puis la chute qui apparaît d'un coup, puis l'image complète jusqu'à la fin pour laisser lire et que la vidéo boucle. Un simple cut ou un zoom très lent, pas de transition fantaisie.
- Zone sûre d'Instagram : aucun texte dans les 250 px du haut ni les 420 px du bas.
- Aucune musique dans le fichier : Clément ajoute un son tendance depuis la bibliothèque d'Instagram en publiant. Proposer 2 ou 3 idées de sons qui collent à la vanne, sans jamais les télécharger.
- Fournir aussi une couverture (1080x1920, chute lisible dans le carré central 1080x1350) et la légende.

## Les légendes

- Une vanne courte, en minuscules, comme un pote qui commente (ex. « le vrai vieillissement c'est pas les genoux »).
- Puis une promo de trois ou quatre mots dans le même ton (ex. « rééducation sur inseconds.cc »).
- Puis 3 à 5 hashtags à la fin (`#blindtest #meme #musique`...). Pas d'emoji, pas d'appel du type « tague 10 amis ».

## Interdits

- Aucun audio ni aucune pochette Deezer dans un mème, un Reel ou une couverture, quelle que soit la source ; une capture de l'app se prend pochettes masquées (piège 47 du CLAUDE.md).
- Jamais le visage de Clément, jamais faire parler Clément.
- Ne jamais publier à sa place.

## Rendu

Page HTML capturée par Playwright (1080 px de large), fichiers rangés hors du dépôt (dossier partagé du projet). Vérifier chaque rendu en image avant de l'envoyer.
