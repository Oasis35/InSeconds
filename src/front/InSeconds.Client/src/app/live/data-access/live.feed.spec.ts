import { TestBed } from '@angular/core/testing';
import { LIVE_ABOARD } from './testing/fake-live-api';
import { LiveFeed, RETRY_MIN_MS, SIGNALR } from './live.feed';

/** La connexion vue par la façade : de quoi la démarrer, la couper et lui faire recevoir un état. */
class FakeConnection {
  handlers = new Map<string, (value: unknown) => void>();
  closed: () => void = () => undefined;
  stops = 0;
  fails = false;
  on(name: string, handler: (value: unknown) => void): void {
    this.handlers.set(name, handler);
  }
  onclose(closed: () => void): void {
    this.closed = closed;
  }
  start(): Promise<void> {
    return this.fails ? Promise.reject(new Error('réseau')) : Promise.resolve();
  }
  stop(): Promise<void> {
    this.stops++;
    return Promise.resolve();
  }
}

describe('LiveFeed', () => {
  let connections: FakeConnection[];
  let failing: boolean;
  let feed: LiveFeed;
  let now: number;

  afterEach(() => vi.restoreAllMocks());

  beforeEach(() => {
    now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    connections = [];
    failing = false;
    class Builder {
      withUrl() { return this; }
      configureLogging() { return this; }
      build() {
        const connection = new FakeConnection();
        connection.fails = failing;
        connections.push(connection);
        return connection;
      }
    }
    const library = { HubConnectionBuilder: Builder, HttpTransportType: { WebSockets: 1 }, LogLevel: { None: 6 } };
    TestBed.configureTestingModule({ providers: [LiveFeed, { provide: SIGNALR, useValue: () => Promise.resolve(library) }] });
    feed = TestBed.inject(LiveFeed);
  });

  it('une seule connexion à la fois ; elle livre l\'état traduit', async () => {
    const received: number[] = [];
    feed.onState(state => received.push(state.sequence));
    await Promise.all([feed.open(), feed.open()]);
    expect(feed.connected).toBe(true);
    expect(connections).toHaveLength(1);

    connections[0].handlers.get('state')!({ ...LIVE_ABOARD, durations: [], sequence: 12, stop: undefined, trip: undefined });
    expect(received).toEqual([12]);
  });

  it('tombée ou refusée, elle se redemande après un délai qui double', async () => {
    failing = true;
    await feed.open();
    expect(feed.connected).toBe(false);
    failing = false;
    await feed.open();
    expect(connections).toHaveLength(1);

    now += RETRY_MIN_MS;
    await feed.open();
    connections[1].closed();
    expect(feed.connected).toBe(false);
    now += RETRY_MIN_MS;
    await feed.open();
    expect(connections).toHaveLength(2);
    now += RETRY_MIN_MS;
    await feed.open();
    expect(connections).toHaveLength(3);
    expect(feed.connected).toBe(true);
  });

  it('fermée, elle se coupe, même si elle finissait de s\'ouvrir', async () => {
    const opening = feed.open();
    feed.close();
    await opening;
    expect(feed.connected).toBe(false);
    expect(connections[0].stops).toBe(1);
  });
});
