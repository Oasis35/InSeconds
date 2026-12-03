import { Provider } from '@angular/core';
import { ContribTrack } from '../../domain/contrib-track';
import { ContributionApi } from '../contribution.api';

export const LOLITA: ContribTrack = { deezerTrackId: 11, artist: 'Alizée', title: 'Moi... Lolita', releaseYear: 2000, previewUrl: 'https://cdn.example/11.mp3' };
export const MARRE: ContribTrack = { deezerTrackId: 12, artist: 'Alizée', title: "J'en ai marre", releaseYear: 2003, previewUrl: 'https://cdn.example/12.mp3' };

/** Une erreur de l'API comme le client généré la lève : le statut et le code stable du `ProblemDetails`. */
export function apiProblem(status: number, code: string): Error {
  return Object.assign(new Error(code), { status, code });
}

/** Un faux adaptateur : il rend ce qu'on lui a posé, note les appels et peut échouer à la demande. */
export class FakeContributionApi {
  results: ContribTrack[] = [LOLITA, MARRE];
  searchError: Error | null = null;
  proposeError: Error | null = null;
  readonly calls: string[] = [];

  search(query: string): Promise<ContribTrack[]> {
    this.calls.push(`search:${query}`);
    return this.searchError ? Promise.reject(this.searchError) : Promise.resolve(this.results);
  }

  propose(deezerTrackId: number): Promise<void> {
    this.calls.push(`propose:${deezerTrackId}`);
    return this.proposeError ? Promise.reject(this.proposeError) : Promise.resolve();
  }
}

export function provideFakeContributionApi(api: FakeContributionApi): Provider[] {
  return [{ provide: ContributionApi, useValue: api }];
}
