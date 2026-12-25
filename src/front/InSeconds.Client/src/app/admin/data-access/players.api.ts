import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AdminPlayerDailyStats, AdminPlayerGame, DailyClient } from '../../api/daily/api.generated';
import { AdminAccount, PlayersClient } from '../../api/players/api.generated';
import { AdminNotificationsApi } from './notifications.api';
import { PermissionDefinition, PlayerGame, PlayerNotifications, RegisteredPlayer, RegisteredPlayersPage, toGameStatus } from '../domain/registered-player';

/**
 * Adaptateur de l'onglet Joueurs : seule porte vers les clients générés pour les routes admin des comptes
 * (les joueurs : la liste des comptes avec leurs droits, les droits que l'on peut donner, et la remise à zéro d'un pseudo ; le jeu du jour : parties, série et historique). Rend des types du domaine ; les erreurs sont celles du client (`toAppError`).
 */
@Injectable()
export class AdminPlayersApi {
  private readonly client = inject(DailyClient);
  private readonly players = inject(PlayersClient);
  private readonly notifications = inject(AdminNotificationsApi);

  /**
   * Les comptes inscrits, les plus récemment vus d'abord (l'ordre vient de Players), et la part des joueurs revenus le lendemain. L'identité vient
   * de Players, les parties et la série du jeu du jour : on assemble par identifiant (un compte sans ligne du jeu du jour n'a ni partie ni série).
   */
  async list(): Promise<RegisteredPlayersPage> {
    const [accounts, daily, notified] = await Promise.all([
      firstValueFrom(this.players.listRegisteredPlayers()),
      firstValueFrom(this.client.listPlayerDailyStats()),
      // Une information de plus : la liste des comptes s'affiche même si elle manque.
      this.notifications.subscribers().catch(() => new Map<string, PlayerNotifications>()),
    ]);
    const stats = new Map(daily.players.map(p => [p.playerId, p]));
    return { players: accounts.players.map(a => ({ ...toPlayer(a, stats.get(a.id)), notifications: notified.get(a.id) ?? null })), nextDayReturnRate: daily.nextDayReturnRate ?? null };
  }

  /** Les comptes qui ont un pseudo, réduits à l'identifiant et au pseudo (la recherche globale) : jamais l'email. */
  async listPseudos(): Promise<{ id: string; pseudo: string }[]> {
    return (await firstValueFrom(this.players.listRegisteredPlayers())).players.flatMap(p => (p.pseudo ? [{ id: p.id, pseudo: p.pseudo }] : []));
  }

  /** Les parties des 30 derniers jours ; 404 `common.not_found` si le joueur n'existe plus. */
  async history(playerId: string): Promise<PlayerGame[]> {
    return (await firstValueFrom(this.client.getPlayerHistory(playerId))).games.map(toGame);
  }

  /** Les droits que l'écran montre, déclarés par les modules (testeur…). */
  async listPermissionDefinitions(): Promise<PermissionDefinition[]> {
    return (await firstValueFrom(this.players.listPermissionDefinitions())).permissions.map(d => ({ key: d.key, sensitive: d.sensitive, grantable: d.grantable }));
  }

  /** Donne ou retire un droit à un compte (idempotent) ; 404 `common.not_found` pour un invité ou un joueur inconnu, 400 pour un droit inconnu. */
  async setPermission(playerId: string, key: string, enabled: boolean): Promise<void> {
    await firstValueFrom(enabled ? this.players.grantPermission(playerId, key) : this.players.revokePermission(playerId, key));
  }

  /** Remet le pseudo d'un compte à zéro (un pseudo inapproprié) et rend le pseudo neutre attribué ; 404 `common.not_found` pour un joueur inconnu. */
  async resetPseudo(playerId: string): Promise<string | null> {
    return (await firstValueFrom(this.players.resetPlayerPseudo(playerId))).pseudo ?? null;
  }
}

function toPlayer(p: AdminAccount, daily: AdminPlayerDailyStats | undefined): RegisteredPlayer {
  return {
    id: p.id,
    pseudo: p.pseudo ?? null,
    email: p.email ?? null,
    createdAt: toInstant(p.createdAt) ?? '',
    lastSeenAt: toInstant(p.lastSeenAt),
    gamesPlayed: daily?.gamesPlayed ?? 0,
    isAdmin: p.isAdmin,
    permissions: p.permissions,
    currentStreak: daily?.currentStreak ?? 0,
    streakFreezes: daily?.streakFreezes ?? 0,
    streakProtected: daily?.streakProtected ?? false,
  };
}

function toGame(g: AdminPlayerGame): PlayerGame {
  return {
    date: toDay(g.date),
    status: toGameStatus(g.status),
    score: g.score ?? null,
    freezesUsed: g.freezesUsed,
    freezeEarned: g.freezeEarned,
  };
}

/** Le client annonce un `Date`, le JSON livre un texte ISO avec fuseau : on le garde tel quel. */
function toInstant(value: Date | string | undefined | null): string | null {
  if (value === undefined || value === null) return null;
  return typeof value === 'string' ? value : value.toISOString();
}

/** Un jour du défi (`2026-09-24`), sans fuseau. */
function toDay(value: Date | string): string {
  return (typeof value === 'string' ? value : value.toISOString()).slice(0, 10);
}
