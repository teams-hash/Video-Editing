"""Word-level transcript with faster-whisper. Prints one JSON object per line so the panel can show it live."""
import json, sys, os
def out(**k): print(json.dumps(k, ensure_ascii=False), flush=True)
wav, dst, model, lang, models_dir, threads = sys.argv[1:7]
sys.stdout.reconfigure(encoding="utf-8")
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
from faster_whisper import WhisperModel
device, ctype = "cpu", "int8"
try:
    import ctranslate2
    if ctranslate2.get_cuda_device_count() > 0: device, ctype = "cuda", "float16"
except Exception: pass
def load(dev, ct):
    try: return WhisperModel(model, device=dev, compute_type=ct, cpu_threads=int(threads), local_files_only=True)
    except Exception: return WhisperModel(model, device=dev, compute_type=ct, cpu_threads=int(threads), download_root=models_dir)
out(status="loading", model=model, device=device)
try: m = load(device, ctype)
except Exception:
    if device == "cpu": raise
    device = "cpu"; m = load("cpu", "int8")
if wav == "--check": out(ok=True, device=device); sys.exit()
# verbatim prompt keeps ums and false starts in the transcript, so they can be cut
import numpy as np
audio = np.fromfile(wav, dtype=np.int16).astype(np.float32) / 32768.0  # 16 kHz mono, already decoded by FFmpeg
segs, info = m.transcribe(audio, language=None if lang == "auto" else lang, word_timestamps=True, condition_on_previous_text=False,
                          initial_prompt="Um, uh, so, like, verbatim transcript with every filler word." if lang in ("en",) else None)
words = []
for s in segs:
    for w in s.words or []:
        t = w.word.strip()
        if t: words.append(dict(i=len(words), w=t, s=round(w.start, 3), e=round(max(w.end, w.start + 0.02), 3), p=round(w.probability, 3)))
    out(progress=min(1, s.end / max(info.duration, .01)), text=s.text.strip(), t=round(s.start, 2))
json.dump(words, open(dst, "w", encoding="utf-8"), ensure_ascii=False)
out(done=True, words=len(words), language=info.language, device=device)
