namespace InSeconds.MigrationTests;

/// <summary>
/// Anonymisation du staging (<c>deploy/vps/staging-anonymize.sql</c>, S8), lancée par <c>copy-prod-db-to-staging.sh</c>
/// après la copie des schémas des modules de la prod : aucune adresse ni aucun rôle admin de la prod ne reste, sauf ceux de l'adresse
/// gardée, les pseudos sont remplacés, et la file de Wolverine est vidée, messages en erreur compris (ils gardent le corps du message, une adresse pour un lien de connexion).
/// </summary>
public class StagingAnonymizeTests(ScriptDatabase database)
{
    private static readonly string[] Queues = ["wolverine_incoming_envelopes", "wolverine_outgoing_envelopes", "wolverine_dead_letters"];

    [Fact]
    public async Task ComptesEtJetonsAnonymises_AdresseGardee_FileDeWolverineEtSauvegardesVidees()
    {
        var cs = await database.CreateDatabaseAsync();
        var kept = await ScriptDatabase.InsertPlayerAsync(cs, "Garde@example.com", "Garde", isAdmin: true);
        var other = await ScriptDatabase.InsertPlayerAsync(cs, "joueur@example.com", "Joueur", isAdmin: true);
        var invited = await ScriptDatabase.InsertPlayerAsync(cs, "invite@example.com", "Invite");
        await ScriptDatabase.InsertPlayerAsync(cs);
        await ScriptDatabase.ExecuteAsync(cs, $"""
            INSERT INTO players.auth_tokens (created_at, email, expires_at, purpose, token_hash) VALUES (now(), 'joueur@example.com', now() + interval '10 minutes', 1, '\x010203');
            INSERT INTO players.device_sessions (id, created_at, last_seen_at, player_id) VALUES (1, now(), now(), '{other}');
            INSERT INTO players.legacy_tokens (player_id, token_hash) VALUES ('{other}', '\x01');
            INSERT INTO infra.data_protection_keys (friendly_name, xml) VALUES ('key', '<key/>');
            INSERT INTO notifications.subscriptions (player_id, device_session_id, endpoint, p256dh, auth, language, created_at) VALUES ('{other}', 1, 'https://fcm.googleapis.com/x', 'p', 'a', 'fr', now());
            INSERT INTO notifications.vapid_keys (id, public_key, protected_private_key, created_at) VALUES (1, 'publique', 'privee', now());
            INSERT INTO infra.backup_runs (finished_at, off_site) VALUES (now(), true);
            INSERT INTO social.groups (id, name, invite_code, owner_id, created_at) VALUES (1, 'Les copains', 'ABCD2345', '{other}', now());
            INSERT INTO social.group_members (group_id, player_id, joined_at) VALUES (1, '{other}', now());
            INSERT INTO playlists.playlist_challenges (id, code, creator_id, playlist_id, playlist_title, seed, created_at) VALUES (1, 'ABCD2345', '{other}', 1, 'Playlist', 1, now());
            INSERT INTO playlists.playlist_challenge_tracks (challenge_id, position, deezer_track_id, artist, title, display_title) VALUES (1, 1, 1, 'A', 'T', 'T');
            INSERT INTO playlists.playlist_pool_additions (creator_id, playlist_id, deezer_track_id, source_key, artist, title, display_title, added_at) VALUES ('{other}', 1, 2, repeat('a', 32), 'A', 'T', 'T', now());
            INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{kept}', 'players.tester', now()), ('{other}', 'players.tester', now()), ('{invited}', 'players.tester', now());
            INSERT INTO infra.settings (key, value, updated_at) VALUES ('Deezer:RequestsPerWindow', '40', now()), ('Deezer:PreviewCacheEnabled', 'false', now()), ('Catalogue:Waveform:ComputeOnAdd', 'true', now()), ('Live:Enabled', 'false', now()), ('Daily:RetryScorePercent', '40', now());
            """);
        // Les tables de messaging : créées par Wolverine au premier démarrage de l'API (pas par les migrations), noms compris.
        await using (var api = new TestApi(cs))
            (await api.CreateClient().GetAsync("/health", TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();
        await ScriptDatabase.ExecuteAsync(cs, """
            INSERT INTO messaging.wolverine_incoming_envelopes (id, status, owner_id, body, message_type) VALUES (gen_random_uuid(), 'Incoming', 0, '\x01', 'm');
            INSERT INTO messaging.wolverine_outgoing_envelopes (id, owner_id, destination, body, message_type) VALUES (gen_random_uuid(), 0, 'local://x', '\x01', 'm');
            INSERT INTO messaging.wolverine_dead_letters (id, body, message_type) VALUES (gen_random_uuid(), '\x01', 'm');
            """);

        var result = await database.RunSqlFileAsync(cs, "staging-anonymize.sql", "keep=garde@example.com");

        Assert.True(result.ExitCode == 0, result.Output);
        // L'adresse gardée (STAGING_KEEP_EMAIL, sans tenir compte de la casse) garde aussi son rôle admin : celui qui teste le staging.
        Assert.Equal(1L, await Count(cs, $"players.accounts WHERE player_id = '{kept}' AND email = 'Garde@example.com' AND pseudo = 'Garde'"));
        Assert.Equal(1L, await Count(cs, $"players.account_permissions WHERE player_id = '{kept}' AND key = 'players.admin'"));
        var pseudo = "joueur-" + other.ToString("N")[..12];
        Assert.Equal(1L, await Count(cs, $"players.accounts WHERE player_id = '{other}' AND email = 'player-{other}@example.invalid' AND pseudo = '{pseudo}'"));
        Assert.Equal(0L, await Count(cs, $"players.account_permissions WHERE player_id = '{other}' AND key = 'players.admin'"));
        Assert.Equal(0L, await Count(cs, "players.accounts WHERE pseudo = 'Joueur'"));
        // Les droits de la prod ne passent pas au staging, qu'il s'agisse d'un admin ou d'un testeur ; seul le compte gardé garde les siens.
        Assert.Equal(0L, await Count(cs, $"players.account_permissions WHERE player_id = '{other}'"));
        Assert.Equal(0L, await Count(cs, $"players.account_permissions WHERE player_id = '{invited}'"));
        Assert.Equal(1L, await Count(cs, $"players.account_permissions WHERE player_id = '{kept}' AND key = 'players.tester'"));
        // Les réglages du budget Deezer et du calcul d'onde, que la configuration du staging fixe, ne viennent pas de la prod ; les autres réglages passent tels quels.
        Assert.Equal(0L, await Count(cs, "infra.settings WHERE key IN ('Deezer:RequestsPerWindow', 'Deezer:PreviewCacheEnabled', 'Catalogue:Waveform:ComputeOnAdd', 'Live:Enabled')"));
        Assert.Equal(1L, await Count(cs, "infra.settings WHERE key = 'Daily:RetryScorePercent'"));
        // Le nom d'un groupe d'amis est un texte libre : remplacé ; le code d'invitation de la prod ne sert plus.
        Assert.Equal(1L, await Count(cs, "social.groups WHERE name = 'groupe-1' AND invite_code <> 'ABCD2345'"));
        foreach (var table in new[] { "players.auth_tokens", "players.device_sessions", "notifications.subscriptions", "notifications.vapid_keys", "players.legacy_tokens", "infra.data_protection_keys", "infra.backup_runs", "playlists.playlist_challenges", "playlists.playlist_challenge_tracks", "playlists.playlist_pool_additions" })
            Assert.Equal(0L, await Count(cs, table));
        foreach (var queue in Queues)
            Assert.Equal(0L, await Count(cs, $"messaging.{queue}"));
    }

    [Fact]
    public async Task ReponsesEtRecordDuLive_Vides()
    {
        var cs = await database.CreateDatabaseAsync();
        var player = await ScriptDatabase.InsertPlayerAsync(cs, "joueur@example.com", "Joueur");
        await ScriptDatabase.ExecuteAsync(cs, $"""
            INSERT INTO live.records (player_id, score, set_at) VALUES ('{player}', 1000, now());
            INSERT INTO live.answers (player_id, trip_id, artist_correct, title_correct, score, listened_seconds, answered, played_at)
            VALUES ('{player}', '{player}', true, true, 1000, 0.5, true, now());
            """);

        var result = await database.RunSqlFileAsync(cs, "staging-anonymize.sql", "keep=garde@example.com");

        Assert.True(result.ExitCode == 0, result.Output);
        Assert.Equal((0L, 0L), (await Count(cs, "live.answers"), await Count(cs, "live.records")));
    }

    [Fact]
    public async Task ApiJamaisDemarree_SansTablesDeWolverine_Passe()
    {
        var cs = await database.CreateDatabaseAsync();
        await ScriptDatabase.InsertPlayerAsync(cs, "joueur@example.com", "Joueur");

        var result = await database.RunSqlFileAsync(cs, "staging-anonymize.sql", "keep=garde@example.com");

        Assert.True(result.ExitCode == 0, result.Output);
        Assert.Equal(0L, await Count(cs, "players.accounts WHERE email::text NOT LIKE '%@example.invalid'"));
    }

    [Fact]
    public async Task CopieProdVersStaging_LanceLeScript_EnvoyeParLeWorkflow()
    {
        var ct = TestContext.Current.CancellationToken;
        var copy = await File.ReadAllTextAsync(Path.Combine(ScriptDatabase.RepositoryRoot, "deploy", "vps", "copy-prod-db-to-staging.sh"), ct);
        var workflow = await File.ReadAllTextAsync(Path.Combine(ScriptDatabase.RepositoryRoot, ".github", "workflows", "staging-db-copy.yml"), ct);

        Assert.Contains("-v keep=\"$keep_email\" < \"$ANONYMIZE_SQL\"", copy, StringComparison.Ordinal);
        // Les clés Data Protection de la prod ne sont jamais copiées.
        Assert.Contains("-T infra.data_protection_keys", copy, StringComparison.Ordinal);
        Assert.Contains("< deploy/vps/staging-anonymize.sql", workflow, StringComparison.Ordinal);
        Assert.Contains("STAGING_ANONYMIZE_SQL=$HOME/inseconds-staging-anonymize.sql bash -s", workflow, StringComparison.Ordinal);
    }

    private static Task<long> Count(string cs, string fromWhere) =>
        ScriptDatabase.ScalarAsync<long>(cs, $"SELECT count(*) FROM {fromWhere}");
}
