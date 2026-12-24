import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { healthCheckInterceptor } from './health-check.interceptor';
import { HealthService } from './health.service';

describe('healthCheckInterceptor', () => {
  const health = { check: vi.fn() };

  function fail(url: string, status: number): void {
    TestBed.inject(HttpClient).get(url).subscribe({ error: () => undefined });
    TestBed.inject(HttpTestingController).expectOne(url).error(new ProgressEvent('error'), { status });
  }

  beforeEach(() => {
    health.check.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([healthCheckInterceptor])),
        provideHttpClientTesting(),
        { provide: HealthService, useValue: health },
      ],
    });
  });

  it.each([0, 502, 503, 504, 522])('demande une sonde sur un appel à l\'API en échec %i', status => {
    fail('/api/daily/today', status);

    expect(health.check).toHaveBeenCalledTimes(1);
  });

  it.each([400, 401, 404, 500])('ne sonde pas sur %i : l\'API a répondu', status => {
    fail('/api/daily/today', status);

    expect(health.check).not.toHaveBeenCalled();
  });

  it('ne se déclenche pas sur la sonde elle-même, ni hors de l\'API', () => {
    fail('/health', 0);
    fail('/i18n/fr.json', 0);

    expect(health.check).not.toHaveBeenCalled();
  });
});
