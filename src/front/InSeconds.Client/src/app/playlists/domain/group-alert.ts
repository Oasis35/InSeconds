/** Un défi de groupe ouvert que le joueur peut jouer (ligne du bloc « Défi de groupe » de la tuile des playlists). */
export interface GroupAlert {
  readonly code: string;
  readonly title: string;
  /** Qui défie : le pseudo du créateur ; `null` si son compte n'existe plus. */
  readonly creatorPseudo: string | null;
  readonly groupName: string;
  readonly memberCount: number;
  readonly playedCount: number;
  /** Le score du joueur et sa place parmi le groupe, une fois sa partie terminée ; `null` avant. */
  readonly myScore: number | null;
  readonly myRank: number | null;
}

/** Les défis que le joueur n'a pas encore terminés : ce qui allume le point de l'onglet Groupes. */
export function pendingAlerts(alerts: readonly GroupAlert[]): readonly GroupAlert[] {
  return alerts.filter(alert => alert.myScore === null);
}

/** Le bloc est réduit : tous les défis affichés ont été réduits par le joueur (un défi neuf rouvre le bloc). */
export function isCollapsed(alerts: readonly GroupAlert[], collapsedCodes: readonly string[]): boolean {
  return alerts.length > 0 && alerts.every(alert => collapsedCodes.includes(alert.code));
}

/** Ce que le navigateur retient de la réduction : les derniers codes réduits, sans doublon, au plus 10. */
export function withCollapsed(collapsedCodes: readonly string[], alerts: readonly GroupAlert[]): string[] {
  return [...new Set([...collapsedCodes, ...alerts.map(alert => alert.code)])].slice(-10);
}
