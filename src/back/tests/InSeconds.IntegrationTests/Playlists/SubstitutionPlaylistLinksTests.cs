using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Playlists.Application;
using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.IntegrationTests.Daily;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.DependencyInjection;

namespace InSeconds.IntegrationTests.Playlists;

/// <summary>
/// Le lien entre l'écran des playlists et la revue des remplacements, dans les deux sens, pour l'admin : la liste des remplacements limitée aux titres d'une playlist (<c>?playlist=</c>), et pour chaque
/// remplacement les playlists qui l'utilisent. Catalogue interroge Playlists par le contrat <see cref="ISubstitutionUsage"/> sans la connaître.
/// </summary>
public class SubstitutionPlaylistLinksTests(PostgresFixture postgres) : IAsyncLifetime
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly ScriptedPlaylistSource _source = new();
    private GameApi _game = null!;

    public async ValueTask InitializeAsync() =>
        _game = await GameApi.CreateAsync(
            await postgres.CreateDatabaseAsync(), tracks: 0, settings: null,
            services =>
            {
                services.RemoveAll<IPlaylistSource>();
                services.AddSingleton<IPlaylistSource>(_source);
            });

    public ValueTask DisposeAsync() => _game.DisposeAsync();

    private async Task<Gamer> NewTesterAsync(string pseudo)
    {
        var gamer = await _game.NewPlayerAsync(pseudo);
        await _game.Api.ExecuteAsync($"INSERT INTO players.account_permissions (player_id, key, granted_at) VALUES ('{gamer.Id}', 'players.tester', now())");
        return gamer;
    }

    private static async Task<PlaylistChallengeResponse> CreateHandMadeAsync(Gamer gamer, string title, params long[] ids) =>
        (await (await gamer.Client.PostAsJsonAsync("/api/playlists/custom", new CreateHandMadePlaylist(title, ids), Ct)).Content.ReadFromJsonAsync<PlaylistChallengeResponse>(Ct))!;

    private Task AddSubstitutionAsync(long original, long replacement) =>
        _game.Api.ExecuteAsync($"""
            INSERT INTO catalogue.deezer_substitutions (original_deezer_track_id, original_artist, original_title, replacement_deezer_track_id, replacement_artist, replacement_title, kind, origin, status, created_at, last_read_at)
            VALUES ({original}, 'Trouvé {original}', 'Titre', {replacement}, 'Trouvé {original}', 'Version {replacement}', 2, 3, 0, now(), now())
            """);

    private Task MakeSilentAsync(Gamer who, params long[] ids) =>
        _game.Api.ExecuteAsync($"UPDATE playlists.playlist_pool_additions SET preview_state = 2 WHERE creator_id = '{who.Id}' AND deezer_track_id IN ({string.Join(',', ids)})");

    private async Task<JsonElement> ListAsync(string query)
    {
        var response = await _game.App.Admin().GetAsync($"/api/admin/catalogue/substitutions?view=all{query}", Ct);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>(Ct);
    }

    private static long[] Originals(JsonElement list) => [.. list.GetProperty("items").EnumerateArray().Select(i => i.GetProperty("originalDeezerTrackId").GetInt64()).Order()];

    private static JsonElement ItemOf(JsonElement list, long original) =>
        list.GetProperty("items").EnumerateArray().Single(i => i.GetProperty("originalDeezerTrackId").GetInt64() == original);

    [Fact]
    public async Task LeFiltreParPlaylist_LimiteLaListeEtLesCompteursAuxTitresDeLaPlaylist()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateHandMadeAsync(alice, "Mes tubes", 1, 2, 3, 4, 5, 6, 7);
        await MakeSilentAsync(alice, 1, 2);
        await AddSubstitutionAsync(1, 101);
        await AddSubstitutionAsync(2, 102);
        // Un remplacement d'un titre que cette playlist n'a pas.
        await AddSubstitutionAsync(50, 150);
        var id = await _game.Api.ScalarAsync<int>($"SELECT id FROM playlists.playlist_challenges WHERE code = '{created.Code}'");

        var all = await ListAsync("");
        var scoped = await ListAsync($"&playlist={id}");

        Assert.Equal([1L, 2L, 50L], Originals(all));
        Assert.Equal(JsonValueKind.Null, all.GetProperty("playlist").ValueKind);
        Assert.Equal([1L, 2L], Originals(scoped));
        // Les compteurs ne parlent plus que de cette playlist.
        Assert.Equal((2, 0, 0, 0), (scoped.GetProperty("toReview").GetInt32(), scoped.GetProperty("reviewed").GetInt32(), scoped.GetProperty("rejected").GetInt32(), scoped.GetProperty("chosen").GetInt32()));
        Assert.Equal(3, all.GetProperty("toReview").GetInt32());
        var header = scoped.GetProperty("playlist");
        Assert.Equal((id, "Mes tubes", 7), (header.GetProperty("id").GetInt32(), header.GetProperty("title").GetString(), header.GetProperty("announced").GetInt32()));
    }

    [Fact]
    public async Task UnePlaylistInconnue_RepondUn404_AvecSonCodeStable()
    {
        var response = await _game.App.Admin().GetAsync("/api/admin/catalogue/substitutions?playlist=99999", Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("catalogue.substitution_playlist_not_found", (await response.Content.ReadFromJsonAsync<ProblemDetails>(Ct))!.Extensions["code"]?.ToString());
    }

    [Fact]
    public async Task ChaqueRemplacement_DitDansQuellesPlaylistsSonTitreEstUtilise()
    {
        var alice = await NewTesterAsync("Alice");
        var bob = await NewTesterAsync("Bob");
        await CreateHandMadeAsync(alice, "Mes tubes", 1, 2, 3, 4, 5, 6, 7);
        await CreateHandMadeAsync(bob, "Rock", 1, 11, 12, 13, 14, 15, 16);
        await MakeSilentAsync(alice, 1, 2);
        await MakeSilentAsync(bob, 1);
        await AddSubstitutionAsync(1, 101);
        await AddSubstitutionAsync(2, 102);
        await AddSubstitutionAsync(50, 150);

        var list = await ListAsync("");

        // Le titre 1 est muet dans deux playlists de deux créateurs : une ligne chacune, par leur titre. Jamais un pseudo ni un code de lien.
        var one = ItemOf(list, 1).GetProperty("playlists").EnumerateArray().Select(p => p.GetProperty("title").GetString()).Order().ToArray();
        Assert.Equal(["Mes tubes", "Rock"], one);
        Assert.Equal(["Mes tubes"], ItemOf(list, 2).GetProperty("playlists").EnumerateArray().Select(p => p.GetProperty("title").GetString()).ToArray());
        Assert.Empty(ItemOf(list, 50).GetProperty("playlists").EnumerateArray());
        var body = list.GetRawText();
        Assert.DoesNotContain("Alice", body, StringComparison.Ordinal);
        Assert.DoesNotContain("Bob", body, StringComparison.Ordinal);
    }

    [Fact]
    public async Task UnTitreRemplaceDansUnDefiTire_ComptePourLaPlaylistDuDefi()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateHandMadeAsync(alice, "Mes tubes", 1, 2, 3, 4, 5, 6, 7);
        await AddSubstitutionAsync(900, 901);
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_challenge_tracks SET deezer_track_id = 901, substitution = 2, substituted_from_track_id = 900 WHERE challenge_id = 1 AND position = 1");
        var id = await _game.Api.ScalarAsync<int>($"SELECT id FROM playlists.playlist_challenges WHERE code = '{created.Code}'");

        var list = await ListAsync($"&playlist={id}");

        // Aucun muet au pool, mais le défi tiré porte le remplaçant de 900 : la playlist est bien celle de ce remplacement.
        Assert.Equal([900L], Originals(list));
        Assert.Equal(["Mes tubes"], ItemOf(list, 900).GetProperty("playlists").EnumerateArray().Select(p => p.GetProperty("title").GetString()).ToArray());
    }

    [Fact]
    public async Task UnePlaylistDeezer_SesMutsViennentDeLaListeEnCache_SansAppelADeezer_EtLaTailleEstCelleDeLaFiche()
    {
        var alice = await NewTesterAsync("Alice");
        _source.Reading = ScriptedPlaylistSource.Found("Road trip", 12);
        (await alice.Client.PostAsJsonAsync("/api/playlists", new CreatePlaylistChallenge("123"), Ct)).EnsureSuccessStatusCode();
        // La liste en cache dit maintenant 20 titres annoncés dont trois sans extrait, jamais tirés dans un défi.
        _source.Reading = new PlaylistReading.Found(new PlaylistContent(
            9876543210, "Road trip", 20, [.. Enumerable.Range(1, 12).Select(i => new PlaylistTrack(i, $"Artiste {i}", $"Titre {i}", $"Titre {i}", null))],
            Silent: [new PlaylistTrack(803, "Muet", "Titre", "Titre", null)], SilentOriginals: [801, 802, 803]));
        await AddSubstitutionAsync(801, 901);
        await AddSubstitutionAsync(802, 902);
        await AddSubstitutionAsync(50, 150);
        var id = await _game.Api.ScalarAsync<int>("SELECT id FROM playlists.playlist_challenges ORDER BY id LIMIT 1");
        var reads = _source.Reads;

        var scoped = await ListAsync($"&playlist={id}");
        var detail = (await _game.App.Admin().GetFromJsonAsync<AdminPlaylistDetailResponse>($"/api/admin/playlists/{id}", Ct))!;

        Assert.Equal([801L, 802L], Originals(scoped));
        Assert.Equal(20, scoped.GetProperty("playlist").GetProperty("announced").GetInt32());
        Assert.Equal(detail.Playlist.Announced, scoped.GetProperty("playlist").GetProperty("announced").GetInt32());
        Assert.Equal(reads, _source.Reads);
        // Jamais tirés dans un défi : pas de puce « utilisé dans », la playlist se retrouve par son filtre.
        Assert.Empty(ItemOf(await ListAsync(""), 801).GetProperty("playlists").EnumerateArray());
    }

    [Fact]
    public async Task UnePlaylistSansTitreMuet_RendUneListeVide_AvecSonEnTete()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateHandMadeAsync(alice, "Mes tubes", 1, 2, 3, 4, 5, 6, 7);
        await AddSubstitutionAsync(50, 150);
        var id = await _game.Api.ScalarAsync<int>($"SELECT id FROM playlists.playlist_challenges WHERE code = '{created.Code}'");

        var scoped = await ListAsync($"&playlist={id}");

        Assert.Empty(Originals(scoped));
        Assert.Equal(0, scoped.GetProperty("total").GetInt32());
        Assert.Equal((0, 0, 0, 0), (scoped.GetProperty("toReview").GetInt32(), scoped.GetProperty("reviewed").GetInt32(), scoped.GetProperty("rejected").GetInt32(), scoped.GetProperty("chosen").GetInt32()));
        Assert.Equal("Mes tubes", scoped.GetProperty("playlist").GetProperty("title").GetString());
    }

    [Fact]
    public async Task LesVuesEtL_Echantillon_RestentLimitesALaPlaylist()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateHandMadeAsync(alice, "Mes tubes", 1, 2, 3, 4, 5, 6, 7);
        await MakeSilentAsync(alice, 1, 2);
        await AddSubstitutionAsync(1, 101);
        await AddSubstitutionAsync(2, 102);
        await AddSubstitutionAsync(50, 150);
        await _game.Api.ExecuteAsync("UPDATE catalogue.deezer_substitutions SET status = 1, rejected_at = now() WHERE original_deezer_track_id IN (2, 50)");
        var id = await _game.Api.ScalarAsync<int>($"SELECT id FROM playlists.playlist_challenges WHERE code = '{created.Code}'");

        async Task<JsonElement> GetAsync(string query)
        {
            var response = await _game.App.Admin().GetAsync($"/api/admin/catalogue/substitutions?playlist={id}&{query}", Ct);
            response.EnsureSuccessStatusCode();
            return await response.Content.ReadFromJsonAsync<JsonElement>(Ct);
        }

        Assert.Equal(new[] { 2L }, Originals(await GetAsync("view=rejected")));
        Assert.Equal(new[] { 1L }, Originals(await GetAsync("view=toReview")));
        Assert.Equal(new[] { 1L }, Originals(await GetAsync("sample=10")));
        // Les compteurs ne comptent ni le refus d'une autre playlist ni ses lignes à relire.
        var counters = await GetAsync("view=toReview");
        Assert.Equal((1, 1), (counters.GetProperty("toReview").GetInt32(), counters.GetProperty("rejected").GetInt32()));
    }

    [Fact]
    public async Task UnTitreRemplaceDansUnAncienDefiSeulement_NeDonnePasDePuce_EtNEstPasDansLeFiltre()
    {
        var alice = await NewTesterAsync("Alice");
        var created = await CreateHandMadeAsync(alice, "Mes tubes", 1, 2, 3, 4, 5, 6, 7);
        await AddSubstitutionAsync(900, 901);
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_challenge_tracks SET deezer_track_id = 901, substitution = 2, substituted_from_track_id = 900 WHERE challenge_id = 1 AND position = 1");
        var id = await _game.Api.ScalarAsync<int>($"SELECT id FROM playlists.playlist_challenges WHERE code = '{created.Code}'");
        // Un nouveau tirage : le défi le plus récent ne porte plus ce remplacement.
        (await alice.Client.PostAsync($"/api/playlists/{created.Code}/redraw", null, Ct)).EnsureSuccessStatusCode();
        // L'horloge des tests est figée : le second défi est daté d'après le premier.
        await _game.Api.ExecuteAsync("UPDATE playlists.playlist_challenges SET created_at = created_at + interval '1 hour' WHERE id = 2");

        var all = await ListAsync("");
        var scoped = await ListAsync($"&playlist={id}");

        Assert.Empty(ItemOf(all, 900).GetProperty("playlists").EnumerateArray());
        Assert.Empty(Originals(scoped));
    }
}
