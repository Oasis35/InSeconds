using InSeconds.Api.Infrastructure.Persistence;
using JasperFx.CodeGeneration;
using Wolverine;
using Wolverine.EntityFrameworkCore;
using Wolverine.FluentValidation;
using Wolverine.Http;
using Wolverine.Http.FluentValidation;
using Wolverine.Postgresql;

namespace InSeconds.Api.Infrastructure.Messaging;

/// <summary>Combien de temps Wolverine garde un message, qui peut porter l'adresse d'un joueur (durées annoncées dans la doc RGPD).</summary>
public static class MessageRetention
{
    /// <summary>Un message traité est effacé de la base au bout de ce délai.</summary>
    public static readonly TimeSpan AfterHandling = TimeSpan.FromMinutes(5);

    /// <summary>Un message en échec reste dans la file des échecs ce temps-là, puis il est effacé.</summary>
    public static readonly TimeSpan DeadLetters = TimeSpan.FromDays(3);
}

/// <summary>
/// Wolverine, moteur applicatif de l'API : endpoints Wolverine.Http, transactions
/// EF automatiques, outbox PostgreSQL dans le schéma <c>messaging</c>, validation FluentValidation.
/// </summary>
public static class WolverineSetup
{
    public static WebApplicationBuilder AddInSecondsWolverine(this WebApplicationBuilder builder, string connectionString)
    {
        var environment = builder.Environment;
        builder.Host.UseWolverine(opts => Configure(opts, connectionString, environment));
        builder.Services.AddWolverineHttp();
        return builder;
    }

    internal static void Configure(WolverineOptions opts, string connectionString, IHostEnvironment environment)
    {
        // Sous WebApplicationFactory, l'assembly d'entrée est celui des tests.
        opts.ApplicationAssembly = typeof(Program).Assembly;

        // Le nom de l'utilisateur ne voyage pas dans les en-têtes des messages stockés (le cookie n'en porte pas, mais rien ne doit le laisser passer).
        opts.EnableRelayOfUserName = false;

        opts.PersistMessagesWithPostgresql(
            DatabaseServiceCollectionExtensions.WithExtensionsSearchPath(connectionString), DbSchemas.Messaging);
        opts.UseEntityFrameworkCoreTransactions();
        // Les handlers n'appellent jamais SaveChangesAsync : Wolverine ouvre la transaction, enregistre
        // la donnée et les messages en attente ensemble, puis envoie ces derniers.
        opts.Policies.AutoApplyTransactions();
        opts.Policies.UseDurableLocalQueues();
        opts.UseFluentValidation();
        // Un message d'email porte l'adresse du destinataire (SendMagicLinkEmail, changement d'email) : un message traité ne reste que 5 minutes en base,
        // un message en échec (file des échecs) 3 jours, le temps de voir et de rejouer une panne d'envoi, pas plus (RGPD, docs/conformite/rgpd.md).
        opts.Durability.KeepAfterMessageHandling = MessageRetention.AfterHandling;
        opts.Durability.DeadLetterQueueExpirationEnabled = true;
        opts.Durability.DeadLetterQueueExpiration = MessageRetention.DeadLetters;
        // Une trace toutes les 10 s pour dire que le seul serveur est toujours là : du bruit (voir aussi BackgroundQueryFilter).
        opts.Durability.NodeAssignmentHealthCheckTracingEnabled = false;
        // Le sas des candidats : un lot après l'autre (quota de Deezer, et deux ajouts en même temps ne doivent pas créer le même genre neuf).
        opts.LocalQueueFor<InSeconds.Api.Modules.Catalogue.Application.ReadCandidates>().Sequential();
        opts.LocalQueueFor<InSeconds.Api.Modules.Catalogue.Application.AddCandidatesToCatalogue>().Sequential();
        // Un passage de suggestion à la fois (« Lancer maintenant » pendant celui du lundi, ou un double clic) : deux passages liraient les mêmes listes et se disputeraient les mêmes candidats.
        opts.LocalQueueFor<InSeconds.Api.Modules.Catalogue.Application.SuggestNewTracks>().Sequential();
        // Les recherches de clips YouTube lot après lot (le passage de la tâche attend aussi son tour : ClipFinder).
        opts.LocalQueueFor<InSeconds.Api.Modules.Catalogue.Application.LookupCandidateVideos>().Sequential();
        // Les fiches MusicBrainz des candidats, un lot après l'autre (une requête toutes les 2 s).
        opts.LocalQueueFor<InSeconds.Api.Modules.Catalogue.Application.LookupCandidateMusicBrainz>().Sequential();
        // « Vérifier » de l'écran Sources : lot après lot, un double clic ne fait pas deux passages de front.
        opts.LocalQueueFor<InSeconds.Api.Modules.Catalogue.Application.VerifyPoolYears>().Sequential();
        // Une vérification de playlist à la fois, en mémoire : perdue au redémarrage sans conséquence, la liste « Tes playlists » la remet en file.
        opts.LocalQueueFor<InSeconds.Api.Modules.Playlists.Application.RefreshPlaylistSource>().Sequential().BufferedInMemory();
        // Une playlist en préparation à la fois, gardée en base : un redémarrage ne la perd pas.
        opts.LocalQueueFor<InSeconds.Api.Modules.Playlists.Application.ImportPlaylist>().Sequential();
        opts.LocalQueueFor<InSeconds.Api.Modules.Catalogue.Application.FindClipsInBackground>().Sequential();
        // La recherche d'une version jouable appelle Deezer (même quota, piège 16) : jamais deux messages à la fois.
        opts.LocalQueueFor<InSeconds.Api.Modules.Catalogue.Application.ResolveSubstitutions>().Sequential();
        // L'année des morceaux de playlist : Deezer (même quota) puis MusicBrainz (une requête toutes les 2 s), un message à la fois chacun.
        opts.LocalQueueFor<InSeconds.Api.Modules.Catalogue.Application.ResolveDeezerYears>().Sequential();
        opts.LocalQueueFor<InSeconds.Api.Modules.Catalogue.Application.ResolveMusicBrainzYears>().Sequential();

        opts.CodeGeneration.TypeLoadMode = TypeLoadModeFor(environment);
        // En test, rien n'est écrit dans Internal/Generated : seuls les handlers propres aux tests y sont compilés.
        if (UsesPreBuiltCodeWhenPresent(environment))
            opts.CodeGeneration.SourceCodeWritingEnabled = false;
        // Choisi au démarrage par une fabrique (Brevo, redirigé en staging, capturé en test) : le code
        // généré le demande au conteneur au lieu de le construire lui-même.
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Infrastructure.Email.IEmailSender>();
        // Idem pour les ports Deezer : client HTTP typé et décorateurs de cache, enregistrés par fabrique.
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Deezer.IPreviewProvider>();
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Deezer.IPreviewAudioSource>();
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Deezer.IPlaylistImageSource>();
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Deezer.ITrackSearch>();
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Deezer.ITrackMetadataSource>();
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Deezer.IAlbumSource>();
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Deezer.ITrackListSource>();
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Deezer.IArtistLookup>();
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Deezer.IPlayableVersionFinder>();
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Deezer.IShortLinkResolver>();
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Deezer.CachedTrackSearch>();
        // Idem pour YouTube : client HTTP typé dont les tests remplacent le transport.
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.YouTube.IVideoSearch>();
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.YouTube.IVideoDetailsSource>();
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.YouTube.VideoDetailsCache>();
        // Et MusicBrainz, même raison.
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.MusicBrainz.IRecordingLookup>();
        // La lecture d'une playlist (Catalogue) s'appuie sur ces ports : le code généré la demande au conteneur, un test y met un faux Deezer.
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Api.Modules.Catalogue.Contracts.IPlaylistSource>();
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Api.Modules.Catalogue.Contracts.IPlaylistConversions>();
        // L'usage des morceaux est fourni par chaque mode (plusieurs ITrackUsage enregistrés) et réuni par Catalogue : le code généré ne peut pas
        // construire cette réunion lui-même, il la demande au conteneur ; le tirage du Daily demande de même son propre port.
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Api.Modules.Catalogue.Contracts.ITrackPoolUsage>();
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Api.Modules.Daily.Application.IDailyTrackUsage>();
        // L'avis des joueurs, de même (plusieurs ITrackFeedback possibles).
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Api.Modules.Catalogue.Application.TrackFeedbackTotals>();
        // La revue des remplacements demande à chaque mode qui garde des playlists (plusieurs ISubstitutionUsage enregistrés) quels titres une playlist utilise : le conteneur les assemble.
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Api.Modules.Catalogue.Application.SubstitutionPlaylistLinks>();
        // L'export et l'effacement d'un joueur appellent tous les contributeurs enregistrés (un par mode) : le code généré ne les énumère pas, il
        // demande ces deux services au conteneur (et un test peut y ajouter un contributeur).
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Api.Modules.Players.Application.PlayerDataExporter>();
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Api.Modules.Players.Application.AccountErasure>();
        // Le classement par score d'un groupe interroge les scores que chaque mode fournit (plusieurs IMemberScoreSource enregistrés).
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Api.Modules.Social.Application.GroupScores>();
        // L'écriture d'un réglage recharge la source de configuration : son rechargeur est interne à l'infrastructure, le code généré ne peut pas le
        // construire. Utilisé par le réglage du cooldown de l'admin.
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Api.Infrastructure.Settings.SettingsStore>();
        // Le moteur de l'écran Réglages réunit les sources et les gardes que chaque module enregistre (plusieurs implémentations) : le conteneur les assemble.
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Api.Infrastructure.Settings.HotSettingsService>();
        // Les accès ouverts par les modules (plusieurs IPlayerFeatures) : le conteneur les assemble.
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Api.Modules.Players.Application.PlayerFeatures>();
        // La création d'un compte appelle ce que chaque mode ajoute (plusieurs IAccountCreationHook enregistrés, dont le gel de Daily) : les tests les
        // remplacent (RecordingStreakGrants), et le code commité, qu'ils relisent, construirait sinon DailyStreakGrants en dur.
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Api.Modules.Players.Application.AccountSignIn>();
        // Les sources de notifications (une par mode) et l'envoi (client HTTP typé, remplacé en test) : le conteneur les assemble.
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Api.Modules.Notifications.Application.NotificationCatalogue>();
        opts.CodeGeneration.AlwaysUseServiceLocationFor<InSeconds.Api.Modules.Notifications.Application.IPushSender>();
        // Compilateur à l'exécution (Wolverine ne l'embarque pas), branché partout : il compile tout en développement
        // (Dynamic) et, en test (Auto), les seuls handlers absents d'Internal/Generated. En prod et en staging (Static),
        // le code de Internal/Generated est lu tel quel.
        opts.UseRuntimeCompilation();
    }

    /// <summary>
    /// En prod et en staging, le code des handlers est généré au build (<c>codegen write</c>, dossier
    /// <c>Internal/Generated</c>) : rien n'est compilé au démarrage. La CI vérifie qu'il est à jour.
    /// </summary>
    public static bool UsesStaticCodegen(IHostEnvironment environment) =>
        environment.IsProduction() || environment.IsStaging();

    /// <summary>
    /// En test (tests d'intégration, hôte des E2E), le code de <c>Internal/Generated</c> est relu quand il existe, et seuls
    /// les handlers absents (ceux des tests, de l'hôte de test) sont compilés au démarrage : chaque API de test recompilait
    /// sinon tous les handlers, soit la moitié du temps de calcul de la suite. Le code commité doit donc être à jour
    /// (vérifié par la CI) : après un changement de handler, le régénérer avant de lancer les tests.
    /// </summary>
    public static bool UsesPreBuiltCodeWhenPresent(IHostEnvironment environment) =>
        environment.IsEnvironment("Testing");

    private static TypeLoadMode TypeLoadModeFor(IHostEnvironment environment) =>
        UsesStaticCodegen(environment) ? TypeLoadMode.Static
        : UsesPreBuiltCodeWhenPresent(environment) ? TypeLoadMode.Auto
        : TypeLoadMode.Dynamic;

    public static WebApplication MapInSecondsEndpoints(this WebApplication app)
    {
        app.MapWolverineEndpoints(opts =>
        {
            opts.UseFluentValidationProblemDetailMiddleware();
            // Aucune entité n'a de jeton de concurrence optimiste : la V7 documenterait sinon un 409 « Conflict » que ces routes ne renvoient
            // jamais. Les vrais conflits (unicité) ont leurs propres 409 et codes (UniqueViolationExceptionHandler).
            opts.DoNotMapConcurrencyFailuresToConflict();
            // Un corps JSON illisible reste un 400 (la V7.2 répond 422 par défaut) : le code et le document OpenAPI publiés ne changent pas.
            opts.InvalidRequestBodyStatusCode = 400;
            // Tout /api/admin exige la policy Admin : un endpoint admin ne peut pas être oublié.
            opts.ConfigureEndpoints(chain =>
            {
                if (chain.RoutePattern?.RawText?.StartsWith("/api/admin", StringComparison.OrdinalIgnoreCase) == true)
                    chain.RequireAuthorization(Auth.AuthorizationPolicies.Admin);
            });
        });
        return app;
    }
}
