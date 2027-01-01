#!/usr/bin/env python3
"""
Clean-room MIT Whisper ASR bridge for ai-talking-head-studio rough-cut Stage 0.
- Safely probes faster-whisper in a subprocess (prevents ctranslate2 segfaults from crashing host)
- Cleanly falls back to openai-whisper without requiring ~/.cache/whisper/*.pt when faster-whisper succeeds
- Supports:
    words      --audio <file> --out <json> --model <name> --language zh --prompt <hint>
    batch-text --manifest <json> --out <json> --model <name> --language zh --prompt <hint>
"""
import argparse
import json
import os
import subprocess
import sys
from pathlib import Path


def probe_faster_whisper(model: str, device: str, compute: str, download_root: str | None) -> bool:
    code = (
        "from faster_whisper import WhisperModel; "
        f"WhisperModel({model!r}, device={device!r}, compute_type={compute!r}, "
        f"download_root={download_root!r})"
    )
    res = subprocess.run([sys.executable, "-c", code], capture_output=True)
    return res.returncode == 0


def load_audio_16k(audio_path: str):
    import numpy as np

    cmd = [
        "ffmpeg",
        "-nostdin",
        "-threads",
        "0",
        "-i",
        audio_path,
        "-f",
        "s16le",
        "-ac",
        "1",
        "-acodec",
        "pcm_s16le",
        "-ar",
        "16000",
        "-",
    ]
    res = subprocess.run(cmd, capture_output=True)
    if res.returncode != 0:
        err = res.stderr.decode("utf-8", errors="replace").strip()
        raise RuntimeError(f"ffmpeg failed to decode audio ({audio_path}): {err}")
    return np.frombuffer(res.stdout, np.int16).flatten().astype(np.float32) / 32768.0


def load_asr_backend(model: str):
    model_dir = os.environ.get("STUDIO_WHISPER_DIR") or None
    candidates = (("cpu", "int8"),) if sys.platform == "darwin" else (("cuda", "float16"), ("cpu", "int8"))
    for device, compute in candidates:
        try:
            if probe_faster_whisper(model, device, compute, model_dir):
                from faster_whisper import WhisperModel

                print(f"[whisper] using faster-whisper {model} ({device}/{compute})", file=sys.stderr)
                return ("faster-whisper", WhisperModel(model, device=device, compute_type=compute, download_root=model_dir))
        except Exception:
            continue

    import torch
    import whisper

    use_cuda = torch.cuda.is_available()
    device = "cuda" if use_cuda else "cpu"
    print(f"[whisper] using openai-whisper {model} ({device})", file=sys.stderr)
    loaded = whisper.load_model(model, device=device, download_root=model_dir)
    return ("openai-whisper", (loaded, use_cuda))


def transcribe_words(backend_name: str, backend_obj, audio_path: str, language: str, prompt: str):
    audio_arr = load_audio_16k(audio_path)
    if backend_name == "faster-whisper":
        segs, _ = backend_obj.transcribe(
            audio_arr,
            language=language,
            word_timestamps=True,
            initial_prompt=prompt,
            condition_on_previous_text=False,
            temperature=0,
            vad_filter=False,
        )
        words = []
        for seg in segs:
            for w in getattr(seg, "words", None) or []:
                txt = (w.word or "").strip()
                if txt:
                    words.append({"word": txt, "startSec": round(float(w.start), 3), "endSec": round(float(w.end), 3)})
        return words

    model_obj, use_cuda = backend_obj
    res = model_obj.transcribe(
        audio_arr,
        language=language,
        word_timestamps=True,
        initial_prompt=prompt,
        condition_on_previous_text=False,
        temperature=0,
        fp16=use_cuda,
    )
    words = []
    for seg in res.get("segments", []):
        for w in seg.get("words", []) or []:
            txt = str(w.get("word", "")).strip()
            if txt:
                words.append(
                    {
                        "word": txt,
                        "startSec": round(float(w["start"]), 3),
                        "endSec": round(float(w["end"]), 3),
                    }
                )
    return words


def transcribe_text(backend_name: str, backend_obj, audio_path: str, language: str, prompt: str) -> str:
    audio_arr = load_audio_16k(audio_path)
    if backend_name == "faster-whisper":
        segs, _ = backend_obj.transcribe(
            audio_arr,
            language=language,
            word_timestamps=False,
            initial_prompt=prompt,
            condition_on_previous_text=False,
            temperature=0,
            vad_filter=False,
        )
        return "".join(s.text for s in segs).strip()

    model_obj, use_cuda = backend_obj
    res = model_obj.transcribe(
        audio_arr,
        language=language,
        word_timestamps=False,
        initial_prompt=prompt,
        condition_on_previous_text=False,
        temperature=0,
        fp16=use_cuda,
    )
    return str(res.get("text", "")).strip()


def main():
    ap = argparse.ArgumentParser()
    sp = ap.add_subparsers(dest="cmd", required=True)

    p_words = sp.add_parser("words")
    p_words.add_argument("--audio", required=True)
    p_words.add_argument("--out", required=True)
    p_words.add_argument("--model", default="large-v3-turbo")
    p_words.add_argument("--language", default="zh")
    p_words.add_argument("--prompt", default="")

    p_batch = sp.add_parser("batch-text")
    p_batch.add_argument("--manifest", required=True)
    p_batch.add_argument("--out", required=True)
    p_batch.add_argument("--model", default="large-v3-turbo")
    p_batch.add_argument("--language", default="zh")
    p_batch.add_argument("--prompt", default="")

    args = ap.parse_args()
    backend_name, backend_obj = load_asr_backend(args.model)

    if args.cmd == "words":
        words = transcribe_words(backend_name, backend_obj, args.audio, args.language, args.prompt)
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(
            json.dumps({"backend": backend_name, "model": args.model, "words": words}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        return

    manifest = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
    results = {}
    for item in manifest:
        results[item["id"]] = transcribe_text(backend_name, backend_obj, item["wavPath"], args.language, args.prompt)
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
