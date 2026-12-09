import { Provider } from '@angular/core';
import { ContribTrack } from '../../domain/contrib-track';
import { Proposal } from '../../domain/proposal';
import { VoteChoice, VoteTrack, toVoteCount } from '../../domain/vote';
import { ContributionApi } from '../contribution.api';

export const LOLITA: ContribTrack = { deezerTrackId: 11, artist: 'Alizée', title: 'Moi... Lolita', releaseYear: 2000, previewUrl: 'https://cdn.example/11.mp3', alreadyProposed: false, inCatalogue: false, inSas: false };
export const MARRE: ContribTrack = { deezerTrackId: 12, artist: 'Alizée', title: "J'en ai marre", releaseYear: 2003, previewUrl: 'https://cdn.example/12.mp3', alreadyProposed: false, inCatalogue: false, inSas: false };

export const VOTE_A: VoteTrack = { candidateId: 21, artist: 'Daft Punk', title: 'One More Time', releaseYear: 2000, myChoice: null };
export const VOTE_B: VoteTrack = { candidateId: 22, artist: 'Air', title: 'Sexy Boy', releaseYear: 1998, myChoice: null };
export const VOTE_C: VoteTrack = { candidateId: 23, artist: 'Phoenix', title: 'Lisztomania', releaseYear: null, myChoice: null };

/** Une erreur de l'API comme le client généré la lève : le statut et le code stable du `ProblemDetails`. */
export function apiProblem(status: number, code: string): Error {
  return Object.assign(new Error(code), { status, code });
}

/** Un faux adaptateur : il rend ce qu'on lui a posé, note les appels et peut échouer à la demande. */
export class FakeContributionApi {
  results: ContribTrack[] = [LOLITA, MARRE];
  searchError: Error | null = null;
  proposeError: Error | null = null;
  votes: VoteTrack[] = [VOTE_A, VOTE_B, VOTE_C];
  listError: Error | null = null;
  castError: Error | null = null;
  previewError: Error | null = null;
  proposalsOpenValue = true;
  statusError: Error | null = null;
  proposals: Proposal[] = [];
  proposalsError: Error | null = null;
  withdrawError: Error | null = null;
  proposalPreviewError: Error | null = null;
  readonly calls: string[] = [];

  proposalsOpen(): Promise<boolean> {
    this.calls.push('proposalsOpen');
    return this.statusError ? Promise.reject(this.statusError) : Promise.resolve(this.proposalsOpenValue);
  }

  search(query: string): Promise<ContribTrack[]> {
    this.calls.push(`search:${query}`);
    return this.searchError ? Promise.reject(this.searchError) : Promise.resolve(this.results);
  }

  propose(deezerTrackId: number): Promise<void> {
    this.calls.push(`propose:${deezerTrackId}`);
    return this.proposeError ? Promise.reject(this.proposeError) : Promise.resolve();
  }

  listProposals(): Promise<Proposal[]> {
    this.calls.push('listProposals');
    return this.proposalsError ? Promise.reject(this.proposalsError) : Promise.resolve(this.proposals);
  }

  withdrawProposal(deezerTrackId: number): Promise<void> {
    this.calls.push(`withdraw:${deezerTrackId}`);
    if (this.withdrawError) return Promise.reject(this.withdrawError);
    this.proposals = this.proposals.filter(item => item.deezerTrackId !== deezerTrackId);
    return Promise.resolve();
  }

  proposalPreviewUrl(deezerTrackId: number): Promise<string> {
    this.calls.push(`proposalPreview:${deezerTrackId}`);
    return this.proposalPreviewError ? Promise.reject(this.proposalPreviewError) : Promise.resolve(`https://cdn.example/sent-${deezerTrackId}.mp3`);
  }

  listVotes(): Promise<VoteTrack[]> {
    this.calls.push('listVotes');
    return this.listError ? Promise.reject(this.listError) : Promise.resolve(this.votes);
  }

  countVotes(): Promise<number> {
    this.calls.push('countVotes');
    return this.listError ? Promise.reject(this.listError) : Promise.resolve(toVoteCount(this.votes));
  }

  castVote(candidateId: number, choice: VoteChoice): Promise<void> {
    this.calls.push(`castVote:${candidateId}:${choice}`);
    return this.castError ? Promise.reject(this.castError) : Promise.resolve();
  }

  votePreviewUrl(candidateId: number): Promise<string> {
    this.calls.push(`votePreview:${candidateId}`);
    return this.previewError ? Promise.reject(this.previewError) : Promise.resolve(`https://cdn.example/vote-${candidateId}.mp3`);
  }
}

export function provideFakeContributionApi(api: FakeContributionApi): Provider[] {
  return [{ provide: ContributionApi, useValue: api }];
}
