"""Makes the smaller copies of the day pictures, so each screen downloads one
about as big as the box it shows in (see src/dayPictures.ts).

Run it by hand from client/ after changing a picture in
public/sentenceimages/, then commit what it writes (dayPictures.test.ts fails
if you forget). It needs Python 3 with Pillow (pip install pillow), so it is
not part of the build or CI:

    python3 scripts/day-pictures.py

For each day in backend/public/tellList.ts it writes into src/dayPictures/:
  day15-<print>-480.webp  the copies, 480 and 840 wide, named with their
  day15-<print>-840.webp  original's fingerprint, so old ones never pass for new
  sources.json            each original's address, fingerprint and size
"""
import hashlib
import io
import json
import re
from pathlib import Path

from PIL import Image, ImageOps

CLIENT = Path(__file__).resolve().parent.parent
OUT = CLIENT / "src" / "dayPictures"
WIDTHS = [480, 840]

tells = (CLIENT.parent / "backend" / "public" / "tellList.ts").read_text(encoding="utf-8")
days = re.findall(r'^    id: "([^"]+)",$.*?^    image: "([^"]+)",$', tells, re.M | re.S)
if len(days) != len(re.findall(r"^    key: ", tells, re.M)):
    raise SystemExit("Couldn't read every Tell in tellList.ts")

OUT.mkdir(exist_ok=True)
for old in OUT.glob("*.webp"):
    old.unlink()

sources = {}
for day, image in days:
    original = (CLIENT / "public" / image.lstrip("/")).read_bytes()
    picture = ImageOps.exif_transpose(Image.open(io.BytesIO(original))).convert("RGB")
    sources[day] = {
        "image": image,
        "print": hashlib.sha256(original).hexdigest()[:8],
        "width": picture.width,
        "height": picture.height,
        "copies": [],
    }
    for width in WIDTHS:
        if width >= picture.width:
            continue  # never enlarged
        copy = io.BytesIO()
        height = round(picture.height * width / picture.width)
        picture.resize((width, height), Image.LANCZOS).save(copy, "WEBP", quality=75, method=6)
        if copy.tell() >= len(original):
            continue  # it would save nothing
        (OUT / f"{day}-{sources[day]['print']}-{width}.webp").write_bytes(copy.getvalue())
        sources[day]["copies"].append(width)

(OUT / "sources.json").write_text(json.dumps(sources, indent=2) + "\n", encoding="utf-8")
print(f"Wrote the copies of {len(sources)} pictures")
