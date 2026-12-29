import { expect, test } from '../e2e/fixtures/test';
import { BASE } from '../e2e/fixtures/api-client';
import { waitForServiceWorker } from './service-worker';

// Les notifications de bout en bout, sauf le trajet chez Google ou Apple : un navigateur de test ne peut pas s'abonner à leur service,
// l'abonnement est donc simulé ; le contenu écrit par le serveur est ensuite remis au vrai service worker, qui doit l'afficher.
test('un testeur active les notifications, et le message du serveur s\'affiche par le service worker', async ({ page, context, api }) => {
  await api.reseed();
  await context.grantPermissions(['notifications']);
  await page.addInitScript(() => {
    const base64Url = (length: number) => btoa('k'.repeat(length)).replaceAll('=', '');
    let subscription: object | null = null;
    PushManager.prototype.getSubscription = () => Promise.resolve(subscription as PushSubscription | null);
    PushManager.prototype.subscribe = (options) => {
      subscription = {
        options,
        toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/e2e', keys: { p256dh: base64Url(65), auth: base64Url(16) } }),
        unsubscribe: () => { subscription = null; return Promise.resolve(true); },
      };
      return Promise.resolve(subscription as PushSubscription);
    };
  });

  // Un compte testeur, connecté dans ce navigateur.
  await page.goto('/');
  expect((await page.request.post('/api/e2e/login-as-admin')).ok()).toBe(true);
  const me = (await (await page.request.get('/api/players/me')).json()) as { playerId: string };
  await api.grantPermission(me.playerId, 'players.tester');

  await page.goto('/');
  await waitForServiceWorker(page);
  await page.getByTestId('home-bell').click();
  const toggle = page.getByTestId('notifications-switch');
  const saved = page.waitForResponse(r => r.url().endsWith('/api/notifications/subscription') && r.request().method() === 'PUT');
  await toggle.click();
  expect((await saved).ok()).toBe(true);
  await expect(toggle).toHaveAttribute('aria-checked', 'true');

  // L'envoi d'essai de l'admin : le serveur écrit le contenu, le faux service d'envoi le garde.
  const sent = await page.request.post(`/api/admin/notifications/${me.playerId}/test`, { headers: { Origin: new URL(page.url()).origin } });
  expect(await sent.json()).toMatchObject({ results: [{ outcome: 'sent' }] });
  const lastPush = await fetch(`${BASE}/api/e2e/last-push`);
  expect(lastPush.ok).toBe(true);
  const payload = await lastPush.text();

  const devtools = await context.newCDPSession(page);
  const registration = new Promise<string>(resolve => devtools.on('ServiceWorker.workerRegistrationUpdated', event => {
    if (event.registrations.length > 0) resolve(event.registrations[0].registrationId);
  }));
  await devtools.send('ServiceWorker.enable');
  await devtools.send('ServiceWorker.deliverPushMessage', { origin: new URL(page.url()).origin, registrationId: await registration, data: payload });

  const shown = () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications())
    .map(n => ({ title: n.title, body: n.body, url: (n.data as { onActionClick: { default: { url: string } } }).onActionClick.default.url })));
  await expect.poll(shown).toEqual([{ title: 'Essai InSeconds', body: 'Notification envoyée depuis l\'admin.', url: '/' }]);
});
