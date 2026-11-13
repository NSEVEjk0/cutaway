"""Edit a clearly labeled teaser from the recorded browser playthrough."""
from pathlib import Path
import array
import json
import math
import subprocess
import wave

root = Path(__file__).resolve().parent.parent
reports = root / "reports"
release = root / "release"
release.mkdir(exist_ok=True)
data = json.loads((reports / "video-timeline.json").read_text())
assert data["engine"] == "browser prototype"
marks = {item["id"]: item["seconds"] for item in data["timeline"]}
clips = [
    (max(0, marks["play-start"] - 9), 2.5, "An escape room between takes"),
    (marks["bridge-kept"] - 1, 10, "Keep the bridge. Cut to the flood."),
    (marks["lamp-kept"] - 1, 5, "One prop survives every cut."),
    (marks["lamp-night-take"] - .5, 6, "Carry light into the night take."),
    (marks["reel-kept"] - 1, 7, "Keep the final reel."),
    (marks["reel-night-take"] - .5, 10, "Bring it through another cut."),
    (marks["ending"] - .5, 4.5, "Three scenes. One final cut."),
]
assert sum(length for _, length, _ in clips) == 45

# An original, low-volume procedural score; no downloaded soundtrack.
sample_rate = 44100
samples = array.array("h")
for index in range(45 * sample_rate):
    t = index / sample_rate
    ratio = 1 if t < 18 else 1.122462 if t < 32 else 1.189207
    fade = min(1, t / 1.5, (45 - t) / 2)
    signal = sum(math.sin(2 * math.pi * hz * ratio * t) * gain for hz, gain in [(65.406, .045), (98, .022), (130.813, .014), (196, .008)])
    bell = 0
    for onset in (2.5, 12.5, 17.5, 23.5, 30.5, 40.5):
        elapsed = t - onset
        if 0 <= elapsed < 2.5:
            bell += math.sin(2 * math.pi * 523.25 * elapsed) * .04 * min(1, elapsed / .01) * math.exp(-3 * elapsed)
    value = round((signal * fade + bell) * 32767)
    samples.extend((value, value))
score = reports / "teaser-score.wav"
with wave.open(str(score), "wb") as output:
    output.setnchannels(2)
    output.setsampwidth(2)
    output.setframerate(sample_rate)
    output.writeframes(samples.tobytes())

font = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
filters = []
for index, (start, length, caption) in enumerate(clips):
    filters.append(
        f"[0:v]trim=start={start:.3f}:duration={length},setpts=PTS-STARTPTS,"
        f"drawbox=x=0:y=1000:w=iw:h=80:color=0x122024@0.95:t=fill,"
        f"drawtext=fontfile={font}:text='{caption}':x=72:y=1021:fontsize=30:fontcolor=0xefe9da[v{index}]"
    )
filters.append("".join(f"[v{i}]" for i in range(len(clips))) + f"concat=n={len(clips)}:v=1:a=0[joined]")
filters.append(
    f"[joined]drawbox=x=1452:y=34:w=410:h=57:color=0x122024@0.94:t=fill,"
    f"drawtext=fontfile={font}:text='BROWSER PROTOTYPE':x=1476:y=52:fontsize=24:fontcolor=0xe7b66d[video]"
)
output_path = release / "cutaway-browser-teaser.mp4"
command = [
    "ffmpeg", "-hide_banner", "-loglevel", "warning", "-y",
    "-i", str(reports / data["source"]), "-i", str(score),
    "-filter_complex", ";".join(filters), "-map", "[video]", "-map", "1:a:0",
    "-t", "45", "-r", "25", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
    "-threads", "2", "-filter_complex_threads", "2", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(output_path),
]
subprocess.run(command, check=True)
print("Created a 45-second 1920×1080 browser-prototype teaser:", output_path.name)
print("This is a browser recording, not a qualifying Unreal gameplay video.")
