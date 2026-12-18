namespace InSeconds.Api.Modules.Daily.Domain;

/// <summary>
/// Les règles que le défi a figées à sa génération : le score de la seconde tentative en pourcentage de la première (0 : pas de seconde tentative), le stock
/// d'indices du défi et les durées d'écoute qui ouvrent chaque niveau d'indice. Un réglage changé ensuite ne s'applique qu'au défi suivant : ni le défi du
/// jour, ni une partie commencée ne changent de règles en cours de route. Les défis d'avant ce changement n'en ont pas (les réglages en vigueur s'appliquent).
/// </summary>
public sealed record ChallengeRulesSnapshot(int RetryScorePercent, int HintsPerChallenge, IReadOnlyList<decimal> HintUnlockSeconds);
