import { Provider } from '@angular/core';
import { CATALOGUE_API_BASE_URL, CatalogueClient } from '../../api/catalogue/api.generated';
import { environment } from '../../../environments/environment';
import { ContributionApi } from './contribution.api';

/**
 * L'adresse de l'API, le client généré et l'adaptateur des contributeurs, fournis par la **route** `/contribuer`, jamais à la racine : le
 * client resterait dans le bundle initial.
 */
export function provideContributionApi(): Provider[] {
  return [{ provide: CATALOGUE_API_BASE_URL, useValue: environment.apiUrl }, CatalogueClient, ContributionApi];
}
