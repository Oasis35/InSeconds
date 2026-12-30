import { CreatedChallenge, HandMadePool, LostTrack, SearchHit } from '../../domain/challenge';
import { DeletionImpact, MyPlaylist, MyPlaylistsView } from '../../domain/my-playlists';
import { UnavailableTracks } from '../../domain/unavailable';
import { GroupAlert, GroupChallengeDetail } from '../../domain/group-alert';
import { CreatorGroup } from '../../domain/play';
import { PlaylistImport } from '../../domain/imports';
import { AddOutcome, CreateOutcome, DeleteOutcome, EditOutcome, PlaylistsApi, PrepareOutcome, RedrawOutcome, ReportOutcome, SearchOutcome, StartImportOutcome } from '../playlists.api';

export const CHALLENGE: CreatedChallenge = {
  code: 'ABCD2345', title: 'Road trip été 2019', coverUrl: 'https://cdn-images.dzcdn.net/images/playlist/abc/250x250-000000-80-0-0.jpg',
  playableTracks: 42, seenTracks: 5, smallPlaylist: false, truncatedFrom: null, truncatedAt: null,
};

/** Un faux adaptateur de l'API Playlists : il rend, dans l'ordre, ce qu'on lui a posé (puis un défi par défaut) et note les appels. */
export class FakePlaylistsApi {
  outcomes: CreateOutcome[] = [];
  readonly calls: string[] = [];
  /** Si posée, résout la prochaine demande à la main (pour voir l'état « en cours »). */
  hold: Promise<void> | null = null;

  create(playlist: string): Promise<CreateOutcome> {
    this.calls.push(`create:${playlist.trim()}`);
    return this.next();
  }

  /** Les préparations que rend « Tes playlists », et le résultat d'une mise en file. */
  mineImports: PlaylistImport[] = [];
  startImportOutcome: StartImportOutcome = { kind: 'ok' };

  imports(): Promise<readonly PlaylistImport[] | null> {
    return Promise.resolve([...this.mineImports]);
  }

  startImport(playlist: string): Promise<StartImportOutcome> {
    this.calls.push(`import:${playlist.trim()}`);
    return Promise.resolve(this.startImportOutcome);
  }

  deleteImport(id: string): Promise<boolean> {
    this.calls.push(`deleteImport:${id}`);
    this.mineImports = this.mineImports.filter(i => i.id !== id);
    return Promise.resolve(true);
  }

  /** Les réponses successives de la préparation (la dernière se répète) ; vide : rien à chercher. */
  prepareOutcomes: PrepareOutcome[] = [];
  /** Si posée, ce que chaque tour de préparation attend avant de répondre, dans l'ordre (pour voir la barre). */
  prepareHolds: Promise<void>[] = [];

  async prepare(playlist: string): Promise<PrepareOutcome> {
    this.calls.push(`prepare:${playlist.trim()}`);
    await this.prepareHolds.shift();
    const outcome = this.prepareOutcomes.length > 1 ? this.prepareOutcomes.shift()! : (this.prepareOutcomes[0] ?? { kind: 'ok', left: 0, unavailable: false });
    return outcome;
  }

  /** Si posé, le prochain tirage remet la playlist en préparation. */
  redrawQueued = false;

  redraw(code: string): Promise<RedrawOutcome> {
    this.calls.push(`redraw:${code}`);
    if (this.redrawQueued) return Promise.resolve({ kind: 'queued' });
    return this.next();
  }

  /** Les défis de groupe ouverts du joueur ; `null` simule une lecture en échec. */
  groupAlertsOutcome: readonly GroupAlert[] | null = [];
  groupAlertCalls = 0;

  groupChallenges(): Promise<readonly GroupAlert[] | null> {
    this.groupAlertCalls++;
    return Promise.resolve(this.groupAlertsOutcome);
  }

  /** Le suivi d'un défi envoyé ; `null` simule une lecture en échec. */
  detailOutcome: GroupChallengeDetail | null = null;
  endOutcome: { readonly kind: 'ok' | 'group_challenge_not_found' | 'error' } = { kind: 'ok' };

  groupChallengeDetail(code: string, groupId: number): Promise<GroupChallengeDetail | null> {
    this.calls.push(`detail:${code}:${groupId}`);
    return Promise.resolve(this.detailOutcome);
  }

  endGroupChallenge(code: string, groupId: number): Promise<{ readonly kind: 'ok' | 'group_challenge_not_found' | 'error' }> {
    this.calls.push(`end:${code}:${groupId}`);
    return Promise.resolve(this.endOutcome);
  }

  /** Les groupes du créateur de la fin de partie ; `null` simule une lecture en échec. */
  groupsOutcome: readonly CreatorGroup[] | null = [];
  challengeGroupOutcome: { readonly kind: 'ok' | 'group_challenge_active' | 'group_not_found' | 'error' } = { kind: 'ok' };

  creatorGroups(code: string): Promise<readonly CreatorGroup[] | null> {
    this.calls.push(`groups:${code}`);
    return Promise.resolve(this.groupsOutcome);
  }

  challengeGroup(code: string, groupId: number): Promise<{ readonly kind: 'ok' | 'group_challenge_active' | 'group_not_found' | 'error' }> {
    this.calls.push(`challengeGroup:${code}:${groupId}`);
    return Promise.resolve(this.challengeGroupOutcome);
  }

  /** Les playlists de « Tes playlists » ; `null` simule une lecture en échec. */
  mineOutcome: MyPlaylist[] | null = [];
  mineCalls = 0;

  /** Les vérifications silencieuses que la liste annonce (la page relit la liste une fois quand c'est plus que 0). */
  mineRefreshing = 0;
  appleMusicOpen = false;

  mine(): Promise<MyPlaylistsView | null> {
    this.mineCalls++;
    return Promise.resolve(this.mineOutcome === null ? null : { playlists: this.mineOutcome, refreshing: this.mineRefreshing, imports: [...this.mineImports], appleMusicOpen: this.appleMusicOpen });
  }

  /** Les titres indisponibles d'une playlist ; `null` (par défaut) simule une lecture en échec. */
  unavailableOutcome: UnavailableTracks | null = null;

  unavailable(code: string): Promise<UnavailableTracks | null> {
    this.calls.push(`unavailable:${code}`);
    return Promise.resolve(this.unavailableOutcome);
  }

  /** Les résultats de la prochaine recherche (un tableau vide par défaut), ou une panne. */
  searchOutcome: SearchOutcome = { kind: 'ok', hits: [] };
  addOutcome: AddOutcome = { kind: 'ok' };

  search(code: string, query: string): Promise<SearchOutcome> {
    this.calls.push(`search:${code}:${query.trim()}`);
    return Promise.resolve(this.searchOutcome);
  }

  addTrack(code: string, hit: SearchHit, lost: LostTrack): Promise<AddOutcome> {
    this.calls.push(`add:${code}:${hit.deezerTrackId}:${lost.artist} - ${lost.title}`);
    return Promise.resolve(this.addOutcome);
  }

  /** Les résultats de la prochaine recherche d'une playlist faite à la main. */
  tracksOutcome: SearchOutcome = { kind: 'ok', hits: [] };

  searchTracks(query: string): Promise<SearchOutcome> {
    this.calls.push(`tracks:${query.trim()}`);
    return Promise.resolve(this.tracksOutcome);
  }

  createHandMade(title: string, deezerTrackIds: readonly number[]): Promise<CreateOutcome> {
    this.calls.push(`custom:${title.trim()}:${deezerTrackIds.join(',')}`);
    return this.next();
  }

  /** La liste d'une playlist faite à la main (`null` : illisible) et le résultat de l'enregistrement. */
  poolOutcome: HandMadePool | null = null;
  editOutcome: EditOutcome = { kind: 'ok' };

  handMadePool(code: string): Promise<HandMadePool | null> {
    this.calls.push(`pool:${code}`);
    return Promise.resolve(this.poolOutcome);
  }

  editHandMadePool(code: string, title: string, deezerTrackIds: readonly number[]): Promise<EditOutcome> {
    this.calls.push(`edit:${code}:${title.trim()}:${deezerTrackIds.join(',')}`);
    return Promise.resolve(this.editOutcome);
  }

  /** Ce que la suppression arrêterait (`null` simule une lecture en échec) et le résultat de la suppression. */
  impactOutcome: DeletionImpact | null = { linksPlayed: 0, groupChallenges: 0, friendSessions: 0 };
  deleteOutcome: DeleteOutcome = { kind: 'ok' };

  deletionImpact(code: string): Promise<DeletionImpact | null> {
    this.calls.push(`impact:${code}`);
    return Promise.resolve(this.impactOutcome);
  }

  async deletePlaylist(code: string): Promise<DeleteOutcome> {
    this.calls.push(`delete:${code}`);
    if (this.hold) await this.hold;
    return this.deleteOutcome;
  }

  /** Le résultat du prochain signalement. */
  reportOutcome: ReportOutcome = { kind: 'ok' };

  async report(code: string, message: string): Promise<ReportOutcome> {
    this.calls.push(`report:${code}:${message}`);
    if (this.hold) await this.hold;
    return this.reportOutcome;
  }

  private async next(): Promise<CreateOutcome> {
    if (this.hold) await this.hold;
    return this.outcomes.shift() ?? { kind: 'ok', challenge: CHALLENGE };
  }
}

export const IMPORT: PlaylistImport = {
  id: 'i1', link: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M', title: 'Sons du week-end', coverUrl: null,
  status: 'preparing', done: 38, total: 100, ahead: 0, errorCode: null,
};

export const provideFakePlaylistsApi = (fake: FakePlaylistsApi) => ({ provide: PlaylistsApi, useValue: fake });
