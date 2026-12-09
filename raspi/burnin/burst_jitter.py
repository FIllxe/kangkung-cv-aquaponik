"""Rekam burst frame webcam statis untuk uji jitter sudut (Bab 4).
python burst_jitter.py --n 150 --fps 2  -> ~/kangkung_pi/burst/<YYYYmmddTHHMM>/f_000.jpg
"""
import argparse, json, time
from datetime import datetime
from pathlib import Path
import cv2

ap = argparse.ArgumentParser()
ap.add_argument("--n", type=int, default=150)
ap.add_argument("--fps", type=float, default=2.0)
a = ap.parse_args()
cfg = json.load(open(Path.home() / "kangkung_pi/config.json"))
out = Path.home() / "kangkung_pi/burst" / datetime.now().strftime("%Y%m%dT%H%M")
out.mkdir(parents=True, exist_ok=True)
cap = cv2.VideoCapture(cfg.get("video_source", 0), cv2.CAP_V4L2)
cap.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*"MJPG"))
cap.set(cv2.CAP_PROP_FRAME_WIDTH, cfg.get("usb_width", 1920))
cap.set(cv2.CAP_PROP_FRAME_HEIGHT, cfg.get("usb_height", 1080))
rot = {90: cv2.ROTATE_90_CLOCKWISE, 180: cv2.ROTATE_180,
       270: cv2.ROTATE_90_COUNTERCLOCKWISE}.get(int(cfg.get("camera_rotate", 0)))
t_end = time.time() + 3                      # pemanasan auto-exposure
while time.time() < t_end:
    cap.read()
n = 0
for i in range(a.n):
    t0 = time.time()
    ok, fr = cap.read()
    if ok:
        if rot is not None:
            fr = cv2.rotate(fr, rot)
        cv2.imwrite(str(out / f"f_{i:03d}.jpg"), fr, [cv2.IMWRITE_JPEG_QUALITY, 90])
        n += 1
    time.sleep(max(0, 1 / a.fps - (time.time() - t0)))
cap.release()
print(f"[OK] {n} frame -> {out}")
