using InSeconds.Api.Infrastructure.Settings;
using InSeconds.Api.Modules.Gameplay.Contracts;
using InSeconds.Api.Modules.Live.Domain;
using Microsoft.Extensions.Options;

namespace InSeconds.Api.Modules.Live.Application;

/// <summary>
/// Réglages du live, relus à chaud depuis <c>infra.settings</c> (<c>Live:…</c>). Fermé par défaut : seul le staging l'ouvre (<c>appsettings.Staging.json</c>).
/// </summary>
public sealed class LiveOptions
{
    public const string Section = "Live";

    public const int DefaultTrackSeconds = 60;
    public const int DefaultPauseSeconds = 5;
    public const int DefaultAbsenceSeconds = 10;
    public const int DefaultBotCount = 3;
    public const int DefaultBotSuccessPercent = 50;

    /// <summary>Le mode est ouvert (aux testeurs). Fermé : ses routes répondent 404 et le bouton de l'accueil n'apparaît pas.</summary>
    [HotSetting(Group = "live")]
    public bool Enabled { get; set; }

    /// <summary>Le temps pour répondre à un morceau (de 20 à 180 s) ; un morceau déjà parti garde le sien.</summary>
    [HotSetting(Group = "live", Min = 20, Max = 180, Effective = nameof(EffectiveTrackSeconds))]
    public int TrackSeconds { get; set; } = DefaultTrackSeconds;

    /// <summary>Le compte à rebours entre la dernière réponse et le morceau suivant (de 3 à 30 s).</summary>
    [HotSetting(Group = "live", Min = 3, Max = 30, Effective = nameof(EffectivePauseSeconds))]
    public int PauseSeconds { get; set; } = DefaultPauseSeconds;

    /// <summary>Sans signe de vie depuis ce délai, un joueur n'est plus attendu (de 6 à 60 s : le téléphone relit l'état toutes les 2 s).</summary>
    [HotSetting(Group = "live", Min = 6, Max = 60, Effective = nameof(EffectiveAbsenceSeconds))]
    public int AbsenceSeconds { get; set; } = DefaultAbsenceSeconds;

    /// <summary>Le direct : le serveur mène le train et prévient les téléphones. Fermé : ils relisent l'état, comme avant.</summary>
    [HotSetting(Group = "live")]
    public bool PushEnabled { get; set; }

    /// <summary>La réponse s'affiche pour tous à la fin du morceau, plutôt qu'à chacun dès sa réponse. Fermé par défaut.</summary>
    [HotSetting(Group = "live")]
    public bool RevealTogether { get; set; }

    /// <summary>De faux adversaires jouent chaque morceau, pour essayer le live seul. Fermé : de vrais joueurs seulement.</summary>
    [HotSetting(Group = "live")]
    public bool BotsEnabled { get; set; }

    /// <summary>Les faux adversaires ne font que compléter : <see cref="BotCount"/> devient le nombre de joueurs visé, les vrais prenant leur place.</summary>
    [HotSetting(Group = "live")]
    public bool BotsFill { get; set; }

    /// <summary>Le nombre de faux adversaires (de 1 à 6), au prochain morceau ; avec <see cref="BotsFill"/>, le nombre de joueurs visé.</summary>
    [HotSetting(Group = "live", Min = 1, Max = 6, Effective = nameof(EffectiveBotCount))]
    public int BotCount { get; set; } = DefaultBotCount;

    /// <summary>Leur chance de trouver l'artiste, et celle de trouver le titre (de 0 à 100 %), au prochain morceau.</summary>
    [HotSetting(Group = "live", Min = 0, Max = 100, Effective = nameof(EffectiveBotSuccessPercent))]
    public int BotSuccessPercent { get; set; } = DefaultBotSuccessPercent;

    public int EffectiveTrackSeconds => TrackSeconds is >= 20 and <= 180 ? TrackSeconds : DefaultTrackSeconds;

    public int EffectivePauseSeconds => PauseSeconds is >= 3 and <= 30 ? PauseSeconds : DefaultPauseSeconds;

    public int EffectiveAbsenceSeconds => AbsenceSeconds is >= 6 and <= 60 ? AbsenceSeconds : DefaultAbsenceSeconds;

    public int EffectiveBotCount => BotCount >= 1 && BotCount <= SimulatedCrowd.MaxCount ? BotCount : DefaultBotCount;

    public int EffectiveBotSuccessPercent => BotSuccessPercent is >= 0 and <= 100 ? BotSuccessPercent : DefaultBotSuccessPercent;
}

/// <summary>Les réglages du live tels que le jeu les applique, lus à chaque appel (piège 58).</summary>
public sealed class LiveRules(IOptionsMonitor<LiveOptions> options, IRoundRules round)
{
    public bool Enabled => options.CurrentValue.Enabled;

    public bool PushEnabled => options.CurrentValue is { Enabled: true, PushEnabled: true };

    public bool RevealTogether => options.CurrentValue.RevealTogether;

    public IReadOnlyList<DurationScore> DurationScores => round.DurationScores;

    /// <summary>Le stock d'indices d'une partie : celui d'un Défi du jour.</summary>
    public int HintsPerTrip => round.HintsPerChallenge;

    public IReadOnlyList<decimal> HintUnlockSeconds => round.HintUnlockSeconds;

    /// <summary>Les faux adversaires demandés en ce moment ; vide quand le réglage est fermé.</summary>
    public CrowdSettings? Crowd
    {
        get
        {
            var current = options.CurrentValue;
            return current.BotsEnabled
                ? new CrowdSettings(current.EffectiveBotCount, current.EffectiveBotSuccessPercent, round.AllowedDurations, round.Scoring, current.BotsFill)
                : null;
        }
    }

    public LiveTimings Timings
    {
        get
        {
            var current = options.CurrentValue;
            return new LiveTimings(
                TimeSpan.FromSeconds(current.EffectiveTrackSeconds), TimeSpan.FromSeconds(current.EffectivePauseSeconds), TimeSpan.FromSeconds(current.EffectiveAbsenceSeconds));
        }
    }
}
