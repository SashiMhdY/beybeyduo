# BeyBeyDuo · Arène Beyblade

Version de [Beybey](https://github.com/bqni/beybey) (par bqni) pensée pour l'**iPhone Duo posé au sol à moitié plié** : l'écran du haut affiche le score, le chrono et la caméra, la moitié basse sert de pupitre avec les gros boutons. Chaque round est **filmé**, rejoué au ralenti et peut être rangé dans l'app Photos.

**▶ https://sashimhdy.github.io/beybeyduo/**

## Ce que BeyBeyDuo ajoute à Beybey

- **Arène posée** : en portrait à moitié plié, affichage en haut et boutons en bas, y compris en fin de round (Round suivant, Annuler, Photos). Raccourci « Arène posée » sur l'écran Match.
- **Vidéo des rounds** (`js/video.js`) : la caméra filme du 3, 2, 1 jusqu'à 2 secondes après le point, puis le ralenti passe à l'écran (×0,5, ×0,25 ou vitesse normale).
- **Photos** : le bouton ouvre la feuille de partage de l'iPhone, où « Enregistrer la vidéo » range le clip dans Photos. Une web app ne peut pas écrire seule dans Photos, d'où cette touche en plus. En fin de match, « Tout le match dans Photos » envoie tous les rounds d'un coup.
- **Highlight** : en fin de match, une seule vidéo avec, pour chaque round, les 5 secondes qui précèdent l'appui sur le finish (secondes -7 à -2 de la vidéo du round), un carton par round et le vainqueur à la fin. Le montage se fait dans le téléphone (canevas + MediaRecorder, en temps réel), sans serveur.
- **Mes vidéos** (Options ou écran Match) : revoir, envoyer dans Photos, supprimer.
- Réglages vidéo : caméra avant ou arrière, micro, 720p ou 1080p, score incrusté dans l'image.
- **Déplié à plat** : joueurs et builds côte à côte sur le grand écran.

Le reste vient de Beybey : collection et catalogue, builds, matchs simples et 3v3, historique, profil, amis et partage par QR. Les liens et QR de Beybey s'ouvrent aussi dans BeyBeyDuo.

## Installer sur l'iPhone

Safari > Partager > **Sur l'écran d'accueil**, puis joue toujours depuis l'icône. Au premier match, autorise la caméra (et le micro si tu veux le son).

## Données

Tout reste sur le téléphone. Toupies, historique et profil : *Options > Exporter* pour sauvegarder. Les vidéos ne sont pas dans cette sauvegarde : envoie-les dans Photos.

## Licence

Code de Beybey : (c) 2026 bqni, [PolyForm Noncommercial 1.0.0](LICENSE). BeyBeyDuo garde la même licence : **sans usage commercial**. Crédits du catalogue, des polices et des bibliothèques dans [CREDITS.txt](CREDITS.txt).
Projet de fan, non affilié à Takara Tomy ni à Hasbro.
