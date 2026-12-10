/**
 * La table unique qui traduit un code d'erreur de l'API en clé i18n. Un code
 * absent de la table tombe sur le message générique, accompagné du `traceId`. Chaque module y
 * ajoute ses codes quand il les crée côté back (`daily.already_played` →
 * `errors.daily.already_played`) ; un test vérifie que chaque clé existe en FR et en EN.
 */
export const ERROR_MESSAGE_KEYS: Readonly<Record<string, string>> = {
  'common.bad_request': 'errors.common.bad_request',
  'common.conflict': 'errors.common.conflict',
  'common.forbidden': 'errors.common.forbidden',
  'common.network': 'errors.common.network',
  'common.not_found': 'errors.common.not_found',
  'common.too_many_requests': 'errors.common.too_many_requests',
  'common.unauthorized': 'errors.common.unauthorized',
  'common.unexpected': 'errors.common.unexpected',

  // Admin (le module Daily range ses codes de l'admin sous `admin.*`, cf. DailyErrorCodes.cs)
  'admin.day_not_over': 'errors.admin.day_not_over',
  'admin.invalid_date': 'errors.admin.invalid_date',
  'admin.invalid_month': 'errors.admin.invalid_month',
  'admin.invalid_period': 'errors.admin.invalid_period',
  'admin.pool_insufficient': 'errors.admin.pool_insufficient',
  'admin.recompute_in_progress': 'errors.admin.recompute_in_progress',
  'admin.setting_invalid': 'errors.admin.setting_invalid',
  'admin.setting_unknown': 'errors.admin.setting_unknown',

  // Catalogue
  'catalogue.candidate_not_found': 'errors.catalogue.candidate_not_found',
  'catalogue.candidate_preview_missing': 'errors.catalogue.candidate_preview_missing',
  'catalogue.concurrent_add': 'errors.catalogue.concurrent_add',
  'catalogue.deezer_unavailable': 'errors.catalogue.deezer_unavailable',
  'catalogue.duplicate_deezer_id': 'errors.catalogue.duplicate_deezer_id',
  'catalogue.playlist_already_followed': 'errors.catalogue.playlist_already_followed',
  'catalogue.playlist_invalid': 'errors.catalogue.playlist_invalid',
  'catalogue.playlist_not_found': 'errors.catalogue.playlist_not_found',
  'catalogue.too_many_playlists': 'errors.catalogue.too_many_playlists',
  'catalogue.not_contributor': 'errors.catalogue.not_contributor',
  'catalogue.not_found_on_deezer': 'errors.catalogue.not_found_on_deezer',
  'catalogue.track_in_today_challenge': 'errors.catalogue.track_in_today_challenge',
  'catalogue.theme_in_use': 'errors.catalogue.theme_in_use',
  'catalogue.theme_name_taken': 'errors.catalogue.theme_name_taken',
  'catalogue.theme_not_found': 'errors.catalogue.theme_not_found',
  'catalogue.track_in_use': 'errors.catalogue.track_in_use',
  'catalogue.vote_cap_reached': 'errors.catalogue.vote_cap_reached',
  'catalogue.invalid_candidate_sort': 'errors.catalogue.invalid_candidate_sort',
  'catalogue.youtube_invalid_link': 'errors.catalogue.youtube_invalid_link',
  'catalogue.youtube_video_not_found': 'errors.catalogue.youtube_video_not_found',
  'catalogue.youtube_unavailable': 'errors.catalogue.youtube_unavailable',
  'catalogue.youtube_quota_exceeded': 'errors.catalogue.youtube_quota_exceeded',
  'catalogue.youtube_not_configured': 'errors.catalogue.youtube_not_configured',

  // Daily
  'daily.abandoned': 'errors.daily.abandoned',
  'daily.already_answered': 'errors.daily.already_answered',
  'daily.hint_limit_reached': 'errors.daily.hint_limit_reached',
  'daily.hint_locked': 'errors.daily.hint_locked',
  'daily.already_played': 'errors.daily.already_played',
  'daily.challenge_exists': 'errors.daily.challenge_exists',
  'daily.challenge_missing': 'errors.daily.challenge_missing',
  'daily.invalid_month': 'errors.daily.invalid_month',
  'daily.invalid_replay_query': 'errors.daily.invalid_replay_query',
  'daily.invalid_period': 'errors.daily.invalid_period',
  'daily.listened_duration_below_verified_minimum': 'errors.daily.listened_duration_below_verified_minimum',
  'daily.no_challenge': 'errors.daily.no_challenge',
  'daily.pool_insufficient': 'errors.daily.pool_insufficient',
  'daily.forced_track_unavailable': 'errors.daily.forced_track_unavailable',
  'daily.forced_tracks_closed': 'errors.daily.forced_tracks_closed',
  'daily.forced_tracks_too_many': 'errors.daily.forced_tracks_too_many',
  'daily.repair_sessions_in_progress': 'errors.daily.repair_sessions_in_progress',
  'daily.repair_sessions_started': 'errors.daily.repair_sessions_started',
  'daily.repair_track_played': 'errors.daily.repair_track_played',
  'daily.session_not_found': 'errors.daily.session_not_found',
  'daily.track_lock_not_released': 'errors.daily.track_lock_not_released',
  'daily.track_not_found': 'errors.daily.track_not_found',

  // Players
  'players.email_taken': 'errors.players.email_taken',
  'players.guest_forbidden': 'errors.players.guest_forbidden',
  'players.invalid_date': 'errors.players.invalid_date',
  'players.invalid_or_expired_token': 'errors.players.invalid_or_expired_token',
  'players.pseudo_mismatch': 'errors.players.pseudo_mismatch',
  'players.pseudo_reserved': 'errors.players.pseudo_reserved',
  'players.pseudo_taken': 'errors.players.pseudo_taken',
  'players.same_email': 'errors.players.same_email',
  'players.unknown_permission': 'errors.players.unknown_permission',
  'players.permission_not_grantable': 'errors.players.permission_not_grantable',
  'players.last_admin': 'errors.players.last_admin',

  // Social (groupes, classement général, modération de l'admin)
  'social.account_required': 'errors.social.account_required',
  'social.group_full': 'errors.social.group_full',
  'social.group_not_found': 'errors.social.group_not_found',
  'social.invalid_name': 'errors.social.invalid_name',
  'social.reserved_name': 'errors.social.reserved_name',
  'social.invitation_not_found': 'errors.social.invitation_not_found',
  'social.invalid_date': 'errors.social.invalid_date',
  'social.member_not_found': 'errors.social.member_not_found',
  'social.not_owner': 'errors.social.not_owner',
  'social.owner_must_hand_over': 'errors.social.owner_must_hand_over',
  'social.invalid_successor': 'errors.social.invalid_successor',
  'social.too_many_groups': 'errors.social.too_many_groups',
  'playlists.not_allowed': 'errors.playlists.not_allowed',
  'playlists.invalid_playlist': 'errors.playlists.invalid_playlist',
  'playlists.playlist_not_found': 'errors.playlists.playlist_not_found',
  'playlists.not_enough_tracks': 'errors.playlists.not_enough_tracks',
  'playlists.limit_reached': 'errors.playlists.limit_reached',
  'playlists.challenge_not_found': 'errors.playlists.challenge_not_found',
  'playlists.invalid_answer': 'errors.playlists.invalid_answer',
  'playlists.deezer_unavailable': 'errors.playlists.deezer_unavailable',
  'playlists.spotify_unavailable': 'errors.playlists.spotify_unavailable',
  'playlists.not_a_spotify_playlist': 'errors.playlists.not_a_spotify_playlist',
  'playlists.track_not_playable': 'errors.playlists.track_not_playable',
  'playlists.additions_limit_reached': 'errors.playlists.additions_limit_reached',
  'playlists.session_not_found': 'errors.playlists.session_not_found',
  'playlists.already_played': 'errors.playlists.already_played',
  'playlists.already_answered': 'errors.playlists.already_answered',
  'playlists.track_lock_not_released': 'errors.playlists.track_lock_not_released',
  'playlists.listened_duration_below_verified_minimum': 'errors.playlists.listened_duration_below_verified_minimum',
  'playlists.hint_locked': 'errors.playlists.hint_locked',
  'playlists.hint_limit_reached': 'errors.playlists.hint_limit_reached',
};

/** Message affiché pour un code inconnu, toujours avec le `traceId` quand il existe. */
export const UNKNOWN_ERROR_MESSAGE_KEY = 'errors.common.unknown';

export function errorMessageKey(code: string | null | undefined): string {
  return code && Object.hasOwn(ERROR_MESSAGE_KEYS, code) ? ERROR_MESSAGE_KEYS[code] : UNKNOWN_ERROR_MESSAGE_KEY;
}
