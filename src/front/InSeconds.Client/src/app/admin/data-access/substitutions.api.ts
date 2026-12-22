import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CatalogueClient, SubstitutionResponse } from '../../api/catalogue/api.generated';
import {
  AdminSubstitution, SAMPLE_SIZE, SubstitutionCounts, SubstitutionDecisionName, SubstitutionFilters, SubstitutionKindName, SubstitutionPlaylistFilter, SubstitutionReason,
} from '../domain/admin-substitution';

/** Une page de la revue : les lignes, le nombre qui passe les filtres, et les compteurs (indépendants des filtres). */
export interface SubstitutionPage {
  readonly items: AdminSubstitution[];
  readonly total: number;
  readonly counts: SubstitutionCounts;
  /** Avec le filtre par playlist : la playlist demandée ; `null` sinon. */
  readonly playlist: SubstitutionPlaylistFilter | null;
}

/**
 * Adaptateur de la revue des remplacements : seule porte vers les routes `/api/admin/catalogue/substitutions` du client généré. Rend des types du domaine ;
 * un refus (404 ligne inconnue, 409 déjà refusée ou original déjà pris) est celui du client (`toAppError`).
 */
@Injectable()
export class AdminSubstitutionsApi {
  private readonly client = inject(CatalogueClient);

  /** La page `page` (à partir de 1) de la liste, ou l'échantillon à relire quand `filters.sample`. */
  async list(filters: SubstitutionFilters, page: number, pageSize: number): Promise<SubstitutionPage> {
    const text = filters.text.trim();
    const response = await firstValueFrom(this.client.listSubstitutions(
      filters.view, filters.closeOnly ? 2 : undefined, undefined, undefined, text === '' ? undefined : text, undefined, page, pageSize, filters.sample ? SAMPLE_SIZE : undefined,
      filters.playlist ?? undefined));
    return {
      items: response.items.map(toSubstitution),
      total: response.total,
      counts: { toReview: response.toReview, reviewed: response.reviewed, rejected: response.rejected, chosen: response.chosen, closeVersions: response.closeVersions },
      playlist: response.playlist ? { id: response.playlist.id, title: response.playlist.title, announced: response.playlist.announced ?? null } : null,
    };
  }

  /** « C'est bon » : la ligne est relue et verrouillée. */
  async confirm(id: number): Promise<void> {
    await firstValueFrom(this.client.confirmSubstitution(id));
  }

  /** Refuse le remplacement : le titre redevient muet, le couple reste refusé. */
  async reject(id: number): Promise<void> {
    await firstValueFrom(this.client.rejectSubstitution(id));
  }

  /** « Changer » : l'admin choisit lui-même le remplaçant (un résultat Deezer avec extrait) ; 422 `catalogue.substitution_replacement_unplayable`, 409 `catalogue.substitution_original_taken`, 503 si Deezer ne répond pas. */
  async replace(id: number, deezerTrackId: number): Promise<void> {
    await firstValueFrom(this.client.replaceSubstitution(id, { deezerTrackId }));
  }

  /** Rétablit un refus (la ligne redevient active, à relire) ; 409 `catalogue.substitution_original_taken` si le titre a déjà un autre remplacement. */
  async restore(id: number): Promise<void> {
    await firstValueFrom(this.client.restoreSubstitution(id));
  }
}

function toSubstitution(s: SubstitutionResponse): AdminSubstitution {
  return {
    id: s.id,
    originalDeezerTrackId: s.originalDeezerTrackId,
    originalArtist: s.originalArtist,
    originalTitle: s.originalTitle,
    originalDurationSeconds: s.originalDurationSeconds ?? null,
    replacementDeezerTrackId: s.replacementDeezerTrackId,
    replacementArtist: s.replacementArtist,
    replacementTitle: s.replacementTitle,
    replacementDurationSeconds: s.replacementDurationSeconds ?? null,
    kind: s.kind as SubstitutionKindName,
    rejected: s.status === 'rejected',
    decision: s.decision as SubstitutionDecisionName,
    gapSeconds: s.durationGapSeconds ?? null,
    reasons: s.reasons as SubstitutionReason[],
    playlists: s.playlists.map(p => ({ id: p.id, title: p.title })),
  };
}
