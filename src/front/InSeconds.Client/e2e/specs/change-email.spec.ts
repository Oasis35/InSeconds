import { test, expect } from '../fixtures/test';
import { expectSignedIn, linkAccount, pathOf } from '../pages/login.page';

const EMAIL_A = 'change-email-a@e2e.test';
const EMAIL_B = 'change-email-b@e2e.test';
const NEW_EMAIL = 'nouvel-email@e2e.test';

test.describe('Changement d\'email', () => {
  test.beforeEach(async ({ api }) => {
    await api.reset();
  });

  test('parcours complet : demande -> confirmation -> email mis à jour sur /profile', async ({ page, api }) => {
    await linkAccount(page, api, EMAIL_A, 'ChangeEmailUserE2E');

    await page.goto('/profile');

    await page.getByPlaceholder('ton@email.com').fill(NEW_EMAIL);
    await page.getByRole('button', { name: 'Envoyer' }).click();
    const help = page.getByTestId('profile-email-help');
    await expect(help).toHaveAttribute('data-message', 'account.profile.email.sentHint');
    await expect(help).toContainText(NEW_EMAIL);

    const confirmUrl = await api.getLastEmailChangeLinkUrl(NEW_EMAIL);
    await page.goto(pathOf(confirmUrl));
    await page.getByRole('button', { name: 'Confirmer' }).click();

    await expect(page.getByTestId('confirm-email-success')).toContainText(NEW_EMAIL);

    await page.goto('/profile');
    await expect(page.getByPlaceholder('ton@email.com')).toHaveValue(NEW_EMAIL);
  });

  test('une adresse déjà prise donne la même réponse qu\'une adresse libre, sans rien révéler', async ({ page, api }) => {
    await linkAccount(page, api, EMAIL_A, 'ChangeEmailUserAE2E');

    const contextB = await page.context().browser()!.newContext();
    await contextB.addInitScript(() => {
      try { localStorage.setItem('lang', 'fr'); } catch { /* ignore */ }
    });
    const pageB = await contextB.newPage();
    await linkAccount(pageB, api, EMAIL_B, 'ChangeEmailUserBE2E');
    await contextB.close();

    await expectSignedIn(page, 'ChangeEmailUserAE2E');
    await page.goto('/profile');

    await page.getByPlaceholder('ton@email.com').fill(EMAIL_B);
    await page.getByRole('button', { name: 'Envoyer' }).click();

    // Même écran qu'une adresse libre : la route ne dit pas qui est inscrit (aucun email ne part pour l'adresse prise).
    await expect(page.getByTestId('profile-email-help')).toHaveAttribute('data-message', 'account.profile.email.sentHint');
  });

  test('lien invalide affiche une erreur avec un retour vers /profile', async ({ page }) => {
    await page.goto('/profile/confirm-email?token=un-token-qui-nexiste-pas');
    await page.getByRole('button', { name: 'Confirmer' }).click();

    await expect(page.getByTestId('confirm-email-error')).toHaveAttribute('data-message', 'errors.players.invalid_or_expired_token');
    // Un invité n'a pas de profil : le lien « Retour au profil » le mène à la connexion (garde de la route).
    await page.getByRole('link', { name: '← Retour au profil' }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
});
