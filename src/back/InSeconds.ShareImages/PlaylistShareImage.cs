using SkiaSharp;

namespace InSeconds.ShareImages;

/// <summary>
/// L'image de l'aperçu d'un défi sur playlist : la pochette de la playlist dans le cadre du jeu, avec la pastille « ? ». Petite et carrée, la même taille que
/// les images fixes du front (<c>public/share/</c>), pour que les messageries la gardent en vignette.
/// </summary>
public static class PlaylistShareImage
{
    /// <summary>Le côté de l'image rendue, en pixels : celui de <c>playlist-frame.png</c>.</summary>
    public const int Size = 280;

    public const string ContentType = "image/jpeg";

    /// <summary>Au-delà, la pochette n'est pas décodée : quelques octets peuvent annoncer une image immense.</summary>
    public const int MaxCoverSide = 2000;

    private const int Quality = 88;

    // Le trou du cadre, un pixel plus large que lui : son bord intérieur est lissé.
    private static readonly SKRect Hole = new(32, 46, 234, 248);

    private static readonly Lazy<SKImage> Frame = new(LoadFrame);

    /// <summary>L'image, en JPEG ; <c>null</c> si la pochette n'est pas une image lisible.</summary>
    public static byte[]? Compose(byte[] cover)
    {
        using var data = SKData.CreateCopy(cover);
        using var codec = SKCodec.Create(data);
        if (codec is null || codec.Info.Width is < 1 or > MaxCoverSide || codec.Info.Height is < 1 or > MaxCoverSide)
            return null;
        using var bitmap = SKBitmap.Decode(codec);
        if (bitmap is null)
            return null;

        using var image = SKImage.FromBitmap(bitmap);
        using var surface = SKSurface.Create(new SKImageInfo(Size, Size, SKColorType.Rgba8888, SKAlphaType.Premul));
        surface.Canvas.Clear(SKColors.Black);
        surface.Canvas.DrawImage(image, CenterSquare(image.Width, image.Height), Hole, new SKSamplingOptions(SKFilterMode.Linear, SKMipmapMode.Linear));
        surface.Canvas.DrawImage(Frame.Value, 0, 0, SKSamplingOptions.Default);
        using var result = surface.Snapshot();
        using var encoded = result.Encode(SKEncodedImageFormat.Jpeg, Quality);
        return encoded.ToArray();
    }

    /// <summary>Le carré central d'une pochette qui ne serait pas carrée : jamais déformée.</summary>
    private static SKRect CenterSquare(int width, int height)
    {
        var side = Math.Min(width, height);
        return SKRect.Create((width - side) / 2f, (height - side) / 2f, side, side);
    }

    private static SKImage LoadFrame()
    {
        using var stream = typeof(PlaylistShareImage).Assembly.GetManifestResourceStream("playlist-frame.png")!;
        using var data = SKData.Create(stream);
        return SKImage.FromEncodedData(data);
    }
}
