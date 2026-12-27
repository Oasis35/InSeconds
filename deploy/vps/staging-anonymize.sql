-- Anonymisation du staging (S8), après la copie des données de la prod.
-- Lancé par deploy/vps/copy-prod-db-to-staging.sh : psql -v ON_ERROR_STOP=1 -v keep=<STAGING_KEEP_EMAIL> < staging-anonymize.sql.
-- Aucune adresse, aucun pseudo ni aucun rôle admin de la prod ne reste, sauf ceux de l'adresse gardée. Jamais en prod.
BEGIN;

-- Les droits (testeur…) des comptes de la prod ne passent pas au staging, sauf ceux du compte gardé : un ancien testeur ou un admin de la prod
-- ne doit pas garder un droit sur un compte anonymisé (le testeur figure au classement général, jamais un admin).
-- Hors d'un bloc DO, sinon :'keep' n'est pas remplacé.
DELETE FROM players.account_permissions p USING players.accounts c
 WHERE c.player_id = p.player_id AND lower(c.email::text) <> lower(:'keep');

-- Les réglages que la configuration du staging fixe (appsettings.Staging.json) : une valeur écrite en prod par l'écran Réglages ne doit pas la remplacer
-- (même IP et même quota Deezer que la prod, piège 16 ; pas de calcul de forme d'onde au staging). La base l'emporte sur le fichier de configuration.
-- `Deezer:PreviewCacheEnabled` n'y est pas fixé, mais une prod qui l'aurait coupé (en SQL) renverrait chaque lecture du staging chez Deezer : même quota.
DELETE FROM infra.settings
 WHERE key IN ('Deezer:RequestBudgetEnabled', 'Deezer:RequestsPerWindow', 'Deezer:RequestWindowSeconds', 'Deezer:MaxQueuedRequests', 'Deezer:PreviewCacheEnabled', 'Catalogue:Waveform:ComputeOnAdd', 'Live:Enabled');

UPDATE players.accounts
   SET email = 'player-' || player_id || '@example.invalid',
       -- 19 caractères (CHECK de 3 à 20), unique : tiré de l'identifiant du joueur, jamais du pseudo d'origine.
       pseudo = 'joueur-' || left(replace(player_id::text, '-', ''), 12)
 WHERE lower(email::text) <> lower(:'keep');
-- Le nom d'un groupe d'amis est un texte libre choisi par un joueur : remplacé, et le code d'invitation (un secret de lien) renouvelé.
-- La table vient d'une migration de l'API : absente d'une copie d'une prod qui ne l'a pas encore.
-- Le nouveau code est en hexadécimal, hors de l'alphabet des vrais codes : les liens des groupes copiés ne se rejoignent pas au staging (voulu : ni lien de la prod, ni secret devinable) ; un groupe créé au staging a un vrai code.
DO $$
BEGIN
    -- Les défis sur playlist relient un joueur à la playlist qu'il a choisie (titre libre, goûts) : retirés de la copie, comme ses propositions et ses voix.
    -- Absents d'une copie d'une prod qui n'a pas encore la migration.
    IF to_regclass('playlists.playlist_challenges') IS NOT NULL THEN
        TRUNCATE playlists.playlist_challenges CASCADE;
    END IF;
    IF to_regclass('playlists.playlist_pool_additions') IS NOT NULL THEN
        TRUNCATE playlists.playlist_pool_additions;
    END IF;
    IF to_regclass('playlists.playlist_imports') IS NOT NULL THEN
        TRUNCATE playlists.playlist_imports;
    END IF;
    IF to_regclass('playlists.refresh_runs') IS NOT NULL THEN
        TRUNCATE playlists.refresh_runs CASCADE;
    END IF;
    IF to_regclass('playlists.playlist_sources') IS NOT NULL THEN
        TRUNCATE playlists.playlist_sources;
    END IF;
    IF to_regclass('social.groups') IS NOT NULL THEN
        UPDATE social.groups SET name = 'groupe-' || id, invite_code = upper(substr(md5(id::text || 'staging'), 1, 8)) WHERE id IS NOT NULL;
    END IF;
    -- L'historique des propositions des contributeurs relie un joueur à une activité : les droits sont retirés de la copie, l'historique aussi.
    IF to_regclass('catalogue.candidate_proposals') IS NOT NULL THEN
        TRUNCATE catalogue.candidate_proposals;
    END IF;
    -- Les voix des contributeurs et leur historique relient de même un joueur à ses goûts : retirés de la copie.
    IF to_regclass('catalogue.candidate_votes') IS NOT NULL THEN
        TRUNCATE catalogue.candidate_votes;
    END IF;
    IF to_regclass('catalogue.candidate_vote_history') IS NOT NULL THEN
        TRUNCATE catalogue.candidate_vote_history;
    END IF;
    -- Les réponses et le record du Live relient un joueur à ce qu'il a joué : retirés de la copie (les totaux par morceau, sans joueur, restent).
    IF to_regclass('live.answers') IS NOT NULL THEN
        TRUNCATE live.answers;
    END IF;
    IF to_regclass('live.records') IS NOT NULL THEN
        TRUNCATE live.records;
    END IF;
    -- Les abonnements aux notifications de la prod (et la clé qui les signe) : le staging ne doit jamais notifier un téléphone de la prod.
    IF to_regclass('notifications.subscriptions') IS NOT NULL THEN
        TRUNCATE notifications.subscriptions CASCADE;
    END IF;
    IF to_regclass('notifications.vapid_keys') IS NOT NULL THEN
        TRUNCATE notifications.vapid_keys;
    END IF;
END $$;
-- TRUNCATE plutôt que DELETE sans WHERE : même effet ici (aucune table ne les référence), et l'intention « tout vider » est explicite.
-- CASCADE : un abonnement aux notifications (déjà vidé) référence un appareil.
TRUNCATE players.auth_tokens, players.device_sessions, players.legacy_tokens, infra.data_protection_keys CASCADE;

-- File de messages de Wolverine : les messages à traiter, à envoyer, et ceux en erreur (« dead letters »), qui
-- gardent le corps du message (une adresse email pour un lien de connexion). Ces tables n'existent qu'une fois
-- l'API démarrée au moins une fois (Wolverine les crée, pas les migrations EF).
DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['wolverine_incoming_envelopes', 'wolverine_outgoing_envelopes', 'wolverine_dead_letters'] LOOP
        IF to_regclass('messaging.' || t) IS NOT NULL THEN
            EXECUTE format('TRUNCATE messaging.%I', t);
        END IF;
    END LOOP;
END $$;

-- Les sauvegardes sont celles de la prod : le staging n'en fait pas, son admin ne doit pas en montrer.
-- La table vient d'une migration de l'API : absente d'une copie d'une prod qui ne l'a pas encore.
DO $$
BEGIN
    IF to_regclass('infra.backup_runs') IS NOT NULL THEN
        TRUNCATE infra.backup_runs;
    END IF;
END $$;

COMMIT;

SELECT count(*) AS comptes,
       count(*) FILTER (WHERE email::text NOT LIKE '%@example.invalid') AS emails_conserves,
       count(*) FILTER (WHERE pseudo::text NOT LIKE 'joueur-%') AS pseudos_conserves,
       (SELECT count(*) FROM players.account_permissions WHERE key = 'players.admin') AS admins
  FROM players.accounts;
