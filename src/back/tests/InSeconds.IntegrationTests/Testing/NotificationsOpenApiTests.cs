namespace InSeconds.IntegrationTests.Testing;

/// <summary>Document OpenAPI du module Notifications : servi par l'hôte de test seulement, pour générer le client NSwag du front.</summary>
public class NotificationsOpenApiTests(PostgresFixture postgres) : OpenApiDocumentTests(postgres, "notifications")
{
    [Fact]
    public async Task L_hote_de_test_sert_le_document_du_module_Notifications()
    {
        var document = await ReadDocumentAsync();

        Assert.Equal(["deleteNotificationSubscription", "getAdminNotificationRuns", "getAdminNotificationSubscribers", "getNotificationSettings", "previewNotificationRelaunch", "relaunchNotificationPass", "reportNotificationPrompt", "resetAdminNotificationSubscriptions", "saveNotificationSubscription", "sendAdminTestNotification"], OperationIds(document).Order(StringComparer.Ordinal));
    }
}
