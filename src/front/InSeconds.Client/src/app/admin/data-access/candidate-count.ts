import { Injectable, inject } from '@angular/core';
import { todoCount } from '../domain/candidates';
import { AdminCounts } from './admin-counts';
import { CatalogueApi } from './catalogue.api';

/**
 * Le compte « À valider » du segment, lu en silence à l'ouverture du domaine Contenu, sans attendre l'ouverture du sas (qui le relit ensuite).
 * Un échec ne dit rien : le segment reste nu, et le sas montrera son erreur. Fourni par la route (il lit le client du catalogue).
 */
@Injectable()
export class CandidateCount {
  private readonly api = inject(CatalogueApi);
  private readonly counts = inject(AdminCounts);
  private loading = false;

  async load(): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    try {
      const candidates = await this.api.listCandidates();
      // Le sas ouvert entre-temps a déjà posé un compte plus frais : on ne l'écrase pas.
      if (this.counts.candidates() === null) this.counts.setCandidates(todoCount(candidates));
    } catch {
      // Silencieux : le compte n'est qu'un confort de la navigation.
    } finally {
      this.loading = false;
    }
  }
}
