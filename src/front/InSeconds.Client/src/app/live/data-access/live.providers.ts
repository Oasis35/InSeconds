import { Provider } from '@angular/core';
import { LIVE_API_BASE_URL, LiveClient } from '../../api/live/api.generated';
import { environment } from '../../../environments/environment';
import { LiveApi } from './live.api';
import { LiveFeed } from './live.feed';

/** L'adresse de l'API, le client généré et l'adaptateur du live, fournis par la route `/live` et le bouton de l'accueil, jamais à la racine. */
export function provideLiveApi(): Provider[] {
  return [{ provide: LIVE_API_BASE_URL, useValue: environment.apiUrl }, LiveClient, LiveApi, LiveFeed];
}
