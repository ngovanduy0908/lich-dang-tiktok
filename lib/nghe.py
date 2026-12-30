"""Bộ nghe chạy nền: nhận mỗi dòng một JSON {id, file}, trả mỗi dòng một JSON {id, segments|error}.
Chạy hoàn toàn trên máy, không tải gì từ mạng."""
import json, os, subprocess, sys
os.environ["HF_HUB_OFFLINE"] = "1"
sys.stdin.reconfigure(encoding="utf-8")
sys.stdout.reconfigure(encoding="utf-8")

def reply(o):
    print(json.dumps(o, ensure_ascii=False), flush=True)

try:
    import numpy as np
    from faster_whisper import WhisperModel
except ImportError:
    reply({"fatal": "Máy chưa cài faster-whisper"}); sys.exit(1)

def audio(f):
    # Tách tiếng bằng ffmpeg vì bản PyAV trên máy không khớp với faster-whisper.
    has = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", f], capture_output=True, check=True, stdin=subprocess.DEVNULL).stdout.strip()
    if not has: return np.zeros(0, np.float32)
    return np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True, check=True, stdin=subprocess.DEVNULL).stdout, np.float32)

def load():
    # Chạy bằng CPU: chậm hơn card đồ họa nhưng không phụ thuộc thư viện CUDA, thứ hay thiếu và làm bộ nghe treo.
    err = None
    for name in ("large-v3-turbo", "small", "base"):
        try: return WhisperModel(name, device="cpu", compute_type="int8", cpu_threads=max(2, (os.cpu_count() or 4) // 2), local_files_only=True)
        except Exception as e: err = e
    raise err

try: model = load()
except Exception as e:
    reply({"fatal": f"Không mở được bộ nghe: {e}"}); sys.exit(1)
reply({"ready": True})
for line in iter(sys.stdin.readline, ""):
    job = json.loads(line)
    try:
        a = audio(job["file"]); segs = []
        if len(a):
            segs = [{"t": s.start, "text": s.text.strip(), "ns": s.no_speech_prob, "lp": s.avg_logprob} for s in
                    model.transcribe(a, language="vi", vad_filter=True, condition_on_previous_text=False)[0]]
        reply({"id": job["id"], "segments": segs})
    except Exception as e:
        reply({"id": job["id"], "error": str(e)[:300]})
