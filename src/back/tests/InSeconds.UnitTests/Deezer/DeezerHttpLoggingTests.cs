using System.Collections.Concurrent;
using InSeconds.Deezer;
using InSeconds.UnitTests.Support;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace InSeconds.UnitTests.Deezer;

/// <summary>Piège 36 : le journal HTTP de la plateforme écrit l'adresse complète de chaque appel (donc le texte d'une recherche) : le client Deezer ne l'a plus, quel que soit le niveau.</summary>
public class DeezerHttpLoggingTests
{
    [Fact]
    public async Task Piege36_ClientDeezer_AucunJournalHttpDeLaPlateforme_MemeAuNiveauTrace()
    {
        var categories = new ConcurrentBag<string>();
        var services = new ServiceCollection().AddLogging(logging => logging.SetMinimumLevel(LogLevel.Trace).AddProvider(new CategoryProvider(categories)));
        services.AddDeezer(new ConfigurationBuilder().Build());
        services.ReplaceDeezerHttpHandler(_ => new StubHttpHandler((_, _) =>
            Task.FromResult(new HttpResponseMessage(System.Net.HttpStatusCode.OK) { Content = new StringContent("""{"data":[]}""") })));
        await using var provider = services.BuildServiceProvider();

        await provider.GetRequiredService<DeezerClient>().GetPreviewAsync(1, TestContext.Current.CancellationToken);

        Assert.DoesNotContain(categories, c => c.StartsWith("System.Net.Http.HttpClient", StringComparison.Ordinal));
    }

    private sealed class CategoryProvider(ConcurrentBag<string> categories) : ILoggerProvider
    {
        public ILogger CreateLogger(string categoryName) => new Sink(categories, categoryName);

        public void Dispose()
        {
        }

        private sealed class Sink(ConcurrentBag<string> categories, string category) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

            public bool IsEnabled(LogLevel logLevel) => true;

            public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
                categories.Add(category);
        }
    }
}
