import { INVITE_AFTER_GAMES, invitesToNotifications } from './bell-invite';
import { NotificationStatus } from './notifications';

describe('invitesToNotifications', () => {
  const invites = (status: NotificationStatus, gamesPlayed = INVITE_AFTER_GAMES, seen = false) => invitesToNotifications({ status, gamesPlayed, seen });

  it('invite un habitué qui ne les a pas activées, iPhone à installer compris', () => {
    expect(invites('off')).toBe(true);
    expect(invites('needs-install')).toBe(true);
  });

  it('n\'invite ni avant la 3e partie, ni après avoir ouvert la cloche, ni quand il n\'y a rien à activer', () => {
    expect(invites('off', INVITE_AFTER_GAMES - 1)).toBe(false);
    expect(invites('off', INVITE_AFTER_GAMES, true)).toBe(false);
    expect(invites('on')).toBe(false);
    expect(invites('blocked')).toBe(false);
    expect(invites('unavailable')).toBe(false);
  });
});
