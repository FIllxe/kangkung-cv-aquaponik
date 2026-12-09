#!/usr/bin/env python3
"""
========================================================================
SERVER LOKAL TERPADU — CAPSTONE AQUAPONIK & MONITORING KANGKUNG
Teknik Komputer FT Universitas Negeri Semarang 2026
========================================================================
Fitur Server:
1. Multi-threaded (Dapat diakses bersamaan oleh Felix, teman, & HP).
2. Binding ke 0.0.0.0 (Dapat diakses via Wi-Fi lokal, LAN, & Tailscale).
3. MIME Type Fixer (Mendukung .glb 3D Three.js, ES Module JS, JSON).
4. CORS Enabled (Memungkinkan integrasi API ESP32, Firebase, & RPi).
5. Auto Clean URL (contoh: /monitoring otomatis memuat monitoring.html).
========================================================================
"""

import gzip
import http.client
import http.server
import socket
import socketserver
import os
import sys
import re
import json
import time
import subprocess
import mimetypes
import webbrowser
import threading
from pathlib import Path

_GALERI_LOCK = threading.Lock()

CAMERA_UPSTREAM_HOST = os.environ.get("CAMERA_UPSTREAM_HOST", "127.0.0.1" if os.name != "nt" else "100.123.187.56")
CAMERA_UPSTREAM_PORT = int(os.environ.get("CAMERA_UPSTREAM_PORT", "8787"))

TELEMETRY_LOCK = threading.Lock()
MAX_DRAIN_CMD_SEC = 180
DEFAULT_DRAIN_CMD_SEC = 90
ESP32_STALE_SEC = 6.0

# Basis data telemetri real-time dalam memori (ESP32, Raspberry Pi & Komando Aktuator)
LIVE_TELEMETRY = {
    "node": "esp32",
    "sensors": {
        "pH": 6.85,
        "turbidity": 8.4,
        "water_level_cm": 68.0,
        "temperature_c": 27.5,
        "rain_detected": False,
        "temp_ok": True,
        "lvl_ok": True
    },
    "actuators": {
        "valve_in": False,
        "valve_out": False,
        "pump": True,
        "feeder": False
    },
    "vision": {
        "psi": 11.8,
        "coverage": 82.4,
        "green_pct": 82.4,
        "yellow_pct": 11.6,
        "brown_pct": 6.0,
        "bed_detected": False,
        "hsv_info": {},
        "zona": {},
        "rekomendasi": "",
        "source": "default"
    },
    "sugeno": {
        "z_rec": 0.0,
        "vol_rec": 0.0,
        "rules": 0
    },
    "esp32_link": {
        "connected": False,
        "transport": "none",
        "port": "",
        "seq": 0,
        "pi_online": False,
        "stale_guard": False,
        "last_rx_epoch": 0.0
    },
    "command": {
        "cmd_id": 0,
        "cmd_drain": 0,
        "cmd_in": 0,
        "acc": 0,
        "dur_sec": 0,
        "volume_l": 0.0,
        "z_rec": 0.0,
        "emergency": 0,
        "source": "init",
        "updated_at": "",
        "expires_at": 0.0
    },
    "timestamp": time.strftime("%Y-%m-%d %H:%M:%S")
}


def _baca_suhu_pi_c():
    """Membaca suhu SoC Raspberry Pi langsung dari sysfs thermal_zone0 (dalam Celsius)."""
    try:
        t_path = Path("/sys/class/thermal/thermal_zone0/temp")
        if t_path.is_file():
            raw = t_path.read_text(encoding="utf-8").strip()
            return round(int(raw) / 1000.0, 1)
    except Exception:
        pass
    return None


def _snapshot_telemetry():
    """Mengambil salinan status telemetri terkini beserta evaluasi timeout komando & link."""
    now = time.time()
    suhu_pi = _baca_suhu_pi_c()
    with TELEMETRY_LOCK:
        cmd = LIVE_TELEMETRY["command"]
        if (cmd["cmd_drain"] == 1 or cmd["cmd_in"] == 1) and cmd["expires_at"] > 0.0 and now >= cmd["expires_at"]:
            cmd["cmd_drain"] = 0
            cmd["cmd_in"] = 0
            cmd["acc"] = 0
            cmd["dur_sec"] = 0
            cmd["expires_at"] = 0.0
            cmd["source"] = "auto_expire"
            cmd["updated_at"] = time.strftime("%Y-%m-%d %H:%M:%S")

        link = LIVE_TELEMETRY["esp32_link"]
        last_rx = float(link.get("last_rx_epoch") or 0.0)
        link["connected"] = (last_rx > 0.0) and ((now - last_rx) <= ESP32_STALE_SEC)
        link["age_sec"] = round(now - last_rx, 2) if last_rx > 0.0 else None

        snap = json.loads(json.dumps(LIVE_TELEMETRY))
        if suhu_pi is not None:
            snap["suhu_pi_c"] = suhu_pi
            snap.setdefault("vision", {})["suhu_pi_c"] = suhu_pi
        return snap


def _terapkan_perintah_katup(data):
    """Memproses payload perintah katup IN/OUT dari dashboard/operator ke antrean Pi -> ESP32."""
    now = time.time()
    emergency = 1 if data.get("emergency") in (1, True, "1", "true") else 0
    raw_drain = int(data.get("cmd_drain", 0) or 0)
    raw_in = int(data.get("cmd_in", 0) or 0)
    raw_acc = int(data.get("acc", 0) or 0)
    vol_l = float(data.get("volume_l", 0.0) or 0.0)
    z_rec = float(data.get("z_rec", LIVE_TELEMETRY["sugeno"].get("z_rec", 0.0)) or 0.0)

    if emergency == 1 or (raw_drain == 0 and raw_in == 0) or (raw_drain == 1 and raw_in == 1):
        dur_sec = 0
        cmd_drain = 0
        cmd_in = 0
        acc = 0
        expires_at = 0.0
    elif (raw_drain == 1 or raw_in == 1) and raw_acc == 1:
        raw_dur = data.get("dur_sec")
        if raw_dur is None:
            if raw_in == 1:
                raw_dur = 120
            else:
                raw_dur = max(10, min(MAX_DRAIN_CMD_SEC, round(vol_l / 8.0))) if vol_l > 0 else DEFAULT_DRAIN_CMD_SEC
        dur_sec = max(5, min(MAX_DRAIN_CMD_SEC, int(raw_dur)))
        cmd_drain = 1 if raw_drain == 1 else 0
        cmd_in = 1 if raw_in == 1 else 0
        acc = 1
        expires_at = now + dur_sec + 5.0
    else:
        # Kunci keselamatan 2-tahap: tolak pembukaan tanpa acc=1
        dur_sec = 0
        cmd_drain = 0
        cmd_in = 0
        acc = raw_acc
        expires_at = 0.0

    cmd = LIVE_TELEMETRY["command"]
    cmd["cmd_id"] = int(cmd.get("cmd_id", 0)) + 1
    cmd["cmd_drain"] = cmd_drain
    cmd["cmd_in"] = cmd_in
    cmd["acc"] = acc
    cmd["dur_sec"] = dur_sec
    cmd["volume_l"] = round(vol_l, 1)
    cmd["z_rec"] = round(z_rec, 2)
    cmd["emergency"] = emergency
    cmd["source"] = str(data.get("source") or "dashboard")
    cmd["updated_at"] = time.strftime("%Y-%m-%d %H:%M:%S")
    cmd["expires_at"] = expires_at
    return cmd

# Daftarkan MIME types khusus agar Three.js & Modern JS berjalan lancar
mimetypes.init()
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("application/json", ".json")
mimetypes.add_type("model/gltf-binary", ".glb")
mimetypes.add_type("model/gltf+json", ".gltf")
mimetypes.add_type("text/plain", ".obj")
mimetypes.add_type("text/plain", ".mtl")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("image/webp", ".webp")

def get_network_interfaces():
    """Mendeteksi seluruh IP address antarmuka jaringan yang aktif."""
    interfaces = []
    
    # 1. Coba deteksi via ipconfig (Windows) atau hostname -I (Linux/Raspberry Pi)
    if os.name == "nt":
        try:
            out = subprocess.check_output("ipconfig", shell=True, text=True, errors="ignore")
            curr_adapter = "Jaringan Lokal"
            for line in out.splitlines():
                line_str = line.strip()
                if "adapter" in line_str.lower() and ":" in line_str:
                    curr_adapter = line_str.split("adapter")[-1].replace(":", "").strip()
                m = re.search(r"IPv4 Address[ .]*:[ ]*([0-9.]+)", line_str)
                if m:
                    ip = m.group(1)
                    if not ip.startswith("127.") and not ip.startswith("169.254"):
                        interfaces.append((ip, curr_adapter))
        except Exception:
            pass
    else:
        try:
            out = subprocess.check_output(["hostname", "-I"], text=True, timeout=3)
            for ip in out.strip().split():
                if ":" in ip or ip.startswith("127.") or ip.startswith("169.254"):
                    continue
                label = "Tailscale VPN" if ip.startswith("100.") else "Wi-Fi / LAN"
                interfaces.append((ip, label))
        except Exception:
            pass

    # 2. Cadangan via socket hostname
    if not interfaces:
        try:
            host = socket.gethostname()
            for ip in socket.gethostbyname_ex(host)[2]:
                if not ip.startswith("127.") and not ip.startswith("169.254"):
                    interfaces.append((ip, "Wi-Fi / LAN"))
        except Exception:
            pass

    return interfaces

def cari_port_tersedia(port_awal=8080, maks_percobaan=20):
    """Mencari port yang kosong jika port default 8080 sedang digunakan."""
    for p in range(port_awal, port_awal + maks_percobaan):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", p)) != 0:
                return p
    return port_awal

class AquaponikRequestHandler(http.server.SimpleHTTPRequestHandler):
    """Handler khusus dengan CORS, MIME types fix, dan clean URL rewrite."""
    
    def end_headers(self):
        # Header CORS agar dapat diakses dari domain/aplikasi lain
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With")
        # Header anti-cache HANYA untuk snapshot kamera, proxy stream, & endpoint telemetri live
        clean_req_path = self.path.split("?")[0].split("#")[0]
        if "latest_snapshot" in clean_req_path or "/api/" in clean_req_path or "/cam/" in clean_req_path:
            self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
            self.send_header("Pragma", "no-cache")
            self.send_header("Expires", "0")
        elif any(clean_req_path.endswith(ext) for ext in [".glb", ".gltf"]):
            # Cache model 3D berat agar pemuatan instan saat refresh
            self.send_header("Cache-Control", "public, max-age=604800, stale-while-revalidate=86400")
        elif any(clean_req_path.endswith(ext) for ext in [".css", ".js", ".mjs", ".html"]):
            # Pastikan CSS, JS & HTML selalu sinkron dengan pembaruan tema
            self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
            self.send_header("Pragma", "no-cache")
            self.send_header("Expires", "0")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def _proxy_camera(self, raw_path):
        """Reverse-proxy stream/snapshot kamera dari port 8787 agar aman di HTTPS Funnel."""
        sub = raw_path[4:] or "/"
        query = ""
        if "?" in self.path:
            query = "?" + self.path.split("?", 1)[1].split("#", 1)[0]
        target_path = sub + query
        conn = None
        try:
            self.connection.settimeout(12)
            conn = http.client.HTTPConnection(CAMERA_UPSTREAM_HOST, CAMERA_UPSTREAM_PORT, timeout=10)
            conn.request("GET", target_path, headers={"Connection": "close"})
            resp = conn.getresponse()
            self.send_response(resp.status)
            ct = resp.getheader("Content-Type", "application/octet-stream")
            self.send_header("Content-Type", ct)
            cl = resp.getheader("Content-Length")
            if cl:
                self.send_header("Content-Length", cl)
            self.end_headers()
            while True:
                chunk = resp.read1(16384) if hasattr(resp, "read1") else resp.read(4096)
                if not chunk:
                    break
                self.wfile.write(chunk)
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            pass
        except Exception as e:
            try:
                self.send_response(502)
                self.send_header("Content-Type", "text/plain; charset=utf-8")
                self.end_headers()
                self.wfile.write(f"Camera proxy error: {e}".encode("utf-8"))
            except Exception:
                pass
        finally:
            if conn:
                try:
                    conn.close()
                except Exception:
                    pass

    def do_GET(self):
        raw_path = self.path.split("?")[0].split("#")[0]
        # Reverse proxy kamera live (/cam/stream.mjpg, /cam/snapshot.jpg, /cam/health)
        if raw_path == "/cam" or raw_path.startswith("/cam/"):
            self._proxy_camera(raw_path)
            return

        # Snapshot / Vision live proxy untuk /latest_snapshot.jpg & /vision.jpg
        if raw_path in ("/latest_snapshot.jpg", "/vision.jpg"):
            try:
                token = ""
                tok_path = Path.home() / ".config/kangkung-camera.token"
                if tok_path.is_file():
                    token = tok_path.read_text(encoding="utf-8").strip()
                if not token:
                    token = ""
                target_url = f"/vision.jpg?token={token}"
                conn = http.client.HTTPConnection(CAMERA_UPSTREAM_HOST, CAMERA_UPSTREAM_PORT, timeout=3)
                conn.request("GET", target_url, headers={"Connection": "close"})
                resp = conn.getresponse()
                if resp.status == 200:
                    self.send_response(200)
                    self.send_header("Content-Type", "image/jpeg")
                    cl = resp.getheader("Content-Length")
                    if cl:
                        self.send_header("Content-Length", cl)
                    self.end_headers()
                    while True:
                        chunk = resp.read1(16384) if hasattr(resp, "read1") else resp.read(4096)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                    self.wfile.flush()
                    conn.close()
                    return
                conn.close()
            except Exception:
                pass

        # Endpoint API telemetri live untuk ESP32 / Bridge / Dashboard
        if raw_path == "/api/aquaponik/data":
            snap = _snapshot_telemetry()
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.end_headers()
            self.wfile.write(json.dumps(snap).encode("utf-8"))
            return

        if raw_path == "/api/aquaponik/command":
            snap = _snapshot_telemetry()
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.end_headers()
            self.wfile.write(json.dumps({
                "command": snap["command"],
                "vision": snap["vision"],
                "esp32_link": snap["esp32_link"]
            }).encode("utf-8"))
            return

        if raw_path == "/api/aquaponik/captures":
            cap_dir = Path(self.directory) / "captures"
            items = []
            total_kb = 0.0
            if cap_dir.is_dir():
                jpgs = sorted(cap_dir.glob("*.jpg"), key=lambda p: p.stat().st_mtime, reverse=True)[:72]
                for p in jpgs:
                    meta = {}
                    mpath = p.with_suffix(".json")
                    if mpath.is_file():
                        try:
                            meta = json.loads(mpath.read_text(encoding="utf-8"))
                        except Exception:
                            meta = {}
                    sz_kb = round(p.stat().st_size / 1024, 1)
                    total_kb += sz_kb
                    items.append({
                        "filename": p.name,
                        "url": f"captures/{p.name}",
                        "mtime": int(p.stat().st_mtime),
                        "size_kb": sz_kb,
                        "meta": meta,
                    })
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.end_headers()
            self.wfile.write(json.dumps({
                "captures": items,
                "count": len(items),
                "total_size_kb": round(total_kb, 1),
            }).encode("utf-8"))
            return

        if raw_path == "/api/aquaponik/growth":
            base_json = Path(self.directory) / "growth" / "growth_data.json"
            merged = {"cycles": {}}
            if base_json.is_file():
                try:
                    merged = json.loads(base_json.read_text(encoding="utf-8"))
                except Exception:
                    merged = {"cycles": {}}
            if not isinstance(merged.get("cycles"), dict):
                merged["cycles"] = {}

            live_dir = self._temukan_dir_siklus_live()
            live_json = live_dir / "growth_data.json"
            if live_json.is_file():
                try:
                    live_data = json.loads(live_json.read_text(encoding="utf-8"))
                    for cid, cobj in (live_data.get("cycles") or {}).items():
                        c_copy = json.loads(json.dumps(cobj))
                        meta = c_copy.setdefault("meta", {})
                        live_key = f"live_{cid}"
                        meta["cycle_id"] = live_key
                        meta["title"] = f"Siklus {cid} Live (Capture Pi)"
                        for d in (c_copy.get("days") or []):
                            iu = str(d.get("image_url") or "")
                            if iu.startswith("growth/"):
                                d["image_url"] = "growth_live/" + iu[len("growth/"):]
                        merged["cycles"][live_key] = c_copy
                except Exception:
                    pass

            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.end_headers()
            self.wfile.write(json.dumps(merged).encode("utf-8"))
            return

        if raw_path.startswith("/growth_live/"):
            live_dir = self._temukan_dir_siklus_live()
            rel = raw_path[len("/growth_live/"):].lstrip("/")
            target = (live_dir / rel).resolve()
            if str(target).startswith(str(live_dir.resolve())) and target.is_file():
                self.send_response(200)
                self.send_header("Content-Type", self.guess_type(str(target)))
                self.send_header("Content-Length", str(target.stat().st_size))
                self.end_headers()
                self.wfile.write(target.read_bytes())
                return
            self.send_response(404)
            self.end_headers()
            return

        # Akselerasi pemuatan model 3D .glb via kompresi gzip (48 MB -> 15 MB) & caching
        if raw_path.endswith('.glb') or raw_path.endswith('.gltf'):
            file_path = self.translate_path(self.path)
            gz_path = file_path + ".gz"
            accept_encoding = self.headers.get("Accept-Encoding", "")
            if "gzip" in accept_encoding and os.path.isfile(gz_path):
                self.send_response(200)
                self.send_header("Content-Type", "model/gltf-binary" if raw_path.endswith('.glb') else "model/gltf+json")
                self.send_header("Content-Encoding", "gzip")
                self.send_header("Content-Length", str(os.path.getsize(gz_path)))
                self.send_header("Cache-Control", "public, max-age=604800, stale-while-revalidate=86400")
                self.end_headers()
                import shutil
                with open(gz_path, "rb") as f:
                    shutil.copyfileobj(f, self.wfile, length=64*1024)
                return

        # Redirect halaman monitoring lama yang sudah digabung ke Dashboard Pengelola
        if raw_path in ("/monitoring", "/monitoring.html"):
            self.send_response(302)
            self.send_header("Location", "/dashboard.html")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            return

        # Rewrite clean URL: misal /dashboard diarahkan ke /dashboard.html
        if raw_path == "/":
            self.path = "/index.html" + self.path[1:]
            raw_path = "/index.html"
        elif raw_path != "/" and not "." in os.path.basename(raw_path):
            file_html = raw_path.lstrip("/") + ".html"
            if os.path.isfile(os.path.join(self.directory, file_html)):
                query = self.path[len(raw_path):]
                self.path = "/" + file_html + query
                raw_path = "/" + file_html

        # Kompresi Gzip otomatis untuk aset teks (.html, .css, .js, .json, .svg) -> 4-5x lebih cepat
        accept_encoding = self.headers.get("Accept-Encoding", "")
        if "gzip" in accept_encoding and any(raw_path.endswith(ext) for ext in [".html", ".css", ".js", ".mjs", ".json", ".svg"]):
            file_path = self.translate_path(self.path)
            if os.path.isfile(file_path) and os.path.getsize(file_path) >= 1024:
                try:
                    with open(file_path, "rb") as f:
                        gz_data = gzip.compress(f.read(), compresslevel=5)
                    self.send_response(200)
                    self.send_header("Content-Type", self.guess_type(file_path))
                    self.send_header("Content-Encoding", "gzip")
                    self.send_header("Vary", "Accept-Encoding")
                    self.send_header("Content-Length", str(len(gz_data)))
                    self.end_headers()
                    self.wfile.write(gz_data)
                    return
                except Exception:
                    pass

        return super().do_GET()

    def translate_path(self, path):
        full_path = super().translate_path(path)
        if not os.path.exists(full_path):
            # Fallback ke root direktori jika file belum ter-copy ke dist/
            base_dir = Path(__file__).resolve().parent
            clean_rel = path.split("?")[0].split("#")[0].lstrip("/")
            fallback = os.path.join(str(base_dir), clean_rel.replace("/", os.sep))
            if os.path.exists(fallback):
                return fallback
        return full_path

    def do_POST(self):
        raw_path = self.path.split("?")[0].split("#")[0]
        if raw_path in ("/api/aquaponik/data", "/api/aquaponik/command", "/api/aquaponik/vision"):
            content_length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(content_length)
            try:
                data = json.loads(body.decode("utf-8"))
                with TELEMETRY_LOCK:
                    if raw_path == "/api/aquaponik/command" or (
                        ("cmd_drain" in data or "cmd_in" in data or "emergency" in data)
                        and "sensors" not in data and "ph" not in data and "pH" not in data
                    ):
                        _terapkan_perintah_katup(data)
                    else:
                        if "node" in data:
                            LIVE_TELEMETRY["node"] = str(data["node"])
                        if "sensors" in data and isinstance(data["sensors"], dict):
                            for sk, sv in data["sensors"].items():
                                if sv is not None:
                                    LIVE_TELEMETRY["sensors"][sk] = sv
                                elif sk in ("temp_ok", "lvl_ok"):
                                    LIVE_TELEMETRY["sensors"][sk] = False

                        ph_val = data.get("ph", data.get("pH"))
                        if ph_val is not None:
                            LIVE_TELEMETRY["sensors"]["pH"] = float(ph_val)
                        ntu_val = data.get("ntu", data.get("turbidity"))
                        if ntu_val is not None:
                            LIVE_TELEMETRY["sensors"]["turbidity"] = float(ntu_val)
                        temp_val = data.get("temp", data.get("temperature_c"))
                        if temp_val is not None and float(temp_val) > -55.0:
                            LIVE_TELEMETRY["sensors"]["temperature_c"] = float(temp_val)
                            LIVE_TELEMETRY["sensors"]["temp_ok"] = True
                        elif "temp_ok" in data:
                            LIVE_TELEMETRY["sensors"]["temp_ok"] = bool(data["temp_ok"])

                        lvl_val = data.get("lvl", data.get("water_level_cm"))
                        if lvl_val is not None and float(lvl_val) >= 0.0:
                            LIVE_TELEMETRY["sensors"]["water_level_cm"] = float(lvl_val)
                            LIVE_TELEMETRY["sensors"]["lvl_ok"] = True
                        elif "lvl_ok" in data:
                            LIVE_TELEMETRY["sensors"]["lvl_ok"] = bool(data["lvl_ok"])

                        if "rain" in data or "rain_detected" in data:
                            rv = data.get("rain_detected", data.get("rain"))
                            LIVE_TELEMETRY["sensors"]["rain_detected"] = bool(rv)

                        if "actuators" in data and isinstance(data["actuators"], dict):
                            LIVE_TELEMETRY["actuators"].update(data["actuators"])
                        if "valve_out" in data or "valve" in data:
                            vv = data.get("valve_out", data.get("valve"))
                            LIVE_TELEMETRY["actuators"]["valve_out"] = bool(vv)
                        if "valve_in" in data:
                            LIVE_TELEMETRY["actuators"]["valve_in"] = bool(data["valve_in"])
                        if "pump" in data:
                            LIVE_TELEMETRY["actuators"]["pump"] = bool(data["pump"])
                        if "feed" in data or "feeder" in data:
                            fv = data.get("feeder", data.get("feed"))
                            LIVE_TELEMETRY["actuators"]["feeder"] = bool(fv)

                        if "vision" in data and isinstance(data["vision"], dict):
                            LIVE_TELEMETRY["vision"].update(data["vision"])
                            LIVE_TELEMETRY["vision"]["updated_at"] = time.strftime("%Y-%m-%d %H:%M:%S")
                        elif raw_path == "/api/aquaponik/vision":
                            if data.get("bed_detected") is False:
                                LIVE_TELEMETRY["vision"]["bed_detected"] = False
                                if isinstance(data.get("hsv_info"), dict):
                                    LIVE_TELEMETRY["vision"]["hsv_info"] = data["hsv_info"]
                                if data.get("source"):
                                    LIVE_TELEMETRY["vision"]["source"] = str(data["source"])
                            else:
                                for vk in (
                                    "psi", "coverage", "cov", "green_pct", "yellow_pct",
                                    "brown_pct", "zona", "fuzzy_input", "hsv_info",
                                    "rekomendasi", "bed_detected", "source"
                                ):
                                    if vk in data and data[vk] is not None:
                                        target_k = "coverage" if vk == "cov" else vk
                                        LIVE_TELEMETRY["vision"][target_k] = data[vk]
                            LIVE_TELEMETRY["vision"]["updated_at"] = str(
                                data.get("updated_at") or time.strftime("%Y-%m-%d %H:%M:%S")
                            )

                        if "sugeno" in data and isinstance(data["sugeno"], dict):
                            LIVE_TELEMETRY["sugeno"].update(data["sugeno"])
                        else:
                            if "z_rec" in data and data["z_rec"] is not None:
                                LIVE_TELEMETRY["sugeno"]["z_rec"] = float(data["z_rec"])
                            if "vol_rec" in data and data["vol_rec"] is not None:
                                LIVE_TELEMETRY["sugeno"]["vol_rec"] = float(data["vol_rec"])
                            if "rules" in data and data["rules"] is not None:
                                LIVE_TELEMETRY["sugeno"]["rules"] = int(data["rules"])

                        if "esp32_link" in data and isinstance(data["esp32_link"], dict):
                            LIVE_TELEMETRY["esp32_link"].update(data["esp32_link"])
                            LIVE_TELEMETRY["esp32_link"]["last_rx_epoch"] = time.time()
                        elif data.get("node") in ("esp32", "esp32s3") or "ph" in data or "sensors" in data:
                            LIVE_TELEMETRY["esp32_link"]["last_rx_epoch"] = time.time()
                            LIVE_TELEMETRY["esp32_link"]["connected"] = True
                            if "seq" in data:
                                LIVE_TELEMETRY["esp32_link"]["seq"] = int(data["seq"])

                        if "cmd_drain" in data or "cmd_in" in data or "emergency" in data:
                            _terapkan_perintah_katup(data)

                        LIVE_TELEMETRY["timestamp"] = time.strftime("%Y-%m-%d %H:%M:%S")

                snap = _snapshot_telemetry()
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.end_headers()
                self.wfile.write(json.dumps({
                    "status": "ok",
                    "ack": True,
                    "vision": snap["vision"],
                    "command": snap["command"],
                    "esp32_link": snap["esp32_link"]
                }).encode("utf-8"))
                return
            except Exception as e:
                self.send_response(400)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.end_headers()
                self.wfile.write(json.dumps({"status": "error", "message": str(e)}).encode("utf-8"))
                return

        if raw_path == "/api/aquaponik/captures":
            try:
                import base64
                length = int(self.headers.get("Content-Length", "0") or "0")
                raw_body = self.rfile.read(length) if length > 0 else b"{}"
                data = json.loads(raw_body.decode("utf-8") or "{}")
                img_bytes = None
                if data.get("image_base64"):
                    img_bytes = base64.b64decode(data["image_base64"])
                else:
                    # Ambil langsung hasil proses AI terbaru (/vision.jpg) dari kamera lokal
                    tok_path = Path.home() / ".config/kangkung-camera.token"
                    token = tok_path.read_text(encoding="utf-8").strip() if tok_path.is_file() else ""
                    conn = http.client.HTTPConnection(CAMERA_UPSTREAM_HOST, CAMERA_UPSTREAM_PORT, timeout=3)
                    conn.request("GET", f"/vision.jpg?token={token}", headers={"Connection": "close"})
                    resp = conn.getresponse()
                    if resp.status == 200:
                        img_bytes = resp.read()
                    conn.close()

                if not img_bytes:
                    raise ValueError("Gambar tidak tersedia untuk disimpan")

                cap_dir = Path(self.directory) / "captures"
                cap_dir.mkdir(parents=True, exist_ok=True)
                raw_name = os.path.basename(str(data.get("filename") or "")).strip()
                if not raw_name or not raw_name.lower().endswith(".jpg"):
                    raw_name = f"capture_{time.strftime('%Y%m%d_%H%M%S')}.jpg"
                out_jpg = cap_dir / raw_name
                out_jpg.write_bytes(img_bytes)
                # Perbarui latest_snapshot.jpg agar foto terbaru ikut tersimpan di root web
                try:
                    (Path(self.directory) / "latest_snapshot.jpg").write_bytes(img_bytes)
                except Exception:
                    pass

                meta = data.get("meta")
                if isinstance(meta, dict):
                    out_jpg.with_suffix(".json").write_text(
                        json.dumps(meta, ensure_ascii=False), encoding="utf-8"
                    )
                    if meta.get("source") == "manual_capture":
                        self._catat_capture_ke_siklus_live(img_bytes, meta)

                # Retensi FIFO maksimal 72 foto tersimpan
                all_jpgs = sorted(cap_dir.glob("*.jpg"), key=lambda p: p.stat().st_mtime, reverse=True)
                for old_p in all_jpgs[72:]:
                    try:
                        old_p.unlink()
                        if old_p.with_suffix(".json").is_file():
                            old_p.with_suffix(".json").unlink()
                    except Exception:
                        pass

                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.end_headers()
                self.wfile.write(json.dumps({
                    "ok": True,
                    "filename": raw_name,
                    "url": f"captures/{raw_name}",
                }).encode("utf-8"))
                return
            except Exception as e:
                self.send_response(400)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.end_headers()
                self.wfile.write(json.dumps({"ok": False, "message": str(e)}).encode("utf-8"))
                return

        if raw_path == "/api/aquaponik/captures/delete":
            try:
                length = int(self.headers.get("Content-Length", "0") or "0")
                raw_body = self.rfile.read(length) if length > 0 else b"{}"
                data = json.loads(raw_body.decode("utf-8") or "{}")
                deleted = self._hapus_captures(
                    filenames=data.get("filenames"),
                    delete_all=bool(data.get("all")),
                )
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.end_headers()
                self.wfile.write(json.dumps({"ok": True, "deleted": deleted}).encode("utf-8"))
                return
            except Exception as e:
                self.send_response(400)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.end_headers()
                self.wfile.write(json.dumps({"ok": False, "message": str(e)}).encode("utf-8"))
                return

        if raw_path == "/api/aquaponik/growth/item":
            try:
                length = int(self.headers.get("Content-Length", "0") or "0")
                data = json.loads((self.rfile.read(length) if length > 0 else b"{}").decode("utf-8") or "{}")
                hasil = self._ubah_item_galeri(data)
                kode = 200 if hasil.get("ok") else 400
            except Exception as e:
                hasil, kode = {"ok": False, "message": str(e)}, 400
            self.send_response(kode)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(json.dumps(hasil).encode("utf-8"))
            return

        self.send_response(404)
        self.end_headers()

    # ── Galeri frame: edit & hapus item (siklus, hari) ─────────────────────
    FASE_VALID = ("Benih", "Bibit", "Muda", "Vegetatif", "Pembesaran",
                  "Siap Panen", "Pasca Panen")

    def _ubah_item_galeri(self, data):
        """action = "edit" (fase/catatan) atau "delete" untuk 1 hari di 1 siklus.
        Siklus "live_<id>" -> growth_cycles/growth_data.json (Pi),
        selainnya -> <web>/growth/growth_data.json. Gambar yang dihapus
        dipindah ke folder _terhapus/ (bisa dipulihkan), bukan dibuang."""
        action = str(data.get("action", ""))
        cid = str(data.get("cycle_id", ""))
        try:
            day = int(data.get("day"))
        except (TypeError, ValueError):
            return {"ok": False, "message": "day tidak valid"}
        if action not in ("edit", "delete") or not cid:
            return {"ok": False, "message": "action/cycle_id tidak valid"}

        if cid.startswith("live_"):
            base_dir = self._temukan_dir_siklus_live()
            key = cid[len("live_"):]
            img_root, img_prefix = base_dir, "growth/"
        else:
            base_dir = Path(self.directory) / "growth"
            key = cid
            img_root, img_prefix = Path(self.directory), ""
        gfile = base_dir / "growth_data.json"

        with _GALERI_LOCK:
            if not gfile.is_file():
                return {"ok": False, "message": "data siklus tidak ditemukan"}
            gdata = json.loads(gfile.read_text(encoding="utf-8"))
            cyc = (gdata.get("cycles") or {}).get(key)
            if not isinstance(cyc, dict):
                return {"ok": False, "message": f"siklus {cid} tidak ditemukan"}
            days = cyc.setdefault("days", [])
            idx = next((i for i, d in enumerate(days) if int(d.get("day", -1)) == day), None)
            if idx is None:
                return {"ok": False, "message": f"hari {day} tidak ditemukan"}

            if action == "delete":
                item = days.pop(idx)
                trash = img_root / "_terhapus"
                for url_key in ("image_url", "raw_url"):
                    rel = str(item.get(url_key) or "")
                    if not rel:
                        continue
                    if img_prefix and rel.startswith(img_prefix):
                        rel = rel[len(img_prefix):]
                    src = (img_root / rel).resolve()
                    if not str(src).startswith(str(img_root.resolve())) or not src.is_file():
                        continue
                    # Gambar bisa dipakai bersama siklus lain (mis. raw_url
                    # ecofarm_videos/* dipakai video_dataset) -> cek semua siklus.
                    still_used = any(str(d.get(k) or "").endswith(rel)
                                     for c in (gdata.get("cycles") or {}).values()
                                     if isinstance(c, dict)
                                     for d in (c.get("days") or [])
                                     for k in ("image_url", "raw_url"))
                    if still_used:
                        continue
                    dst = trash / f"{key}_{time.strftime('%Y%m%dT%H%M%S')}_{src.name}"
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    src.replace(dst)
            else:
                item = days[idx]
                if "fase" in data:
                    fase = str(data.get("fase"))
                    if fase not in self.FASE_VALID:
                        return {"ok": False, "message": f"fase tidak valid: {fase}"}
                    item["fase"] = fase
                if "catatan" in data:
                    item["catatan"] = str(data.get("catatan") or "").strip()[:300]
                item["diedit"] = True
                item["diedit_pada"] = time.strftime("%Y-%m-%d %H:%M")

            meta = cyc.setdefault("meta", {})
            meta["days_count"] = len(days)
            meta["max_coverage"] = max([float(d.get("coverage") or 0) for d in days] or [0.0])
            meta["avg_psi"] = round(sum(float(d.get("psi") or 0) for d in days) / max(1, len(days)), 1)

            tmp = gfile.with_suffix(".json.tmp")
            tmp.write_text(json.dumps(gdata, indent=2, ensure_ascii=False), encoding="utf-8")
            os.replace(tmp, gfile)
        return {"ok": True, "action": action, "cycle_id": cid, "day": day}

    def _temukan_dir_siklus_live(self):
        kandidat = [
            Path.home() / "kangkung_pi" / "growth_cycles",
            Path(__file__).resolve().parent.parent / "Computer Vision Aquaponic" / "raspi" / "growth_cycles",
            Path(self.directory) / "growth_live",
        ]
        for p in kandidat:
            if p.is_dir():
                return p
        fallback = Path(self.directory) / "growth_live"
        fallback.mkdir(parents=True, exist_ok=True)
        return fallback

    def _catat_capture_ke_siklus_live(self, img_bytes, meta):
        """Catat hasil Capture Image manual ke siklus aktif di growth_cycles/growth_data.json."""
        try:
            live_dir = self._temukan_dir_siklus_live()
            gfile = live_dir / "growth_data.json"
            if gfile.is_file():
                gdata = json.loads(gfile.read_text(encoding="utf-8"))
            else:
                gdata = {"cycles": {}}
            cycles = gdata.setdefault("cycles", {})
            if not cycles:
                cycles["1"] = {
                    "meta": {
                        "cycle_id": 1,
                        "title": "Siklus 1 (Aktif)",
                        "start_date": time.strftime("%Y-%m-%d"),
                        "end_date": None,
                        "status": "AKTIF",
                        "total_days": 30,
                        "max_coverage": 0.0,
                        "avg_psi": 0.0,
                        "harvest_yield_kg": None,
                        "is_active": True,
                        "days_count": 0,
                    },
                    "days": [],
                }
            active_key = next(
                (k for k, v in cycles.items() if isinstance(v, dict) and v.get("meta", {}).get("is_active")),
                sorted(cycles.keys())[-1],
            )
            cyc = cycles[active_key]
            cmeta = cyc.setdefault("meta", {})
            days = cyc.setdefault("days", [])
            today = time.strftime("%Y-%m-%d")
            existing = next((d for d in days if d.get("date") == today), None)
            if existing is None:
                from datetime import datetime
                start_str = cmeta.get("start_date") or today
                try:
                    d0 = datetime.strptime(start_str, "%Y-%m-%d").date()
                    d1 = datetime.strptime(today, "%Y-%m-%d").date()
                    day_num = max(1, (d1 - d0).days + 1)
                except Exception:
                    day_num = len(days) + 1
            else:
                day_num = int(existing.get("day", len(days) + 1))

            cid_num = cmeta.get("cycle_id", active_key)
            c_folder = live_dir / f"cycle_{cid_num}"
            c_folder.mkdir(parents=True, exist_ok=True)
            img_name = f"day_{day_num:02d}.jpg"
            (c_folder / img_name).write_bytes(img_bytes)

            cov = float(meta.get("coverage") or 0.0)
            psi_v = float(meta.get("psi") or 0.0)
            ready = int(meta.get("zona_siap_panen") or 0)
            fase = "Benih" if day_num <= 5 else ("Vegetatif Awal" if day_num <= 14 else ("Vegetatif" if day_num <= 22 else "Siap Panen"))
            entry = {
                "day": day_num,
                "date": today,
                "fase": fase,
                "coverage": round(cov, 1),
                "status": "siap_panen" if cov >= 55 else ("hampir_siap" if cov >= 25 else "belum_siap"),
                "psi": round(psi_v, 1),
                "kesehatan": "sehat" if psi_v < 25 else ("waspada" if psi_v < 50 else "sakit"),
                "catatan": f"Capture manual web ({time.strftime('%H:%M')} WIB): coverage {cov:.1f}%, siap panen {ready}/24 zona.",
                "image_url": f"growth/cycle_{cid_num}/{img_name}",
                "best_hour": f"{time.strftime('%H:%M')} WIB (Capture Web)",
                "ready_zones": ready,
            }
            if existing is not None:
                existing.update(entry)
            else:
                days.append(entry)
                days.sort(key=lambda x: x.get("day", 0))
            cmeta["days_count"] = len(days)
            cmeta["max_coverage"] = max([float(d.get("coverage") or 0.0) for d in days] or [0.0])
            cmeta["avg_psi"] = round(sum(float(d.get("psi") or 0.0) for d in days) / max(1, len(days)), 1)
            gfile.write_text(json.dumps(gdata, indent=2, ensure_ascii=False), encoding="utf-8")
        except Exception:
            pass

    def _hapus_captures(self, filenames=None, delete_all=False):
        cap_dir = Path(self.directory) / "captures"
        if not cap_dir.is_dir():
            return 0
        deleted = 0
        if delete_all:
            targets = list(cap_dir.glob("*.jpg"))
        else:
            targets = []
            for fn in (filenames or []):
                safe = os.path.basename(str(fn or "")).strip()
                if safe and safe.lower().endswith(".jpg"):
                    targets.append(cap_dir / safe)
        for p in targets:
            try:
                if p.is_file():
                    p.unlink()
                    deleted += 1
                m = p.with_suffix(".json")
                if m.is_file():
                    m.unlink()
            except Exception:
                pass
        return deleted

    def do_DELETE(self):
        raw_path = self.path.split("?")[0].split("#")[0]
        if raw_path == "/api/aquaponik/captures":
            from urllib.parse import parse_qs, urlparse
            qs = parse_qs(urlparse(self.path).query)
            delete_all = qs.get("all", ["0"])[0] in ("1", "true", "yes")
            fns = qs.get("filename", [])
            deleted = self._hapus_captures(filenames=fns, delete_all=delete_all)
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.end_headers()
            self.wfile.write(json.dumps({"ok": True, "deleted": deleted}).encode("utf-8"))
            return
        self.send_response(404)
        self.end_headers()

    def _temukan_dir_siklus_live(self):
        kandidat = [
            Path.home() / "kangkung_pi" / "growth_cycles",
            Path(__file__).resolve().parent.parent / "Computer Vision Aquaponic" / "raspi" / "growth_cycles",
            Path(self.directory) / "growth_live",
        ]
        for p in kandidat:
            if p.is_dir():
                return p
        fallback = Path(self.directory) / "growth_live"
        fallback.mkdir(parents=True, exist_ok=True)
        return fallback

    def _catat_capture_ke_siklus_live(self, img_bytes, meta):
        """Catat hasil Capture Image manual ke siklus aktif di growth_cycles/growth_data.json."""
        try:
            live_dir = self._temukan_dir_siklus_live()
            gfile = live_dir / "growth_data.json"
            if gfile.is_file():
                gdata = json.loads(gfile.read_text(encoding="utf-8"))
            else:
                gdata = {"cycles": {}}
            cycles = gdata.setdefault("cycles", {})
            if not cycles:
                cycles["1"] = {
                    "meta": {
                        "cycle_id": 1,
                        "title": "Siklus 1 (Aktif)",
                        "start_date": time.strftime("%Y-%m-%d"),
                        "end_date": None,
                        "status": "AKTIF",
                        "total_days": 30,
                        "max_coverage": 0.0,
                        "avg_psi": 0.0,
                        "harvest_yield_kg": None,
                        "is_active": True,
                        "days_count": 0,
                    },
                    "days": [],
                }
            active_key = next(
                (k for k, v in cycles.items() if isinstance(v, dict) and v.get("meta", {}).get("is_active")),
                sorted(cycles.keys())[-1],
            )
            cyc = cycles[active_key]
            cmeta = cyc.setdefault("meta", {})
            days = cyc.setdefault("days", [])
            today = time.strftime("%Y-%m-%d")
            existing = next((d for d in days if d.get("date") == today), None)
            if existing is None:
                from datetime import datetime
                start_str = cmeta.get("start_date") or today
                try:
                    d0 = datetime.strptime(start_str, "%Y-%m-%d").date()
                    d1 = datetime.strptime(today, "%Y-%m-%d").date()
                    day_num = max(1, (d1 - d0).days + 1)
                except Exception:
                    day_num = len(days) + 1
            else:
                day_num = int(existing.get("day", len(days) + 1))

            cid_num = cmeta.get("cycle_id", active_key)
            c_folder = live_dir / f"cycle_{cid_num}"
            c_folder.mkdir(parents=True, exist_ok=True)
            img_name = f"day_{day_num:02d}.jpg"
            (c_folder / img_name).write_bytes(img_bytes)

            cov = float(meta.get("coverage") or 0.0)
            psi_v = float(meta.get("psi") or 0.0)
            ready = int(meta.get("zona_siap_panen") or 0)
            fase = "Benih" if day_num <= 5 else ("Vegetatif Awal" if day_num <= 14 else ("Vegetatif" if day_num <= 22 else "Siap Panen"))
            entry = {
                "day": day_num,
                "date": today,
                "fase": fase,
                "coverage": round(cov, 1),
                "status": "siap_panen" if cov >= 55 else ("hampir_siap" if cov >= 25 else "belum_siap"),
                "psi": round(psi_v, 1),
                "kesehatan": "sehat" if psi_v < 25 else ("waspada" if psi_v < 50 else "sakit"),
                "catatan": f"Capture manual web ({time.strftime('%H:%M')} WIB): coverage {cov:.1f}%, siap panen {ready}/24 zona.",
                "image_url": f"growth/cycle_{cid_num}/{img_name}",
                "best_hour": f"{time.strftime('%H:%M')} WIB (Capture Web)",
                "ready_zones": ready,
            }
            if existing is not None:
                existing.update(entry)
            else:
                days.append(entry)
                days.sort(key=lambda x: x.get("day", 0))
            cmeta["days_count"] = len(days)
            cmeta["max_coverage"] = max([float(d.get("coverage") or 0.0) for d in days] or [0.0])
            cmeta["avg_psi"] = round(sum(float(d.get("psi") or 0.0) for d in days) / max(1, len(days)), 1)
            gfile.write_text(json.dumps(gdata, indent=2, ensure_ascii=False), encoding="utf-8")
        except Exception:
            pass

    def guess_type(self, path):
        # Pastikan ekstensi .js, .glb dll selalu memiliki Content-Type yang valid
        ext = os.path.splitext(path)[1].lower()
        if ext in [".js", ".mjs"]:
            return "application/javascript; charset=utf-8"
        if ext == ".glb":
            return "model/gltf-binary"
        if ext == ".gltf":
            return "model/gltf+json"
        if ext == ".json":
            return "application/json; charset=utf-8"
        if ext == ".css":
            return "text/css; charset=utf-8"
        return super().guess_type(path)

    def log_message(self, format, *args):
        # Sembunyikan polling log jika berhasil 200/304 agar terminal tetap bersih
        if len(args) > 1 and str(args[1]) in ["200", "304"]:
            return
        super().log_message(format, *args)

def jalankan_server():
    # Tentukan direktori kerja (utamakan dist jika tersedia)
    base_dir = Path(__file__).resolve().parent
    if (base_dir / "dist").is_dir() and (base_dir / "dist" / "index.html").is_file():
        web_dir = base_dir / "dist"
    else:
        web_dir = base_dir

    port = cari_port_tersedia(8080)
    host = "0.0.0.0"

    class ThreadedServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
        daemon_threads = True
        allow_reuse_address = True
        request_queue_size = 32

    handler = lambda *args, **kwargs: AquaponikRequestHandler(*args, directory=str(web_dir), **kwargs)

    try:
        httpd = ThreadedServer((host, port), handler)
    except Exception as e:
        print(f"[!] Gagal menjalankan server pada port {port}: {e}")
        return

    interfaces = get_network_interfaces()

    # Cetak banner terminal interaktif & panduan lengkap
    print("\n" + "=" * 76)
    print("[SERVER LOKAL] CAPSTONE AQUAPONIK & MONITORING KANGKUNG AKTIF")
    print("   Teknik Komputer FT Universitas Negeri Semarang 2026")
    print("=" * 76)
    print(f"Melayani direktori: {web_dir}")
    print(f"Status Server     : AKTIF (Multi-threaded & CORS Enabled)")
    print("-" * 76)
    print("ALAMAT URL UNTUK DIAKSES:")
    print(f"  [1] Komputer Ini (Localhost)  : http://localhost:{port}/")
    print(f"                                : http://127.0.0.1:{port}/")

    # Tampilkan antarmuka Wi-Fi dan Tailscale
    wifi_shown = False
    for ip, name in interfaces:
        if "tailscale" in name.lower():
            print(f"  [2] Akses Teman via Tailscale : http://{ip}:{port}/")
            print(f"      (Bisa diakses teman meski beda Wi-Fi/jarak jauh)")
        else:
            print(f"  [3] Akses Teman / HP 1 Wi-Fi   : http://{ip}:{port}/")
            print(f"      (Nama Adaptor: {name})")
            wifi_shown = True

    if not wifi_shown:
        print(f"  [*] Tips: Sambungkan ke Wi-Fi yang sama untuk berbagi akses ke teman.")

    print("-" * 76)
    print("DAFTAR HALAMAN UTAMA TERINTEGRASI:")
    print(f"  • Beranda & Riset Capstone   : http://localhost:{port}/index.html")
    print(f"  • Dashboard Pengelola Sugeno : http://localhost:{port}/dashboard.html")
    print(f"  • Simulator 3D Digital Twin  : http://localhost:{port}/simulasi.html")
    print("-" * 76)
    print("PANDUAN AKSES DARI PERANGKAT LAIN:")
    print("  A. Gunakan Tailscale (Gratis & Terpasang):")
    print("     Ajak teman menginstall Tailscale, lalu mereka cukup buka IP Tailscale Anda di atas.")
    print("  B. Gunakan Cloudflare Tunnel (Tanpa Install di Teman):")
    print(f"     Jalankan di terminal: cloudflared tunnel --url http://localhost:{port}")
    print("     Cloudflare akan memberikan URL publik HTTPS yang bisa dibuka siapa saja.")
    print("  C. Gunakan Ngrok / Localtunnel:")
    print(f"     npx localtunnel --port {port}")
    print("=" * 76)
    print("Tekan [Ctrl + C] di terminal ini kapan saja untuk menghentikan server.\n")

    # Buka browser otomatis jika dipanggil langsung
    if "--no-open" not in sys.argv:
        try:
            webbrowser.open(f"http://localhost:{port}/dashboard.html")
        except Exception:
            pass

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n[+] Menghentikan server lokal... Sampai jumpa!")
        httpd.server_close()

if __name__ == "__main__":
    jalankan_server()
