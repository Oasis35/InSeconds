import { signal } from '@angular/core';

/**
 * La tuile « Blind test maison » est affichée et porte une action (le droit testeur, au lancement, et au moins une playlist à rejouer). Elle l'écrit, `providePlaylists` le lit : c'est ce qui dit à l'accueil que l'entrée
 * peut passer devant le résultat du jour (`leadsWhenChallengesDone`) sans importer la tuile, chargée à la demande. Fichier à part, sans aucune importation.
 */
export const playlistsTileShown = signal(false);
