"""Vẽ icon app: tờ lịch có nút phát. Chạy lại khi muốn đổi icon (cần Pillow)."""
from pathlib import Path
from PIL import Image, ImageDraw
S = 1024
im = Image.new("RGBA", (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
d.rounded_rectangle((40, 40, 984, 984), 210, fill="#0f766e")
d.rounded_rectangle((200, 250, 824, 820), 90, fill="#ffffff")
d.rounded_rectangle((200, 250, 824, 440), 90, fill="#f97316"); d.rectangle((200, 350, 824, 420), fill="#f97316")
for x in (350, 674): d.rounded_rectangle((x - 34, 170, x + 34, 340), 34, fill="#ffffff", outline="#0f766e", width=14)
d.polygon([(430, 500), (430, 750), (640, 625)], fill="#0f766e")
here = Path(__file__).parent
im.resize((256, 256), Image.LANCZOS).save(here / "icon.ico", sizes=[(n, n) for n in (16, 20, 24, 32, 48, 64, 128, 256)])
im.resize((256, 256), Image.LANCZOS).save(here.parent / "public" / "icon.png")
