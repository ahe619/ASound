# Beginner course audio

The 72 English sentences each have two synthesized readings in
`app/beginner-audio/`, for a total of 144 MP3s. For example,
`greetings-1.mp3` is the first sentence of the greetings lesson and
`greetings-1-slow.mp3` is the slow reading. Both play at the native 1×
media rate to avoid browser speed-control issues. Each track title stores
the English sentence for verification. No voice model is needed for playback.

## Rebuild and verify

Use Node.js and the project's Python environment with NumPy, ONNX Runtime
and SoundFile (with MP3 support). From the repository root on Windows:

```powershell
.venv\Scripts\python.exe tools/prepare_beginner_audio.py --slow-only
.venv\Scripts\python.exe tools/prepare_beginner_audio.py --check
```

The first command regenerates only slow readings, preserving the original
MP3s. Omit `--slow-only` to regenerate both readings from
`app/js/beginner-course.js` using local weights. The second command
decodes existing files without loading the model or writing audio. It
checks the text, file coverage, duration, slow-to-normal duration ratio,
peak, size, channel count and sample rate, and reports the total payload.
These checks do not assess pronunciation.

## Sources

The audio was synthesized locally using ASound's `kokoro_lite.py` with
[Kokoro-82M v1.0](https://huggingface.co/hexgrad/Kokoro-82M)
([Apache 2.0 model notice](../app/kokoro/KOKORO-MODEL-LICENSE.txt)),
the `af_heart` American English voice and ASound's
[Misaki](https://github.com/hexgrad/misaki)-derived US English lexicon
(Apache 2.0, copyright hexgrad). The generator trims leading and trailing
silence, levels each phrase with peak headroom, and encodes 24 kHz mono MP3.
Normal readings use a synthesis speed of 0.87. Slow readings start at 0.61,
except for the short greeting “Hello.” which uses 0.62 after a listening check.
To avoid doubling the first consonant at slow speeds, each slow synthesis
starts with a separate warm-up word. The generator cuts it out in the pause
before the actual sentence and rejects clips without a clear pause.
If the decoded clip falls outside 1.25–1.40 times the original duration,
the generator adjusts the synthesis speed and tries again.

Local generation inputs in `models/kokoro-onnx/`, from the
[Kokoro ONNX v1.0 release](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0):

| File | SHA-256 |
| --- | --- |
| `kokoro-v1.0.onnx` | `7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5` |
| `voices-v1.0.bin` | `bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d` |

Only the MP3s are part of the beginner audio directory. No generation model,
encoder binary or voice vectors are packed into that directory.
