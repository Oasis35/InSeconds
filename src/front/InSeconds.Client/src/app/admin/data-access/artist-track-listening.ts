import { AudioPreviewPlayer } from '../../core/audio-preview/audio-preview.player';

/**
 * Écoute un morceau sous sa clé (un second clic met en pause, une autre clé coupe la première). Rend `false` quand aucune adresse n'a pu être
 * obtenue : le lecteur est alors arrêté.
 */
export async function listenToKey(player: AudioPreviewPlayer, key: string, url: () => Promise<string | null>): Promise<boolean> {
  await player.listen(key, url);
  if (player.key() === key && player.url() === null) {
    player.stop();
    return false;
  }
  return true;
}
