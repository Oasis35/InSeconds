using InSeconds.ShareImages;
using SkiaSharp;

namespace InSeconds.UnitTests.ShareImages;

public class PlaylistShareImageTests
{
    private static byte[] Cover(int width, int height, SKColor color)
    {
        using var bitmap = new SKBitmap(width, height);
        bitmap.Erase(color);
        using var data = bitmap.Encode(SKEncodedImageFormat.Png, 100);
        return data.ToArray();
    }

    private static void AssertNear(SKColor expected, SKColor actual)
    {
        Assert.InRange(actual.Red, Math.Max(0, expected.Red - 12), Math.Min(255, expected.Red + 12));
        Assert.InRange(actual.Green, Math.Max(0, expected.Green - 12), Math.Min(255, expected.Green + 12));
        Assert.InRange(actual.Blue, Math.Max(0, expected.Blue - 12), Math.Min(255, expected.Blue + 12));
    }

    [Theory]
    [InlineData(250, 250)]
    [InlineData(400, 200)]
    public void Compose_LaPochetteRemplitLeCadre_LeDecorResteAutour(int width, int height)
    {
        using var image = SKBitmap.Decode(PlaylistShareImage.Compose(Cover(width, height, new SKColor(200, 40, 40))));

        Assert.Equal((PlaylistShareImage.Size, PlaylistShareImage.Size), (image.Width, image.Height));
        // Au centre et près des bords du cadre : la pochette. Dans le coin : le fond du jeu.
        foreach (var (x, y) in new[] { (133, 147), (44, 147), (133, 234), (60, 60) })
            AssertNear(new SKColor(200, 40, 40), image.GetPixel(x, y));
        AssertNear(new SKColor(11, 8, 30), image.GetPixel(4, 274));
    }

    [Fact]
    public void Compose_PasUneImage_OuTropGrande_Rien()
    {
        Assert.Null(PlaylistShareImage.Compose([]));
        Assert.Null(PlaylistShareImage.Compose("<html>"u8.ToArray()));
        Assert.Null(PlaylistShareImage.Compose(Cover(PlaylistShareImage.MaxCoverSide + 1, 1, SKColors.Red)));
    }
}
