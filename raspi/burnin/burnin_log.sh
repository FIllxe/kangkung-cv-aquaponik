#!/bin/bash
# Logger burn-in Bab 4: dipanggil cron tiap 5 menit.
export XDG_RUNTIME_DIR=/run/user/$(id -u)
F=$HOME/kangkung_pi/burnin/burnin_$(date +%Y%m%d).csv
[ -f "$F" ] || echo "waktu,suhu_c,throttled,load1,mem_avail_mb,uptime_s,svc_monitor,svc_camera,jumlah_foto" > "$F"
T=$(vcgencmd measure_temp | sed "s/temp=//;s/.C//")
TH=$(vcgencmd get_throttled | cut -d= -f2)
L=$(cut -d" " -f1 /proc/loadavg)
M=$(awk "/MemAvailable/{print int(\$2/1024)}" /proc/meminfo)
U=$(cut -d. -f1 /proc/uptime)
S1=$(systemctl --user is-active kangkung.service 2>/dev/null || systemctl is-active kangkung.service)
S2=$(systemctl --user is-active kangkung-camera.service 2>/dev/null || systemctl is-active kangkung-camera.service)
N=$(ls $HOME/web_aquaponik/dist/captures/pi-bed-01_*.jpg 2>/dev/null | wc -l)
echo "$(date -Iseconds),$T,$TH,$L,$M,$U,$S1,$S2,$N" >> "$F"
