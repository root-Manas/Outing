from pathlib import Path
import json
from PIL import Image, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
BRANDING_DIR = ROOT / "assets" / "branding"
ANDROID_RES = ROOT / "android" / "app" / "src" / "main" / "res"
IOS_APPICON_DIR = ROOT / "ios" / "Outing" / "Images.xcassets" / "AppIcon.appiconset"


def create_master_icon(size: int = 1024) -> Image.Image:
    black = (7, 7, 8, 255)
    white = (255, 255, 255, 255)
    orange = (255, 123, 0, 255)

    icon = Image.new("RGBA", (size, size), black)

    # Subtle glow for depth.
    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    g = ImageDraw.Draw(glow)
    g.ellipse(
        (int(size * 0.22), int(size * 0.1), int(size * 0.95), int(size * 0.82)),
        fill=(255, 123, 0, 58),
    )
    glow = glow.filter(ImageFilter.GaussianBlur(radius=size * 0.08))
    icon = Image.alpha_composite(icon, glow)

    draw = ImageDraw.Draw(icon)

    # Rounded plate.
    inset = int(size * 0.075)
    plate_box = (inset, inset, size - inset, size - inset)
    radius = int(size * 0.23)
    draw.rounded_rectangle(
        plate_box,
        radius=radius,
        fill=(6, 6, 7, 255),
        outline=(255, 255, 255, 28),
        width=max(2, size // 320),
    )

    # Main O ring.
    outer = (
        int(size * 0.2),
        int(size * 0.18),
        int(size * 0.8),
        int(size * 0.78),
    )
    inner = (
        int(size * 0.33),
        int(size * 0.31),
        int(size * 0.67),
        int(size * 0.65),
    )
    draw.ellipse(outer, fill=white)
    draw.ellipse(inner, fill=(6, 6, 7, 255))

    # Orange dynamic cut/arc to avoid generic O and give modern-brand feel.
    draw.pieslice(outer, start=312, end=52, fill=orange)
    draw.pieslice(inner, start=312, end=52, fill=(6, 6, 7, 255))

    # Minimal baseline accent.
    bar_h = int(size * 0.055)
    bar_w = int(size * 0.28)
    bar_x = (size - bar_w) // 2
    bar_y = int(size * 0.81)
    draw.rounded_rectangle(
        (bar_x, bar_y, bar_x + bar_w, bar_y + bar_h),
        radius=bar_h // 2,
        fill=white,
    )

    return icon


def ensure_dirs() -> None:
    BRANDING_DIR.mkdir(parents=True, exist_ok=True)
    IOS_APPICON_DIR.mkdir(parents=True, exist_ok=True)


def write_android_icons(master: Image.Image) -> None:
    android_sizes = {
        "mipmap-mdpi": 48,
        "mipmap-hdpi": 72,
        "mipmap-xhdpi": 96,
        "mipmap-xxhdpi": 144,
        "mipmap-xxxhdpi": 192,
    }

    for folder, px in android_sizes.items():
        target_dir = ANDROID_RES / folder
        target_dir.mkdir(parents=True, exist_ok=True)
        square = master.resize((px, px), Image.Resampling.LANCZOS)
        square.save(target_dir / "ic_launcher.png")

        circle_mask = Image.new("L", (px, px), 0)
        ImageDraw.Draw(circle_mask).ellipse((0, 0, px, px), fill=255)
        rounded = Image.new("RGBA", (px, px), (0, 0, 0, 0))
        rounded.paste(square, (0, 0), circle_mask)
        rounded.save(target_dir / "ic_launcher_round.png")


def write_ios_icons(master: Image.Image) -> None:
    icon_specs = [
        ("iphone", "20x20", "2x", 40),
        ("iphone", "20x20", "3x", 60),
        ("iphone", "29x29", "2x", 58),
        ("iphone", "29x29", "3x", 87),
        ("iphone", "40x40", "2x", 80),
        ("iphone", "40x40", "3x", 120),
        ("iphone", "60x60", "2x", 120),
        ("iphone", "60x60", "3x", 180),
        ("ipad", "20x20", "1x", 20),
        ("ipad", "20x20", "2x", 40),
        ("ipad", "29x29", "1x", 29),
        ("ipad", "29x29", "2x", 58),
        ("ipad", "40x40", "1x", 40),
        ("ipad", "40x40", "2x", 80),
        ("ipad", "76x76", "1x", 76),
        ("ipad", "76x76", "2x", 152),
        ("ipad", "83.5x83.5", "2x", 167),
        ("ios-marketing", "1024x1024", "1x", 1024),
    ]

    images = []
    for idiom, size_label, scale, px in icon_specs:
        filename = f"Icon-App-{size_label}@{scale}.png"
        resized = master.resize((px, px), Image.Resampling.LANCZOS)
        resized.save(IOS_APPICON_DIR / filename)
        images.append(
            {
                "idiom": idiom,
                "size": size_label,
                "scale": scale,
                "filename": filename,
            }
        )

    contents = {"images": images, "info": {"version": 1, "author": "xcode"}}
    (IOS_APPICON_DIR / "Contents.json").write_text(
        json.dumps(contents, indent=2) + "\n", encoding="utf-8"
    )


def main() -> None:
    ensure_dirs()
    master = create_master_icon(1024)
    master.save(BRANDING_DIR / "outing_app_icon_master_1024.png")
    write_android_icons(master)
    write_ios_icons(master)
    print("Generated Android + iOS app icons.")


if __name__ == "__main__":
    main()


