/** Une action de la barre d'action contextuelle : son libellé (clé de traduction, avec ses paramètres) et son aspect. */
export interface ActionBarEntry {
  readonly id: string;
  readonly labelKey: string;
  readonly labelParams?: Readonly<Record<string, unknown>>;
  /** `primary` : le seul bouton plein de la barre, l'action principale. */
  readonly variant: 'primary' | 'neutral' | 'danger';
  readonly disabled: boolean;
}
