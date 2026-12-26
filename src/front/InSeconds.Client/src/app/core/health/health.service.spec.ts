import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { HEALTH_KO_THRESHOLD, HEALTH_POLL_MS, HEALTH_TIMEOUT_MS, HealthService } from './health.service';
import { environment } from '../../../environments/environment';

describe('HealthService', () => {
  const url = `${environment.apiUrl}/health`;
  let service: HealthService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(HealthService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    vi.useRealTimers();
  });

  /** Fait passer la sonde due : tout de suite, ou après l'intervalle qui suit un échec. */
  async function probe(ok: boolean, immediate = false): Promise<void> {
    await vi.advanceTimersByTimeAsync(immediate ? 0 : HEALTH_POLL_MS);
    const request = httpMock.expectOne(url);
    if (ok) request.flush({ status: 'Healthy' });
    else request.error(new ProgressEvent('error'), { status: 0 });
  }

  /** Rien ne part, même longtemps après. */
  async function expectQuiet(): Promise<void> {
    await vi.advanceTimersByTimeAsync(HEALTH_POLL_MS * 20);
    httpMock.expectNone(url);
  }

  it('ne sonde rien avant start(), même sur demande', async () => {
    service.check();

    await expectQuiet();
    expect(service.state()).toBe('loading');
  });

  it('sonde une fois au démarrage, puis plus tant que l\'API répond', async () => {
    service.start();
    await probe(true, true);

    expect(service.state()).toBe('ok');
    await expectQuiet();
  });

  it('ressonde à la demande', async () => {
    service.start();
    await probe(true, true);

    service.check();
    await probe(true, true);

    await expectQuiet();
    expect(service.state()).toBe('ok');
  });

  it(`ne déclare l'API KO qu'après ${HEALTH_KO_THRESHOLD} échecs consécutifs`, async () => {
    service.start();
    await probe(false, true);
    for (let i = 2; i < HEALTH_KO_THRESHOLD; i++) await probe(false);
    expect(service.isDown()).toBe(false);

    await probe(false);

    expect(service.isDown()).toBe(true);
  });

  it('retire l\'overlay dès que l\'API revient, puis s\'arrête de sonder', async () => {
    service.start();
    await probe(false, true);
    await probe(false);
    await probe(false);

    await probe(true);

    expect(service.isDown()).toBe(false);
    await expectQuiet();
  });

  it('remet le compteur à zéro à chaque succès', async () => {
    service.start();
    await probe(false, true);
    await probe(false);
    await probe(true);

    service.check();
    await probe(false, true);

    expect(service.isDown()).toBe(false);
    await probe(true);
  });

  it('mesure la durée de la dernière sonde réussie, sans la changer sur un échec', async () => {
    service.start();
    expect(service.latencyMs()).toBeNull();
    await vi.advanceTimersByTimeAsync(0);
    const request = httpMock.expectOne(url);
    await vi.advanceTimersByTimeAsync(40);
    request.flush({ status: 'Healthy' });
    const measured = service.latencyMs();

    service.check();
    await probe(false, true);

    expect(measured).toBeGreaterThanOrEqual(0);
    expect(service.latencyMs()).toBe(measured);
    await probe(true);
  });

  it('compte une sonde sans réponse comme un échec', async () => {
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    // Le délai couvre deux intervalles : la sonde suivante part dès que la précédente est abandonnée.
    for (let i = 0; i < HEALTH_KO_THRESHOLD; i++) {
      const request = httpMock.expectOne(url);
      await vi.advanceTimersByTimeAsync(HEALTH_TIMEOUT_MS);
      expect(request.cancelled).toBe(true);
    }

    expect(service.isDown()).toBe(true);
    httpMock.expectOne(url).flush({ status: 'Healthy' });
    expect(service.isDown()).toBe(false);
  });

  it('attend que l\'onglet soit visible, et sonde dès son retour', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    try {
      service.start();
      await expectQuiet();

      visibility.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      await probe(true, true);
      expect(service.state()).toBe('ok');
    } finally {
      visibility.mockRestore();
    }
  });

  it('ressonde après un succès quand une demande est arrivée pendant la sonde', async () => {
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    const request = httpMock.expectOne(url);

    service.check();
    request.flush({ status: 'Healthy' });

    await probe(true);
    await expectQuiet();
    expect(service.state()).toBe('ok');
  });

  it('en pleine panne, se tait quand l\'onglet est caché et sonde dès son retour', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    try {
      service.start();
      await probe(false, true);

      visibility.mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      await expectQuiet();

      visibility.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      await probe(true, true);
      expect(service.state()).toBe('ok');
    } finally {
      visibility.mockRestore();
    }
  });

  it('ne lance qu\'une série de sondes à la fois', async () => {
    service.start();
    service.start();
    service.check();

    await probe(true, true);

    await expectQuiet();
    expect(service.state()).toBe('ok');
  });
});
