using System.Globalization;
using System.Text;
using InSeconds.Api.Infrastructure.Errors;
using InSeconds.Api.Modules.Playlists.Domain;

namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>Ce que l'application du joueur dit d'elle-même dans un signalement : trois textes courts et facultatifs, écrits tels quels dans le diagnostic (sur une ligne).</summary>
/// <param name="AppVersion">La version du front (date de construction et commit) ; vide hors d'une image déployée.</param>
/// <param name="Device">La taille de l'écran et si l'application est installée ; le navigateur et le système viennent de l'en-tête <c>User-Agent</c>, réduit à un libellé.</param>
public sealed record ReportClient(string? AppVersion = null, string? Language = null, string? Device = null);

/// <summary>
/// La pièce jointe <c>diagnostic.txt</c> d'un signalement : de quoi retrouver la playlist et comprendre le problème sans rien demander au joueur. Texte pur, fait
/// uniquement de ce que l'on a déjà en base et en cache. Jamais de jeton, de mot de passe, d'adresse IP, d'adresse e-mail (elle est dans « Répondre à ») ni d'adresse
/// d'extrait : rien de cela n'est reçu ici.
/// </summary>
/// <param name="Playlist">Les compteurs et l'état de la playlist, ceux de la fiche de l'admin.</param>
/// <param name="PlaylistId">L'identifiant de la playlist : celui de Deezer, ou un identifiant à nous (négatif) pour Spotify et une playlist faite à la main.</param>
/// <param name="ChallengeCode">Le code du défi le plus récent, dont <see cref="AdminPlaylistResponse.Id"/> est l'identifiant.</param>
/// <param name="Silent">Les titres sans extrait et sans version jouable ; <c>null</c> quand la liste n'est pas en cache (on ne la demande jamais au service).</param>
public sealed record PlaylistReportDiagnostic(
    DateTimeOffset SentAt, string TraceId, Guid PlayerId, string Pseudo, AdminPlaylistResponse Playlist, long PlaylistId, string ChallengeCode, string? OriginUrl, string AdminUrl,
    IReadOnlyList<UnavailableTrack>? Silent, ReportClient Client, string? Browser)
{
    public const string FileName = "diagnostic.txt";

    private const string Unknown = "inconnu";

    public string Render()
    {
        var text = new StringBuilder();
        Line(text, "Signalement envoyé le", Date(SentAt));
        Line(text, "Trace", TraceId);

        Section(text, "Joueur");
        Line(text, "Pseudo", Pseudo);
        Line(text, "Identifiant du joueur", PlayerId.ToString());

        Section(text, "Playlist");
        Line(text, "Titre", Playlist.Title);
        Line(text, "Service", ServiceName);
        Line(text, "Identifiant interne", Number(Playlist.Id));
        Line(text, Playlist.Kind == PlaylistKind.Deezer ? "Identifiant Deezer" : "Identifiant de la playlist chez nous", PlaylistId.ToString(CultureInfo.InvariantCulture));
        if (SourceId is { } sourceId)
            Line(text, $"Identifiant {ServiceName}", sourceId);
        Line(text, "Lien d'origine", OriginUrl ?? "aucun");
        Line(text, "Dernier défi", $"{Number(Playlist.Id)} (code {ChallengeCode})");
        Line(text, "Fiche admin", AdminUrl);

        Section(text, "État");
        Line(text, "Titres annoncés", Number(Playlist.Announced));
        Line(text, "Titres jouables", Number(Playlist.Playable));
        Line(text, "Titres muets", $"{Number(Playlist.Silent)}{(Playlist.Searching ? " (recherche de versions jouables en cours)" : "")}");
        Line(text, "Titres remplacés dans le dernier défi", Number(Playlist.Replaced));
        Line(text, "Titres devenus muets dans le dernier défi", Number(Playlist.SentSilent));
        Line(text, "Dernière vérification", CheckedAt is { } at ? Date(at) : "jamais");
        Line(text, "Source", SourceState);

        Section(text, "Application");
        Line(text, "Version", Client.AppVersion);
        Line(text, "Langue", Client.Language);
        Line(text, "Appareil", string.Join(", ", new[] { Browser, Client.Device }.Where(part => !string.IsNullOrWhiteSpace(part))));

        if (Silent is null)
        {
            Section(text, "Titres muets");
            text.Append("Liste pas en mémoire au moment de l'envoi : « Actualiser » sur la fiche admin la relit.\n");
            return text.ToString();
        }

        Section(text, $"Titres muets ({Number(Silent.Count)})");
        foreach (var track in Silent)
            text.Append(OneLine($"- {track.Artist} - {track.Title}{(track.DeezerTrackId is { } id ? $" (Deezer {id.ToString(CultureInfo.InvariantCulture)})" : "")}")).Append('\n');
        return text.ToString();
    }

    // Une source jamais vérifiée porte l'époque Unix (PlaylistSource.CheckedAt) : ce n'est pas une date.
    private DateTimeOffset? CheckedAt => Playlist.CheckedAt is { } at && at > DateTimeOffset.UnixEpoch ? at : null;

    private string ServiceName => PlaylistKind.ServiceNameOf(Playlist.Kind) ?? "faite à la main";

    private string? SourceId => PlaylistKind.IsConverted(Playlist.Kind) && Uri.TryCreate(OriginUrl, UriKind.Absolute, out var uri) ? uri.Segments[^1].Trim('/') : null;

    private string SourceState => this switch
    {
        { Playlist.Kind: PlaylistKind.Hand } => "aucune (playlist faite à la main)",
        { Playlist.Gone: true } => "disparue (supprimée ou privée)",
        { CheckedAt: null } => "jamais vérifiée",
        { Playlist.Stale: true } => "accessible à la dernière vérification, qui a plus de 24 h",
        _ => "accessible",
    };

    private static void Section(StringBuilder text, string title) => text.Append('\n').Append(title.ToUpperInvariant()).Append('\n');

    private static void Line(StringBuilder text, string label, string? value) =>
        text.Append(label).Append(" : ").Append(string.IsNullOrWhiteSpace(value) ? Unknown : OneLine(value)).Append('\n');

    // Un titre, un pseudo ou un champ du navigateur ne peut pas ajouter de fausses lignes au diagnostic.
    private static string OneLine(string value) => ReportClientErrorEndpoint.ToSingleLine(value, ' ')!;

    private static string Number(int? value) => value?.ToString(CultureInfo.InvariantCulture) ?? Unknown;

    private static string Date(DateTimeOffset date) => date.UtcDateTime.ToString("yyyy-MM-dd HH:mm:ss 'UTC'", CultureInfo.InvariantCulture);
}
