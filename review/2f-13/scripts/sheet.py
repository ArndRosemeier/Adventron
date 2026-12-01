import sys
from PIL import Image, ImageDraw
# sheet.py out.png cols width files...
out, cols, w = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
fs = sys.argv[4:]
h = w * 9 // 16
rows = (len(fs) + cols - 1) // cols
sheet = Image.new('RGB', (w * cols, h * rows))
d = ImageDraw.Draw(sheet)
for i, f in enumerate(fs):
    x, y = (i % cols) * w, (i // cols) * h
    sheet.paste(Image.open(f).convert('RGB').resize((w, h)), (x, y))
    d.text((x + 4, y + h - 14), f.replace('\\', '/').split('/')[-1], fill=(255, 255, 0))
sheet.save(out)
