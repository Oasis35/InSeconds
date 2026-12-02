import { Injectable, inject } from '@angular/core';
import { GroupHit, PlayerHit, SearchIndex, TrackHit } from '../domain/admin-search';
import { CatalogueApi } from './catalogue.api';
import { AdminGroupsApi } from './groups.api';
import { AdminPlayersApi } from './players.api';

/**
 * Adaptateur de la recherche globale de l'admin : il ne rouvre aucune porte vers les clients générés, il réduit ce que lisent les adaptateurs des
 * onglets (comptes, groupes, pool) à l'identifiant et au texte cherché. **Jamais l'email** d'un compte ni le code d'un groupe n'en sortent. Aucune route
 * de recherche : le texte tapé reste dans le navigateur, jamais dans une requête ni un journal.
 */
@Injectable()
export class AdminSearchApi {
  private readonly players = inject(AdminPlayersApi);
  private readonly groups = inject(AdminGroupsApi);
  private readonly catalogue = inject(CatalogueApi);

  /** Les trois listes en parallèle ; une lecture en échec rend sa liste vide et le dit dans `failed`, les autres restent cherchables. */
  async load(): Promise<{ index: SearchIndex; failed: boolean }> {
    const [players, groups, tracks] = await Promise.allSettled([this.players.listPseudos(), this.groups.list(), this.catalogue.listTracks()]);
    const playerHits: PlayerHit[] = players.status === 'fulfilled' ? players.value : [];
    const groupHits: GroupHit[] = groups.status === 'fulfilled' ? groups.value.map(g => ({ id: g.id, name: g.name, memberCount: g.memberCount })) : [];
    const trackHits: TrackHit[] = tracks.status === 'fulfilled' ? tracks.value.map(t => ({ id: t.id, artist: t.artist, title: t.title })) : [];
    return {
      index: { players: playerHits, groups: groupHits, tracks: trackHits },
      failed: [players, groups, tracks].some(r => r.status === 'rejected'),
    };
  }
}
