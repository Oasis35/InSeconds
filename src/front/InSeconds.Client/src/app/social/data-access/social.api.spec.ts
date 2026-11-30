import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { SocialClient } from '../../api/social/api.generated';
import { SocialApi } from './social.api';

/** Une erreur comme le client généré la lève pour une réponse `ProblemDetails` : le statut et le code de l'API. */
const problem = (status: number, code: string) => ({ status, code, traceId: 't' });

const summary = { id: 4, name: 'Potes', inviteCode: 'ABCD2345', memberCount: 1, maxMembers: 15, isOwner: true };

describe('SocialApi', () => {
  let client: Record<string, ReturnType<typeof vi.fn>>;
  let api: SocialApi;

  beforeEach(() => {
    client = { listMyGroups: vi.fn(), getGroupRanking: vi.fn(), getGroupScores: vi.fn(), createGroup: vi.fn(), joinGroup: vi.fn(), leaveGroup: vi.fn(), transferGroupOwner: vi.fn(), renameGroup: vi.fn(), getInvitation: vi.fn(), getGeneralRanking: vi.fn(), setRankingIdentity: vi.fn(), drawRankingAlias: vi.fn() };
    TestBed.configureTestingModule({ providers: [{ provide: SocialClient, useValue: client }, SocialApi] });
    api = TestBed.inject(SocialApi);
  });

  it('lit mes groupes', async () => {
    client['listMyGroups'].mockReturnValue(of({ groups: [summary], maxGroups: 5 }));

    expect(await api.myGroups()).toEqual({ groups: [summary], maxGroups: 5 });
  });

  it('lit les scores de chaque mode servi : jours en texte, vides en null, aucun mode : aucun classement', async () => {
    client['getGroupScores'].mockReturnValue(of({
      groupId: 4, name: 'Potes',
      modes: [{
        mode: 'daily', day: '2026-11-19', todayRevealed: false, weekDays: 7,
        today: [{ rank: undefined, pseudo: 'Théo', isMe: false, played: true, score: undefined }],
        week: [{ rank: 1, pseudo: 'Théo', isMe: false, points: 1200, playedDays: ['2026-11-15', '2026-11-18'] }],
      }],
    }));

    expect(await api.scores(4)).toEqual({
      groupId: 4, name: 'Potes',
      modes: [{
        mode: 'daily', day: '2026-11-19', todayRevealed: false, weekDays: 7,
        today: [{ rank: null, pseudo: 'Théo', isMe: false, played: true, score: null }],
        week: [{ rank: 1, pseudo: 'Théo', isMe: false, points: 1200, playedDays: ['2026-11-15', '2026-11-18'] }],
      }],
    });

    client['getGroupScores'].mockReturnValue(of({ groupId: 4, name: 'Potes', modes: [] }));
    expect((await api.scores(4)).modes).toEqual([]);
  });

  it('lit un classement, vides en null', async () => {
    client['getGroupRanking'].mockReturnValue(of({
      groupId: 4, name: 'Potes',
      entries: [
        { rank: 1, pseudo: 'Théo', isMe: false, performance: 0.56, gamesPlayed: 4, bestScore: 2100, points: 1910, badge: 'runs.discs.gold' },
        { rank: undefined, pseudo: 'Sam', isMe: true, performance: undefined, gamesPlayed: 0, bestScore: undefined, points: undefined, badge: undefined },
      ],
    }));

    expect(await api.ranking(4)).toEqual({
      groupId: 4, name: 'Potes',
      entries: [
        { rank: 1, pseudo: 'Théo', isMe: false, points: 1910, badge: 'runs.discs.gold' },
        { rank: null, pseudo: 'Sam', isMe: true, points: null, badge: null },
      ],
    });
  });

  it('lit le classement général et le nom sous lequel j\'y apparais', async () => {
    const row = { rank: 1, pseudo: 'Nova', isMe: false, performance: 0.9, gamesPlayed: 9, bestScore: 3300, points: 3100, badge: 'runs.discs.platinum' };
    client['getGeneralRanking'].mockReturnValue(of({ top: [row], around: [], total: 1, hasAccount: true, identity: { mode: 'pseudo', name: 'Léa', alias: undefined } }));

    expect(await api.generalRanking()).toEqual({
      top: [{ rank: 1, pseudo: 'Nova', isMe: false, points: 3100, badge: 'runs.discs.platinum' }],
      around: [], total: 1, hasAccount: true, identity: { mode: 'pseudo', name: 'Léa', alias: null },
    });
  });

  it('un invité : pas de nom au classement', async () => {
    client['getGeneralRanking'].mockReturnValue(of({ top: [], around: [], total: 0, hasAccount: false, identity: undefined }));

    expect((await api.generalRanking()).identity).toBeNull();
  });

  it('choisit le pseudo ou un alias, et tire un autre alias', async () => {
    const alias = { mode: 'alias', name: 'Hibou rêveur 12', alias: 'Hibou rêveur 12' };
    client['setRankingIdentity'].mockReturnValue(of(alias));
    client['drawRankingAlias'].mockReturnValue(of({ ...alias, name: 'Cigale folle 45', alias: 'Cigale folle 45' }));

    expect(await api.setRankingIdentity('alias')).toEqual(alias);
    expect(client['setRankingIdentity']).toHaveBeenCalledWith({ mode: 'alias' });
    expect((await api.drawRankingAlias()).alias).toBe('Cigale folle 45');
  });

  it('crée un groupe, le nom rogné', async () => {
    client['createGroup'].mockReturnValue(of(summary));

    expect(await api.create('  Potes ')).toEqual({ kind: 'ok', group: summary });
    expect(client['createGroup']).toHaveBeenCalledWith({ name: 'Potes' });
  });

  it.each([
    ['social.invalid_name', 'invalid_name'], ['social.reserved_name', 'reserved_name'], ['social.too_many_groups', 'too_many_groups'], ['social.account_required', 'account_required'],
  ])('un refus de création connu (%s) est une issue', async (code, kind) => {
    client['createGroup'].mockReturnValue(throwError(() => problem(400, code)));

    expect(await api.create('Potes')).toEqual({ kind });
  });

  it('une panne à la création est une erreur', async () => {
    client['createGroup'].mockReturnValue(throwError(() => problem(500, 'common.unexpected')));

    expect(await api.create('Potes')).toEqual({ kind: 'error' });
  });

  it('rejoint un groupe, ou dit pourquoi non', async () => {
    client['joinGroup'].mockReturnValue(of(summary));
    expect(await api.join('ABCD2345')).toEqual({ kind: 'ok', group: summary });

    client['joinGroup'].mockReturnValue(throwError(() => problem(409, 'social.group_full')));
    expect(await api.join('ABCD2345')).toEqual({ kind: 'group_full' });
  });

  it('lit une invitation, inconnue ou en panne', async () => {
    const invitation = { groupName: 'Potes', memberCount: 3, maxMembers: 15, isFull: false, alreadyMember: false };
    client['getInvitation'].mockReturnValue(of(invitation));
    expect(await api.invitation('ABCD2345')).toEqual({ kind: 'ok', invitation });

    client['getInvitation'].mockReturnValue(throwError(() => problem(404, 'social.invitation_not_found')));
    expect(await api.invitation('ABCD2345')).toEqual({ kind: 'invitation_not_found' });

    client['getInvitation'].mockReturnValue(throwError(() => problem(500, 'common.unexpected')));
    expect(await api.invitation('ABCD2345')).toEqual({ kind: 'error' });
  });

  it('quitte un groupe', async () => {
    client['leaveGroup'].mockReturnValue(of(undefined));

    await api.leave(4);

    expect(client['leaveGroup']).toHaveBeenCalledWith(4, undefined);
  });

  it('le créateur renomme son groupe', async () => {
    client['renameGroup'].mockReturnValue(of({ name: 'Les amis' }));

    await api.rename(4, 'Les amis');

    expect(client['renameGroup']).toHaveBeenCalledWith(4, { name: 'Les amis' });
  });

  it('le créateur confie le groupe à un pseudo sans partir', async () => {
    client['transferGroupOwner'].mockReturnValue(of(undefined));

    await api.transferOwner(4, 'Théo');

    expect(client['transferGroupOwner']).toHaveBeenCalledWith(4, { pseudo: 'Théo' });
  });

  it('un créateur qui part désigne son successeur par son pseudo', async () => {
    client['leaveGroup'].mockReturnValue(of(undefined));

    await api.leave(4, 'Théo');

    expect(client['leaveGroup']).toHaveBeenCalledWith(4, 'Théo');
  });
});
