import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CatalogueClient, ContribTrackResult } from '../../api/catalogue/api.generated';
import { ContribTrack } from '../domain/contrib-track';

/**
 * Adaptateur de l'API des contributeurs (module Catalogue) : seule porte d'entrée vers le client généré. Il rend des types du domaine et des
 * promesses ; les erreurs sont celles du client (`toAppError` sait les lire).
 */
@Injectable()
export class ContributionApi {
  private readonly client = inject(CatalogueClient);

  /** Les morceaux que Deezer trouve pour ce texte (sans pochette). */
  async search(query: string): Promise<ContribTrack[]> {
    return (await firstValueFrom(this.client.contribSearch(query))).map(toTrack);
  }

  /** Propose ce morceau. L'API répond toujours « reçu » : le contributeur n'apprend rien du pool (piège 54). */
  async propose(deezerTrackId: number): Promise<void> {
    await firstValueFrom(this.client.contribPropose({ deezerTrackId }));
  }
}

function toTrack(item: ContribTrackResult): ContribTrack {
  return { deezerTrackId: item.deezerTrackId, artist: item.artist, title: item.title, releaseYear: item.releaseYear ?? null, previewUrl: item.previewUrl };
}
