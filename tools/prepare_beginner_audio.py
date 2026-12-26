"""Build or check ASound's small, offline beginner sentence recordings.

Run with the project's .venv (numpy, soundfile with MP3 support, onnxruntime).
Node reads the same ES module as the app. No network or optional model downloads.
"""
import argparse
import io
import json
from pathlib import Path
import re
import subprocess
import sys

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "app/beginner-audio"
MODEL = ROOT / "models/kokoro-onnx"
VOICE = "af_heart"
SPEED = 0.87
SLOW_SPEED = 0.61
SLOW_RANGE = (1.25, 1.40)
SAMPLE_RATE = 24000


def sentences():
    data = subprocess.check_output([
        "node", "--input-type=module", "-e",
        "import { lessons } from './app/js/beginner-course.js';"
        "process.stdout.write(JSON.stringify(lessons));",
    ], cwd=ROOT)
    clips = {}
    for lesson in json.loads(data):
        slug = lesson["id"]
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug):
            raise ValueError(f"Invalid lesson ID: {slug}")
        for number, line in enumerate(lesson["lines"], 1):
            name = f"{slug}-{number}.mp3"
            if name in clips or not line["en"].strip():
                raise ValueError(f"Missing text or duplicate clip: {name}")
            clips[name] = line["en"]
    if not clips:
        raise ValueError("No sentences in beginner course")
    return clips


def encode(tts, text, speed):
    if speed == SPEED:
        pcm, rate = tts.create(text, voice=VOICE, speed=speed)
    else:
        # At low speeds Kokoro can double the initial consonant of a phrase.
        # Use one warm-up word in the same inference, then discard it in the
        # inter-sentence pause. Refuse uncertain boundaries instead of guessing.
        from kokoro_lite import phonemize
        pcm = tts.infer(phonemize("One.") + " " + phonemize(text), voice=VOICE, speed=speed)
        rate = SAMPLE_RATE
        active = np.flatnonzero(np.abs(pcm) > np.max(np.abs(pcm)) * 0.02)
        start = active[0]
        gaps = np.diff(active)
        candidates = np.flatnonzero((active[:-1] - start > rate * 0.40) &
                                    (active[:-1] - start < rate * 1.05) &
                                    (gaps >= rate * 0.10))
        if not len(candidates):
            raise ValueError(f"Unclear warm-up boundary for {text!r}")
        split = candidates[0]
        pcm = pcm[(active[split] + active[split + 1]) // 2:]
    if rate != SAMPLE_RATE or not len(pcm) or not np.isfinite(pcm).all():
        raise ValueError(f"Invalid Kokoro output for {text!r}")
    peak = float(np.abs(pcm).max())
    if peak < 0.03:
        raise ValueError(f"No speech for {text!r}")
    # Preserve soft consonants at both ends and give mobile audio a short lead-in.
    active = np.flatnonzero(np.abs(pcm) > peak * 0.006)
    start = max(0, active[0] - int(rate * 0.08))
    end = min(len(pcm), active[-1] + int(rate * 0.15))
    pcm = pcm[start:end]
    # Similar perceived level across short and long phrases, with MP3 headroom.
    rms = float(np.sqrt(np.mean(pcm ** 2)))
    pcm = pcm * min(0.80 / peak, 0.11 / rms)
    target = io.BytesIO()
    with sf.SoundFile(target, "w", samplerate=rate, channels=1, format="MP3",
                      compression_level=0.25) as output:
        output.title = text
        output.artist = "ASound"
        output.write(pcm)
    return target.getvalue()


def validate(name, text, data):
    with sf.SoundFile(io.BytesIO(data)) as audio:
        if (audio.format != "MP3" or audio.channels != 1 or audio.samplerate != SAMPLE_RATE
                or audio.title != text):
            raise ValueError(f"{name}: format or spoken sentence differs from course")
        pcm = audio.read(dtype="float32")
    seconds = len(pcm) / SAMPLE_RATE
    peak = float(np.max(np.abs(pcm), initial=0.0))
    if not 0.35 <= seconds <= 12 or not 0.1 <= peak < 1 or not np.isfinite(pcm).all():
        raise ValueError(f"{name}: duration {seconds:.2f}s, peak {peak:.3f}")
    if len(data) > 100_000:
        raise ValueError(f"{name}: unexpectedly large MP3")
    return seconds, peak


def slow_reading(tts, text, name, normal_duration):
    # Kokoro rounds individual phoneme lengths. Re-synthesize short outliers
    # at a nearby speed instead of stretching their audio in the browser.
    # Very short greetings have abrupt phoneme-duration changes at adjacent
    # speeds. Use the clean reading chosen during a listening check.
    speed = 0.62 if text == "Hello." else SLOW_SPEED
    target = sum(SLOW_RANGE) / 2
    low, high = 0.5, 0.8
    for _ in range(8):
        data = encode(tts, text, speed)
        ratio = validate(name, text, data)[0] / normal_duration
        if SLOW_RANGE[0] <= ratio <= SLOW_RANGE[1]:
            return data
        if ratio < target:
            high = speed
        else:
            low = speed
        estimate = speed * ratio / target
        speed = estimate if low < estimate < high else (low + high) / 2
    raise ValueError(f"{name}: check slow reading manually ({ratio:.2f}x)")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="Decode and verify existing MP3s only")
    mode.add_argument("--slow-only", action="store_true", help="Keep normal recordings and rebuild slow readings only")
    args = parser.parse_args()
    clips = sentences()
    if not args.check:
        sys.path.insert(0, str(ROOT))
        from kokoro_lite import KokoroLite
        tts = KokoroLite(str(MODEL / "kokoro-v1.0.onnx"), str(MODEL / "voices-v1.0.bin"), threads=4)
        DEST.mkdir(parents=True, exist_ok=True)
    total = 0
    results = []
    expected = set()
    ratios = []
    for name, text in clips.items():
        path = DEST / name
        slow = path.with_name(path.stem + "-slow.mp3")
        expected.update([name, slow.name])
        data = path.read_bytes() if args.check or args.slow_only else encode(tts, text, SPEED)
        normal = validate(name, text, data)
        slow_data = slow.read_bytes() if args.check else slow_reading(tts, text, slow.name, normal[0])
        slower = validate(slow.name, text, slow_data)
        ratio = slower[0] / normal[0]
        if not SLOW_RANGE[0] <= ratio <= SLOW_RANGE[1]:
            raise ValueError(f"{slow.name}: unexpected duration ratio {ratio:.3f}x")
        results.extend((normal, slower))
        ratios.append(ratio)
        if not args.check:
            if not args.slow_only:
                path.write_bytes(data)
            slow.write_bytes(slow_data)
        total += len(data) + len(slow_data)
    obsolete = {p.name for p in DEST.glob("*.mp3")} - expected
    if obsolete:
        raise ValueError(f"Review unused MP3s: {sorted(obsolete)}")
    durations, peaks = zip(*results)
    print(f"{len(expected)} clips, {total:,} bytes, {sum(durations):.1f}s total, "
          f"{min(durations):.2f}-{max(durations):.2f}s per clip, "
          f"slow/normal length {min(ratios):.3f}-{max(ratios):.3f}x, "
          f"decoded peak range {min(peaks):.3f}-{max(peaks):.3f}")


if __name__ == "__main__":
    main()
