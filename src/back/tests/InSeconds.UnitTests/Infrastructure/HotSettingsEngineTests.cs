using System.Text.Json;
using InSeconds.Api.Infrastructure.Settings;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace InSeconds.UnitTests.Infrastructure;

/// <summary>Le moteur de l'écran Réglages, sur une classe d'options qui couvre tous les types pris en charge.</summary>
public class HotSettingsEngineTests
{
    private sealed class Options
    {
        [HotSetting(Min = 1, Max = 20)]
        public int Count { get; set; } = 5;

        [HotSetting(Min = 0.5, Max = 2)]
        public double Ratio { get; set; } = 1.5;

        [HotSetting]
        public bool Enabled { get; set; } = true;

        [HotSetting(Min = 0.1, Max = 60)]
        public TimeSpan Delay { get; set; } = TimeSpan.FromSeconds(1.5);

        [HotSetting(Min = 1, Max = 99, Effective = nameof(EffectiveSteps))]
        public decimal[]? Steps { get; set; }

        [HotSetting(Min = 0)]
        public List<int> Weights { get; set; } = [];

        [NotHotSetting("secret")]
        public string Secret { get; set; } = "";

        public IReadOnlyList<decimal> EffectiveSteps => Steps is { Length: > 0 } ? Steps : [1m, 2m];
    }

    private sealed class Monitor(Options value) : IOptionsMonitor<Options>
    {
        public Options CurrentValue { get; } = value;

        public Options Get(string? name) => CurrentValue;

        public IDisposable? OnChange(Action<Options, string?> listener) => null;
    }

    private sealed class Increasing : IHotSettingsCheck<Options>
    {
        public IReadOnlyList<string> Problems(Options options) =>
            options.Steps is { } s && s.Zip(s.Skip(1), (a, b) => b <= a).Any(x => x) ? ["Test:Steps : croissant."] : [];
    }

    private static IHotSettingsSource Source(Options? current = null)
    {
        var services = new ServiceCollection();
        services.AddSingleton<IOptionsMonitor<Options>>(new Monitor(current ?? new Options()));
        services.AddSingleton<IHotSettingsCheck<Options>, Increasing>();
        services.AddHotSettings<Options>("Test");
        return services.BuildServiceProvider().GetServices<IHotSettingsSource>().Single();
    }

    private static HotSettingDescriptor Find(IHotSettingsSource source, string name) => source.Descriptors.Single(d => d.Name == name);

    private static JsonElement Json(string text) => JsonDocument.Parse(text).RootElement;

    [Fact]
    public void Decouvre_LesProprietesAnnotees_EtSeulement_Celles_La()
    {
        var source = Source();

        Assert.Equal(
            ["Test:Count", "Test:Ratio", "Test:Enabled", "Test:Delay", "Test:Steps", "Test:Weights"],
            source.Descriptors.Select(d => d.Key));
        Assert.Equal(
            [HotSettingKind.Integer, HotSettingKind.Decimal, HotSettingKind.Boolean, HotSettingKind.Duration, HotSettingKind.Decimal, HotSettingKind.Integer],
            source.Descriptors.Select(d => d.Kind));
        Assert.Equal([false, false, false, false, true, true], source.Descriptors.Select(d => d.IsList));
    }

    [Fact]
    public void LesClesDeTraduction_SontDeduitesDeLaCle_ParConvention()
    {
        var count = Find(Source(), "Count");

        Assert.Equal("settings.Test.Count.label", count.LabelKey);
        Assert.Equal("settings.Test.Count.help", count.HelpKey);
        Assert.Equal("Test", count.Group);
    }

    [Fact]
    public void LeDefaut_EtLaValeurEnVigueur_ViennentDeLaProprieteEffective_QuandOnLaDonne()
    {
        var steps = Find(Source(), "Steps");

        Assert.Equal([1m, 2m], (List<object>)steps.Default);
        Assert.Equal([1m, 2m], (List<object>)steps.Read(new Options()));
        Assert.Equal([3m], (List<object>)steps.Read(new Options { Steps = [3m] }));
        Assert.Equal(1.5m, Find(Source(), "Delay").Default);
    }

    [Theory]
    [InlineData("Count", "7", true)]
    [InlineData("Count", "7.5", false)]
    [InlineData("Count", "0", false)]
    [InlineData("Count", "21", false)]
    [InlineData("Count", "\"7\"", false)]
    [InlineData("Ratio", "0.75", true)]
    [InlineData("Ratio", "2.5", false)]
    [InlineData("Enabled", "false", true)]
    [InlineData("Enabled", "1", false)]
    [InlineData("Delay", "0.25", true)]
    [InlineData("Delay", "0.05", false)]
    [InlineData("Steps", "[1, 2.5, 4]", true)]
    [InlineData("Steps", "[]", false)]
    [InlineData("Steps", "[1, 100]", false)]
    [InlineData("Steps", "3", false)]
    [InlineData("Weights", "[0, 3]", true)]
    [InlineData("Weights", "[-1]", false)]
    public void TryParse_AccepteOuRefuse(string name, string json, bool accepted)
    {
        var ok = Find(Source(), name).TryParse(Json(json), out _, out var problem);

        Assert.Equal(accepted, ok);
        Assert.Equal(accepted, problem is null);
    }

    [Fact]
    public void Write_ConstruitLeTypeAttendu_TableauListeEtDuree()
    {
        var source = Source();
        var options = new Options();

        Write(source, options, "Steps", "[1, 2.5]");
        Write(source, options, "Weights", "[4, 5]");
        Write(source, options, "Delay", "0.25");
        Write(source, options, "Ratio", "0.75");

        Assert.Equal([1m, 2.5m], options.Steps!);
        Assert.Equal([4, 5], options.Weights);
        Assert.Equal(TimeSpan.FromSeconds(0.25), options.Delay);
        Assert.Equal(0.75, options.Ratio);
    }

    private static void Write(IHotSettingsSource source, Options options, string name, string json)
    {
        var d = Find(source, name);
        Assert.True(d.TryParse(Json(json), out var parsed, out _));
        d.Write(options, parsed!);
    }

    [Fact]
    public void ToStored_UneDureeEstUnTexteQueLeBinderRelit_UneListeUnTableau()
    {
        var source = Source();
        d("Delay", "0.25", "00:00:00.2500000");
        Assert.Equal([1m, 2.5m], (List<object>)Stored(source, "Steps", "[1, 2.5]"));

        void d(string name, string json, string expected) => Assert.Equal(expected, Stored(source, name, json));
    }

    private static object Stored(IHotSettingsSource source, string name, string json)
    {
        var d = Find(source, name);
        d.TryParse(Json(json), out var parsed, out _);
        return d.ToStored(parsed!) is List<object> list ? list : d.ToStored(parsed!);
    }

    [Fact]
    public void NewProblems_NeRetientQueCeQueLaValeurAjoute()
    {
        var broken = new Options { Steps = [3m, 2m] };
        var source = Source(broken);
        var count = Find(source, "Count");
        var steps = Find(source, "Steps");
        count.TryParse(Json("6"), out var six, out _);
        steps.TryParse(Json("[1, 2]"), out var good, out _);
        steps.TryParse(Json("[2, 2]"), out var bad, out _);

        // Le défaut cassé en base ne bloque pas un autre réglage…
        Assert.Empty(source.NewProblems(count, six!));
        // …ni sa propre réparation. Sur des réglages sains, la même valeur cassée est refusée.
        Assert.Empty(source.NewProblems(steps, good!));
        Assert.Empty(source.NewProblems(steps, bad!));
        Assert.NotEmpty(Source().NewProblems(steps, bad!));
    }

    private sealed class NotSupported
    {
        [HotSetting]
        public string Name { get; set; } = "";
    }

    private sealed class NoObjectLists
    {
        [HotSetting]
        public List<string> Names { get; set; } = [];
    }

    [Fact]
    public void UneAnnotationSurUnTypeNonPrisEnCharge_EchoueDesLaDecouverte()
    {
        Assert.Throws<InvalidOperationException>(() => Build<NotSupported>());
        Assert.Throws<InvalidOperationException>(() => Build<NoObjectLists>());
    }

    private static void Build<T>() where T : class, new()
    {
        var services = new ServiceCollection();
        services.AddOptions<T>();
        services.AddHotSettings<T>("Test");
        _ = services.BuildServiceProvider().GetServices<IHotSettingsSource>().ToList();
    }
}
