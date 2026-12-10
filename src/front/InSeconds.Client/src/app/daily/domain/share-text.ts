/** `jj/mm` d'un jour de jeu (`aaaa-mm-jj`, jour UTC) : la date du défi, pas celle de l'horloge du joueur. */
export function dayLabel(gameDay: string): string {
  const [, month, day] = gameDay.split('-');
  return `${day}/${month}`;
}
