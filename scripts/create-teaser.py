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
build = json.loads((root / "dist/build.json").read_text())
phase_data = {phase: json.loads((reports / ("video-timeline-" + phase + ".json")).read_text()) for phase in ("cinema", "ward", "tower", "recovery")}
marks = {}
for phase, data in phase_data.items():
    assert data["engine"] == "browser prototype"
    assert data["gameSha256"] == build["game"]["sha256"], "Record this browser build before making its teaser"
    marks[phase] = {item["id"]: item["seconds"] for item in data["timeline"]}
clips = [
    ("cinema", max(0, marks["cinema"]["play-start"] - .3), 4, "Find the clues. Finish the film."),
    ("cinema", max(0, marks["cinema"]["bridge-kept"] - .3), 7, "One prop survives every cut."),
    ("ward", max(0, marks["ward"]["ward-start"] + .3), 5, "The Sunken Ward: stay low. Listen."),
    ("ward", max(0, marks["ward"]["lamp-kept"] - .3), 6, "Carry the light into another take."),
    ("tower", max(0, marks["tower"]["carrier-platform"] - .3), 5, "Dead Air: collect the lost signals."),
    ("tower", max(0, marks["tower"]["reel-kept"] - .3), 6, "Keep the final reel through the cuts."),
    ("recovery", max(0, marks["recovery"]["caught"] - 4), 4, "The Cutter is listening."),
    ("tower", max(0, marks["tower"]["transmitter"] - .3), 4, "Restore the final transmission."),
    ("tower", max(0, marks["tower"]["ending"] - .3), 4, "Three haunted places. One last take."),
]
assert sum(length for _, _, length, _ in clips) == 45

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
segments = []
for index, (phase, start, length, caption) in enumerate(clips):
    caption_file = reports / ("teaser-caption-" + str(index) + ".txt")
    caption_file.write_text(caption)
    segment = reports / ("teaser-segment-" + str(index) + ".mp4")
    # Encode short clips separately so late timestamps in multiple long source
    # recordings cannot make the filter graph buffer entire recordings.
    filters = (
        "scale=1920:1080,setsar=1,"
        "drawbox=x=0:y=1000:w=iw:h=80:color=0x122024@0.95:t=fill,"
        f"drawtext=fontfile={font}:textfile={caption_file}:x=72:y=1021:fontsize=30:fontcolor=0xefe9da,"
        "drawbox=x=1452:y=34:w=410:h=57:color=0x122024@0.94:t=fill,"
        f"drawtext=fontfile={font}:text='BROWSER PROTOTYPE':x=1476:y=52:fontsize=24:fontcolor=0xe7b66d"
    )
    subprocess.run([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-threads", "2",
        "-ss", f"{start:.3f}", "-i", str(reports / phase_data[phase]["source"]),
        "-t", str(length), "-vf", filters, "-an", "-r", "25", "-c:v", "libx264",
        "-preset", "veryfast", "-crf", "23", "-threads", "2", "-filter_threads", "2",
        "-pix_fmt", "yuv420p", str(segment)
    ], check=True)
    segments.append(segment)
    print("Rendered teaser clip", index + 1, "of", len(clips), flush=True)
concat_file = reports / "teaser-concat.txt"
concat_file.write_text("".join("file '" + str(segment) + "'\n" for segment in segments))
output_path = release / "cutaway-browser-teaser.mp4"
subprocess.run([
    "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0",
    "-i", str(concat_file), "-i", str(score), "-map", "0:v:0", "-map", "1:a:0", "-t", "45",
    "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(output_path)
], check=True)
print("Created a 45-second 1920×1080 browser-prototype teaser:", output_path.name)
print("This is a browser recording, not a qualifying Unreal gameplay video.")
