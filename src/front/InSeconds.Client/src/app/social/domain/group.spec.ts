import { avatarOf, groupInviteUrl, initialOf, isGroupNameValid, isInviteCode, preferredGroupId } from './group';

describe('group (domaine social)', () => {
  it('accepte un nom de 3 à 40 caractères, aux caractères d\'un pseudo', () => {
    expect(isGroupNameValid('Les potes')).toBe(true);
    expect(isGroupNameValid('  Été-2026_v.2 ')).toBe(true);
    expect(isGroupNameValid('ab')).toBe(false);
    expect(isGroupNameValid('a'.repeat(41))).toBe(false);
    expect(isGroupNameValid('Potes !')).toBe(false);
  });

  it('reconnaît un code d\'invitation', () => {
    expect(isInviteCode('ABCD2345')).toBe(true);
    expect(isInviteCode('abc')).toBe(false);
    expect(isInviteCode('ABCD234/')).toBe(false);
    expect(isInviteCode(null)).toBe(false);
  });

  it('écrit le lien d\'invitation', () => {
    expect(groupInviteUrl('https://inseconds.cc', 'ABCD2345')).toBe('https://inseconds.cc/ranking/join/ABCD2345?utm_source=share');
  });

  it('prend l\'initiale d\'un pseudo', () => {
    expect(initialOf(' léa')).toBe('L');
    expect(initialOf('')).toBe('?');
  });
});

describe('avatarOf', () => {
  it('donne toujours la même teinte (de 1 à 4) au même pseudo, sans tenir compte de la casse', () => {
    expect(avatarOf('Léa')).toBe(avatarOf(' léa '));
    for (const pseudo of ['Théo', 'Sam', 'Maxime', '', 'Zoé']) expect([1, 2, 3, 4]).toContain(avatarOf(pseudo));
  });
});

describe('preferredGroupId', () => {
  it("le groupe préféré s'il en est encore membre, sinon le premier", () => {
    expect(preferredGroupId([4, 7], 7)).toBe(7);
    expect(preferredGroupId([4, 7], 99)).toBe(4);
    expect(preferredGroupId([4, 7], null)).toBe(4);
    expect(preferredGroupId([], 7)).toBeNull();
  });
});
