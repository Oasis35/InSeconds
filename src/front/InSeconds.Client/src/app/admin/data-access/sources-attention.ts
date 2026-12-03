import { Injectable, inject } from '@angular/core';
import { sourcesNeedAttention } from '../domain/sources';
import { AdminCounts } from './admin-counts';
import { CatalogueApi } from './catalogue.api';

/**
 * Le point d'alerte du bouton « Sources », lu en silence à l'ouverture du domaine Contenu (une lecture de l'écran Sources, comme le compte
 * « À valider »). L'écran Sources ouvert le met ensuite à jour sans relire. Un échec ne dit rien : le bouton reste sans point.
 * Fourni par la route (il lit le client du catalogue).
 */
@Injectable()
export class SourcesAttention {
  private readonly api = inject(CatalogueApi);
  private readonly counts = inject(AdminCounts);
  private loading = false;

  async load(): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    try {
      const sources = await this.api.getSources();
      // L'écran Sources ouvert entre-temps a déjà posé un état plus frais : on ne l'écrase pas.
      if (this.counts.sourcesAttention() === null) this.counts.setSourcesAttention(sourcesNeedAttention(sources));
    } catch {
      // Silencieux : le point n'est qu'un confort de la navigation.
    } finally {
      this.loading = false;
    }
  }
}
