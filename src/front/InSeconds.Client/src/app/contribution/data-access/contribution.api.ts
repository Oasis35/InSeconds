import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CatalogueClient, ContribTrackResult, ProposalItem, VoteItem } from '../../api/catalogue/api.generated';
import { ContribTrack } from '../domain/contrib-track';
import { Proposal } from '../domain/proposal';
import { VoteChoice, VoteTrack, isVoteChoice } from '../domain/vote';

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

  /** Les propositions sont-elles ouvertes ? (l'interrupteur de l'admin) */
  async proposalsOpen(): Promise<boolean> {
    return (await firstValueFrom(this.client.contribStatus())).proposalsOpen;
  }

  /** Propose ce morceau. L'API répond toujours « reçu » : le contributeur n'apprend rien du pool (piège 54). */
  async propose(deezerTrackId: number): Promise<void> {
    await firstValueFrom(this.client.contribPropose({ deezerTrackId }));
  }

  /** Ses envois non annulés (morceau et date seulement, piège 54). Lisible même propositions fermées. */
  async listProposals(): Promise<Proposal[]> {
    return (await firstValueFrom(this.client.contribListProposals())).map(toProposal);
  }

  /** Annule un de ses envois (204 toujours : on n'apprend rien). */
  async withdrawProposal(deezerTrackId: number): Promise<void> {
    await firstValueFrom(this.client.contribWithdrawProposal(deezerTrackId));
  }

  /** Une adresse d'extrait fraîche pour réécouter un de ses envois (signée 15 minutes : piège 14). */
  async proposalPreviewUrl(deezerTrackId: number): Promise<string> {
    return (await firstValueFrom(this.client.contribProposalPreview(deezerTrackId))).url;
  }

  /** Les morceaux soumis au vote, avec la voix de ce contributeur. */
  async listVotes(): Promise<VoteTrack[]> {
    return (await firstValueFrom(this.client.contribListVotes())).map(toVoteTrack);
  }

  /** Le nombre de morceaux qui attendent encore sa voix (la pastille de l'en-tête). */
  async countVotes(): Promise<number> {
    return (await firstValueFrom(this.client.contribCountVotes())).toVote;
  }

  /** Enregistre (ou change) sa voix. Un morceau qui n'est plus au vote répond toujours le même 404 (piège 54). */
  async castVote(candidateId: number, choice: VoteChoice): Promise<void> {
    await firstValueFrom(this.client.contribCastVote(candidateId, { choice }));
  }

  /** Une adresse d'extrait fraîche pour ce morceau (signée, valable 15 minutes : piège 14). */
  async votePreviewUrl(candidateId: number): Promise<string> {
    return (await firstValueFrom(this.client.contribVotePreview(candidateId))).url;
  }
}

function toVoteTrack(item: VoteItem): VoteTrack {
  return { candidateId: item.candidateId, artist: item.artist, title: item.title, releaseYear: item.releaseYear ?? null, myChoice: isVoteChoice(item.myChoice) ? item.myChoice : null };
}

function toTrack(item: ContribTrackResult): ContribTrack {
  return { deezerTrackId: item.deezerTrackId, artist: item.artist, title: item.title, releaseYear: item.releaseYear ?? null, previewUrl: item.previewUrl, alreadyProposed: item.alreadyProposed, inCatalogue: item.inCatalogue, inSas: item.inSas };
}

function toProposal(item: ProposalItem): Proposal {
  return { deezerTrackId: item.deezerTrackId, artist: item.artist, title: item.title, proposedAt: new Date(item.proposedAt) };
}
