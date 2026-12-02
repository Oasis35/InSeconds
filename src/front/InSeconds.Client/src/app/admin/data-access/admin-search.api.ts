import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CatalogueClient } from '../../api/catalogue/api.generated';
import { PlayersClient } from '../../api/players/api.generated';
import { SocialClient } from '../../api/social/api.generated';
import { GroupHit, PlayerHit, SearchIndex, TrackHit } from '../domain/admin-search';

/**
 * Adaptateur de la recherche globale de l'admin : seule porte vers les trois clients générés dont elle lit une liste (comptes, groupes, pool).
 * Il rend des types réduits au strict nécessaire : **jamais l'email** d'un compte ni le code d'un groupe n'en sortent. Les listes sont celles des
 * onglets (mêmes routes `/api/admin*`), aucune route de recherche : le texte tapé reste dans le navigateur, jamais dans une requête ni un journal.
 */
@Injectable()
export class AdminSearchApi {
  private readonly players = inject(PlayersClient);
  private readonly social = inject(SocialClient);
  private readonly catalogue = inject(CatalogueClient);

  /** Les trois listes en parallèle ; une lecture en échec rend sa liste vide et le dit dans `failed`, les autres restent cherchables. */
  async load(): Promise<{ index: SearchIndex; failed: boolean }> {
    const [players, groups, tracks] = await Promise.allSettled([
      firstValueFrom(this.players.listRegisteredPlayers()),
      firstValueFrom(this.social.listAdminGroups()),
      firstValueFrom(this.catalogue.listTracks()),
    ]);
    const playerHits: PlayerHit[] = players.status === 'fulfilled'
      ? players.value.players.flatMap(p => (p.pseudo ? [{ id: p.id, pseudo: p.pseudo }] : []))
      : [];
    const groupHits: GroupHit[] = groups.status === 'fulfilled'
      ? groups.value.groups.map(g => ({ id: g.id, name: g.name, memberCount: g.memberCount }))
      : [];
    const trackHits: TrackHit[] = tracks.status === 'fulfilled'
      ? tracks.value.map(t => ({ id: t.id, artist: t.artist, title: t.title }))
      : [];
    return {
      index: { players: playerHits, groups: groupHits, tracks: trackHits },
      failed: [players, groups, tracks].some(r => r.status === 'rejected'),
    };
  }
}
