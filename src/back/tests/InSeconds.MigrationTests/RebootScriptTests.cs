using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text.Json;

namespace InSeconds.MigrationTests;

/// <summary>
/// Le redémarrage automatique du VPS (<c>deploy/infra/reboot.sh</c>), lancé pour de vrai par bash : <c>sudo</c>, <c>systemctl</c>, <c>pgrep</c> et
/// <c>docker</c> sont remplacés par de faux programmes (rien ne redémarre, aucun conteneur), et un faux serveur tient le rôle de
/// healthchecks.io, de Brevo et du site.
/// </summary>
public sealed class RebootScriptTests : IDisposable
{
    private const string Recipient = "editeur@example.org";
    private const string SignalPath = "/ping-key/serveur-redemarrage";

    private readonly string _root = Directory.CreateTempSubdirectory("inseconds-reboot-tests").FullName;
    private readonly HttpListener _listener = new();
    private readonly ConcurrentQueue<(string Path, string Body)> _requests = new();
    private readonly ConcurrentDictionary<string, int> _statuses = new();
    private readonly string _url;

    public RebootScriptTests()
    {
        // Le script et le test lisent chacun la date UTC : pas de test à cheval sur minuit.
        if (DateTime.UtcNow.TimeOfDay > new TimeSpan(23, 59, 0)) Thread.Sleep(TimeSpan.FromMinutes(1));
        foreach (var directory in new[] { "bin", "run", "state" }) Directory.CreateDirectory(PathOf(directory));
        File.WriteAllText(PathOf("boot_id"), "boot-1\n");
        Fake("sudo", """[[ "$*" == *reboot ]] && { [[ -e "$FAKE/reboot-refused" ]] && exit 1; echo reboot >> "$FAKE/rebooted"; exit 0; }; [[ -e "$FAKE/no-filter" ]] || echo "-A DOCKER-USER -j CF-ONLY" """);
        Fake("systemctl", """[[ "$*" == *"$(cat "$FAKE/active-unit" 2> /dev/null || echo none)"* ]] && echo activating || echo inactive""");
        Fake("pgrep", """[[ -e "$FAKE/installing" ]]""");
        Fake("docker", """[[ "$*" == *backup_runs* ]] && { cat "$FAKE/fresh-backups" 2> /dev/null || echo 2; } || echo 1""");

        using (var socket = new TcpListener(IPAddress.Loopback, 0))
        {
            socket.Start();
            _url = $"http://127.0.0.1:{((IPEndPoint)socket.LocalEndpoint).Port}";
        }
        _listener.Prefixes.Add(_url + "/");
        _listener.Start();
        _ = Task.Run(ListenAsync);
    }

    public void Dispose()
    {
        _listener.Close();
        Directory.Delete(_root, recursive: true);
    }

    [Fact]
    public async Task RienAFaire_NiEmailNiRedemarrage_MaisUnSignalDeReussite()
    {
        Assert.Equal(0, (await RunAsync("announce")).ExitCode);
        Assert.Empty(_requests);

        Assert.Equal(0, (await RunAsync("run")).ExitCode);

        Assert.Equal([SignalPath + "?create=1"], Paths());
        Assert.False(Rebooted);
    }

    [Fact]
    public async Task Annonce_EnvoieLEmailDeLaVeille_SansJournaliserLAdresse()
    {
        RequireReboot("linux-image-6.12.123+deb13-amd64", "linux-image-6.12.123+deb13-cloud-amd64", "dbus");

        var result = await RunAsync("announce");

        Assert.True(result.ExitCode == 0, result.Output);
        Assert.DoesNotContain(Recipient, result.Output, StringComparison.Ordinal);
        using var email = JsonDocument.Parse(Assert.Single(_requests, r => r.Path == "/brevo").Body);
        Assert.Equal(Recipient, email.RootElement.GetProperty("to")[0].GetProperty("email").GetString());
        Assert.Matches("^Redémarrage du serveur demain à [67] h$", email.RootElement.GetProperty("subject").GetString()!);
        var html = email.RootElement.GetProperty("htmlContent").GetString()!;
        Assert.Contains("noyau Linux, dbus", html, StringComparison.Ordinal);
        Assert.DoesNotContain("{{", html, StringComparison.Ordinal);
        Assert.Equal(Day(1), (await File.ReadAllTextAsync(PathOf("state/announced"), TestContext.Current.CancellationToken)).Trim());
    }

    [Fact]
    public async Task EmailRefuse_AlerteEtNeRedemarrePas()
    {
        RequireReboot("dbus");
        _statuses["/brevo"] = 400;

        Assert.Equal(1, (await RunAsync("announce")).ExitCode);
        Assert.Equal(1, (await RunAsync("run")).ExitCode);

        Assert.Equal(2, Paths().Count(p => p == SignalPath + "/fail?create=1"));
        Assert.False(Rebooted);
    }

    [Fact]
    public async Task AnnonceLaVeille_RedemarreApresLeSignalDeDebut()
    {
        RequireReboot("dbus");
        Announce();

        var result = await RunAsync("run");

        Assert.True(result.ExitCode == 0, result.Output);
        Assert.True(Rebooted);
        // La réussite d'abord : un contrôle déjà en alerte ne préviendrait pas d'une panne au retour.
        Assert.Equal([SignalPath + "?create=1", SignalPath + "/start?create=1"], Paths());
    }

    [Fact]
    public async Task CommandeDeRedemarrageRefusee_Alerte()
    {
        RequireReboot("dbus");
        Announce();
        await File.WriteAllTextAsync(PathOf("reboot-refused"), "", TestContext.Current.CancellationToken);

        Assert.Equal(1, (await RunAsync("run")).ExitCode);

        Assert.Equal(SignalPath + "/fail?create=1", Paths()[^1]);
        Assert.False(File.Exists(PathOf("state/rebooting")));
    }

    [Fact]
    public async Task AnnonceRelanceeApresUnEchec_LeveLeBlocage()
    {
        RequireReboot("dbus");
        _statuses["/brevo"] = 400;
        Assert.Equal(1, (await RunAsync("announce")).ExitCode);
        _statuses["/brevo"] = 201;

        Assert.Equal(0, (await RunAsync("announce")).ExitCode);

        Assert.False(File.Exists(PathOf("state/announce-failed")));
        Assert.True(File.Exists(PathOf("state/announced")));
    }

    [Fact]
    public async Task DeploiementOuCopieEnCours_Repousse()
    {
        RequireReboot("dbus");
        Announce();
        // Le verrou pris en partage, comme le font deploy.sh et copy-prod-db-to-staging.sh.
        using var holder = Process.Start(new ProcessStartInfo("flock", ["-s", PathOf("vps.lock"), "sleep", "30"]))!;
        try
        {
            await Task.Delay(500, TestContext.Current.CancellationToken);

            var result = await RunAsync("run");

            Assert.Contains("un déploiement ou une copie de la base est en cours", result.Output, StringComparison.Ordinal);
            Assert.False(Rebooted);
        }
        finally
        {
            holder.Kill(entireProcessTree: true);
        }
    }

    [Theory]
    [InlineData("deploy.sh")]
    [InlineData("copy-prod-db-to-staging.sh")]
    public async Task ScriptsDuVps_PrennentLeVerrouQueLitLeRedemarrage(string script)
    {
        var vps = Path.Combine(BackupScriptsFixture.ScriptDirectory, "..", "vps", script);

        var content = await File.ReadAllTextAsync(vps, TestContext.Current.CancellationToken);

        Assert.Contains("exec 8>> \"$HOME/.inseconds-vps.lock\"\nflock -s ", content.ReplaceLineEndings("\n"), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("announced", "1999-01-01", "n'a pas été annoncé la veille")]
    [InlineData("active-unit", "inseconds-backup-verify.service", "inseconds-backup-verify.service est en cours")]
    [InlineData("installing", "", "une installation de paquets est en cours")]
    [InlineData("fresh-backups", "1", "la sauvegarde de la nuit ou son contrôle n'a pas réussi")]
    public async Task Empechement_RepousseSansAlerte(string file, string content, string reason)
    {
        RequireReboot("dbus");
        Announce();
        await File.WriteAllTextAsync(PathOf(file == "announced" ? "state/announced" : file), content, TestContext.Current.CancellationToken);

        var result = await RunAsync("run");

        Assert.True(result.ExitCode == 0, result.Output);
        Assert.Contains(reason, result.Output, StringComparison.Ordinal);
        Assert.Equal([SignalPath + "?create=1"], Paths());
        Assert.False(Rebooted);
    }

    [Fact]
    public async Task RepousseTroisFoisDeSuite_Alerte()
    {
        RequireReboot("dbus");
        await File.WriteAllTextAsync(PathOf("installing"), "", TestContext.Current.CancellationToken);

        for (var i = 0; i < 3; i++)
        {
            Announce();
            Assert.Equal(i < 2 ? 0 : 1, (await RunAsync("run")).ExitCode);
        }

        Assert.Equal([SignalPath + "?create=1", SignalPath + "?create=1", SignalPath + "/fail?create=1"], Paths());
        Assert.False(Rebooted);
    }

    [Fact]
    public async Task SignalDeDebutImpossible_NeRedemarrePas()
    {
        RequireReboot("dbus");
        Announce();
        _statuses[SignalPath + "/start"] = 404;

        var result = await RunAsync("run");

        Assert.Contains("healthchecks.io ne répond pas", result.Output, StringComparison.Ordinal);
        Assert.False(Rebooted);
    }

    [Fact]
    public async Task AuRetour_ToutRepond_SignaleLaReussite_MemeSansLeStaging()
    {
        Rebooting(bootId: "boot-0");
        _statuses["/staging"] = 404;

        var result = await RunAsync("after-boot");

        Assert.True(result.ExitCode == 0, result.Output);
        Assert.Contains("L'API du staging ne répond pas (aucune alerte)", result.Output, StringComparison.Ordinal);
        var signal = Assert.Single(_requests, r => r.Path.StartsWith(SignalPath, StringComparison.Ordinal));
        Assert.Equal(SignalPath + "?create=1", signal.Path);
        Assert.Contains("tout est revenu", signal.Body, StringComparison.Ordinal);
    }

    [Fact]
    public async Task AuRetour_Tardif_LaisseLeTempsAuxServices()
    {
        Rebooting(bootId: "boot-0", secondsAgo: 7200);
        _statuses["/api"] = 503;
        var run = RunAsync("after-boot", bootMinSeconds: 30);
        while (!_requests.Any(r => r.Path == "/api")) await Task.Delay(50, TestContext.Current.CancellationToken);
        _statuses["/api"] = 200;

        Assert.Equal(0, (await run).ExitCode);

        Assert.DoesNotContain(Paths(), p => p.Contains("/fail", StringComparison.Ordinal));
    }

    [Fact]
    public async Task AuRetour_ProdMuette_AlerteAvecCeQuiNeRepondPas()
    {
        Rebooting(bootId: "boot-0");
        _statuses["/api"] = 503;
        await File.WriteAllTextAsync(PathOf("no-filter"), "", TestContext.Current.CancellationToken);

        Assert.Equal(1, (await RunAsync("after-boot")).ExitCode);

        var signal = Assert.Single(_requests, r => r.Path.StartsWith(SignalPath, StringComparison.Ordinal));
        Assert.Equal(SignalPath + "/fail?create=1", signal.Path);
        Assert.Contains("l'API, le pare-feu Cloudflare", signal.Body, StringComparison.Ordinal);
    }

    [Fact]
    public async Task AutreDemarrage_OuServeurPasEncoreRedemarre_NeSignaleRien()
    {
        Assert.Equal(0, (await RunAsync("after-boot")).ExitCode);
        Rebooting(bootId: "boot-1");
        Assert.Equal(0, (await RunAsync("after-boot")).ExitCode);

        Assert.Empty(_requests);
    }

    private bool Rebooted => File.Exists(PathOf("rebooted"));

    private static string Day(int offset) => DateTime.UtcNow.AddDays(offset).ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);

    private string PathOf(string name) => Path.Combine(_root, name);

    private List<string> Paths() => _requests.Select(r => r.Path).ToList();

    private void RequireReboot(params string[] packages)
    {
        File.WriteAllText(PathOf("run/reboot-required"), "*** System restart required ***\n");
        File.WriteAllLines(PathOf("run/reboot-required.pkgs"), packages);
    }

    private void Announce() => File.WriteAllText(PathOf("state/announced"), Day(0) + "\n");

    private void Rebooting(string bootId, int secondsAgo = 0) =>
        File.WriteAllText(PathOf("state/rebooting"), $"{DateTimeOffset.UtcNow.ToUnixTimeSeconds() - secondsAgo} {bootId}\n");

    private void Fake(string name, string body)
    {
        var path = PathOf($"bin/{name}");
        File.WriteAllText(path, $"#!/usr/bin/env bash\n{body}\n");
        if (!RuntimeInformation.IsOSPlatform(OSPlatform.Windows)) File.SetUnixFileMode(path, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
    }

    private async Task<ScriptResult> RunAsync(string command, int bootMinSeconds = 0)
    {
        var envFile = PathOf("test.env");
        await File.WriteAllLinesAsync(envFile,
        [
            "INSECONDS_DB_PASSWORD=pw", "HEALTHCHECKS_PING_KEY=ping-key", $"HEALTHCHECKS_URL={_url}", "BREVO_API_KEY=cle",
            $"REBOOT_EMAIL_TO={Recipient}", $"REBOOT_BREVO_URL={_url}/brevo", $"REBOOT_SITE_URL={_url}/site", $"REBOOT_API_URL={_url}/api",
            $"REBOOT_STAGING_API_URL={_url}/staging", $"REBOOT_RUN_DIR={PathOf("run")}", $"REBOOT_STATE_DIR={PathOf("state")}",
            $"REBOOT_BOOT_ID_FILE={PathOf("boot_id")}", "REBOOT_BOOT_TIMEOUT_SECONDS=2", "REBOOT_RETRY_SECONDS=1", $"REBOOT_BOOT_MIN_SECONDS={bootMinSeconds}", $"REBOOT_LOCK_FILE={PathOf("vps.lock")}",
        ]);
        var start = new ProcessStartInfo("bash", [Path.Combine(BackupScriptsFixture.ScriptDirectory, "reboot.sh"), command])
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
        start.Environment["BACKUP_ENV_FILE"] = envFile;
        start.Environment["BACKUP_API_ENV_FILE"] = PathOf("absent.env.prod");
        start.Environment["FAKE"] = _root;
        start.Environment["PATH"] = PathOf("bin") + Path.PathSeparator + Environment.GetEnvironmentVariable("PATH");
        using var process = Process.Start(start)!;
        var output = process.StandardOutput.ReadToEndAsync();
        var error = process.StandardError.ReadToEndAsync();
        using var timeout = new CancellationTokenSource(TimeSpan.FromMinutes(1));
        await process.WaitForExitAsync(timeout.Token);
        return new ScriptResult(process.ExitCode, await output + await error);
    }

    private async Task ListenAsync()
    {
        while (_listener.IsListening)
        {
            HttpListenerContext context;
            try { context = await _listener.GetContextAsync(); }
            catch (Exception e) when (e is HttpListenerException or ObjectDisposedException) { return; }
            using (var reader = new StreamReader(context.Request.InputStream))
                _requests.Enqueue((context.Request.RawUrl ?? "", await reader.ReadToEndAsync()));
            context.Response.StatusCode = _statuses.GetValueOrDefault(context.Request.Url!.AbsolutePath, 200);
            context.Response.Close();
        }
    }
}
