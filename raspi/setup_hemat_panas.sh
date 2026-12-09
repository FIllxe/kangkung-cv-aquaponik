#!/usr/bin/env bash
# Mode Hemat Panas Outdoor untuk Raspberry Pi 4B (Opsi B: Web & ESP32 tetap online 24 jam)
# Jalankan dengan: sudo bash ~/kangkung_pi/setup_hemat_panas.sh
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Harap jalankan dengan sudo: sudo bash $0"
  exit 1
fi

CFG="/boot/firmware/config.txt"
[ -f "$CFG" ] || CFG="/boot/config.txt"

echo "[1/4] Menonaktifkan arm_boost (1800 MHz) & membatasi CPU ke 1000 MHz di $CFG..."
cp "$CFG" "${CFG}.bak.$(date +%Y%m%d_%H%M%S)"
sed -i 's/^[[:space:]]*arm_boost=1/#arm_boost=1/' "$CFG"
if grep -q '^[[:space:]]*arm_freq=' "$CFG"; then
  sed -i 's/^[[:space:]]*arm_freq=.*/arm_freq=1000/' "$CFG"
else
  printf '\n# Mode hemat panas outdoor (Eco Farm UNNES)\narm_freq=1000\n' >> "$CFG"
fi

echo "[2/4] Menerapkan batas frekuensi CPU 1000 MHz langsung sekarang..."
for f in /sys/devices/system/cpu/cpu*/cpufreq/scaling_max_freq; do
  [ -w "$f" ] && echo 1000000 > "$f" || true
done

echo "[3/4] Menonaktifkan Desktop GUI (boot ke CLI headless, linger user tetap aktif)..."
loginctl enable-linger aquaponic || true
systemctl set-default multi-user.target
systemctl stop lightdm 2>/dev/null || systemctl stop display-manager 2>/dev/null || true

echo "[4/4] Mematikan output HDMI (jika tidak memakai monitor)..."
if command -v vcgencmd >/dev/null 2>&1; then
  vcgencmd display_power 0 || true
fi

echo ""
echo "Selesai! Suhu saat ini:"
awk '{printf "  SoC Temp: %.1f C\n", $1/1000}' /sys/class/thermal/thermal_zone0/temp
echo "Semua layanan web (port 8080), ESP32 bridge (BLE/UDP), dan kamera on-demand tetap aktif."
echo "Disarankan reboot sekali (sudo reboot) agar arm_freq=1000 aktif penuh dari firmware."
