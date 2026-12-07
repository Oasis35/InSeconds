using InSeconds.Api.Modules.Social.Domain;

namespace InSeconds.Api.Modules.Social.Application;

/// <param name="InviteCode">Le code du lien d'invitation : seuls les membres le voient.</param>
public sealed record GroupSummaryResponse(int Id, string Name, int MemberCount, int MaxMembers, bool IsOwner, string InviteCode);

public sealed record GroupListResponse(IReadOnlyList<GroupSummaryResponse> Groups, int MaxGroups);

/// <summary>Un membre vu par un autre membre : son pseudo, jamais son identifiant ni son adresse.</summary>
public sealed record GroupMemberResponse(string Pseudo, bool IsMe, bool IsOwner, DateTimeOffset JoinedAt);

public sealed record GroupDetailResponse(
    int Id, string Name, string InviteCode, bool IsOwner, int MaxMembers, DateTimeOffset CreatedAt, IReadOnlyList<GroupMemberResponse> Members);

/// <summary>Un membre au classement du jour d'un mode.</summary>
/// <param name="Rank">Vide s'il n'a pas fini sa partie du jour, ou tant que le joueur qui regarde n'a pas fini la sienne.</param>
/// <param name="Played">Il a fini sa partie du jour (montré même avant que le joueur qui regarde ait fini la sienne).</param>
/// <param name="Score">Son score du jour, vide dans les mêmes cas que le rang.</param>
public sealed record TodayScoreEntryResponse(int? Rank, string Pseudo, bool IsMe, bool Played, int? Score);

/// <summary>Un membre au classement de la semaine d'un mode.</summary>
/// <param name="Rank">Vide s'il n'a fini aucune partie sur la semaine.</param>
/// <param name="Points">La somme de ses scores sur la semaine (un jour manqué vaut 0), vide sans partie.</param>
/// <param name="PlayedDays">
/// Les jours de la semaine (dates des défis) où il a fini une partie, de 0 à 7, du plus ancien au plus récent : les sept points de la semaine à
/// l'écran.
/// </param>
public sealed record WeekScoreEntryResponse(int? Rank, string Pseudo, bool IsMe, int? Points, IReadOnlyList<DateOnly> PlayedDays);

/// <summary>Le classement d'un mode : le jour et la semaine.</summary>
/// <param name="Mode">Le nom du mode (<c>daily</c>).</param>
/// <param name="Day">Le jour de jeu en cours (jour UTC).</param>
/// <param name="TodayRevealed">
/// Le joueur a fini sa partie du jour : les scores du jour sont montrés. Tant que non, aucun score du jour, ni dans la semaine ; la veille en sort
/// aussi tant que sa partie de la veille est en cours.
/// </param>
/// <param name="WeekDays">La longueur de la semaine glissante, en jours (7).</param>
public sealed record ModeScoresResponse(
    string Mode, DateOnly Day, bool TodayRevealed, int WeekDays, IReadOnlyList<TodayScoreEntryResponse> Today, IReadOnlyList<WeekScoreEntryResponse> Week);

public sealed record GroupScoresResponse(int GroupId, string Name, IReadOnlyList<ModeScoresResponse> Modes);

/// <summary>Le classement d'un mode pour un groupe sur le défi d'un jour.</summary>
/// <param name="Day">Le jour du défi.</param>
/// <param name="Revealed">
/// Le joueur peut voir les scores de ce jour : faux tant qu'il peut encore jouer ce défi (le jour en cours qu'il n'a pas fini, la veille tant que sa
/// partie de la veille est en cours). Tant que non, aucune ligne n'a de rang ni de score.
/// </param>
/// <param name="Entries">Les membres, les classés d'abord ; <c>Played</c> dit s'il a fini sa partie ce jour-là (faux pour tous tant que caché).</param>
public sealed record ModeDayScoresResponse(string Mode, DateOnly Day, bool Revealed, IReadOnlyList<TodayScoreEntryResponse> Entries);

public sealed record GroupDayScoresResponse(int GroupId, string Name, IReadOnlyList<ModeDayScoresResponse> Modes);

/// <summary>Ce que montre un lien d'invitation avant de rejoindre : le nom du groupe et sa place, jamais ses membres.</summary>
public sealed record InvitationResponse(string GroupName, int MemberCount, int MaxMembers, bool IsFull, bool AlreadyMember);

public sealed record InviteCodeResponse(string InviteCode);

internal static class SocialViews
{
    public static GroupSummaryResponse SummaryOf(GroupView group, Guid playerId, int maxMembers) =>
        new(group.Id, group.Name, group.Members.Count, maxMembers, group.OwnerId == playerId, group.InviteCode);

    public static GroupSummaryResponse SummaryOf(Group group, Guid playerId, int maxMembers) =>
        new(group.Id, group.Name, group.Members.Count, maxMembers, group.IsOwner(playerId), group.InviteCode);
}
