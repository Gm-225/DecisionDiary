from PIL import Image, ImageDraw, ImageFont
import math, os

def create_icon(size):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    cx, cy = size // 2, size // 2
    r = size // 2 - 2
    for y in range(size):
        for x in range(size):
            dx, dy = x - cx, y - cy
            dist = math.sqrt(dx*dx + dy*dy)
            if dist <= r:
                t = dist / r
                ri = int(99 - t * 30)
                gi = int(102 - t * 40)
                bi = int(241 - t * 20)
                alpha = 255
                if dist > r - 1.5:
                    alpha = int(255 * max(0, (r - dist) / 1.5))
                img.putpixel((x, y), (ri, gi, bi, alpha))
    font_size = int(size * 0.52)
    font = None
    for fpath in [r"C:\Windows\Fonts\arialbd.ttf", r"C:\Windows\Fonts\arial.ttf", r"C:\Windows\Fonts\segoeui.ttf"]:
        if os.path.exists(fpath):
            try:
                font = ImageFont.truetype(fpath, font_size)
                break
            except:
                pass
    if font is None:
        font = ImageFont.load_default()
    text = "D"
    bbox = draw.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    tx = (size - tw) // 2 - bbox[0]
    ty = (size - th) // 2 - bbox[1] - int(size * 0.02)
    draw.text((tx, ty), text, fill=(255, 255, 255, 255), font=font)
    return img

sizes = [16, 32, 48, 64, 128, 256]
imgs = [create_icon(s) for s in sizes]
build_dir = r"D:\27296\Desktop\DecisionDiary\build"
imgs[-1].save(os.path.join(build_dir, "icon.ico"), format="ICO", sizes=[(s, s) for s in sizes], append_images=imgs[:-1])
imgs[-1].save(os.path.join(build_dir, "icon.png"), format="PNG")
print("Icon generated successfully")
