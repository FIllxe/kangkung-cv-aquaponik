@echo off
title Server Lokal Web Aquaponik (sumber: repo Computer Vision Aquaponic\web)
cd /d "%~dp0"
if not exist local-config.js (
  echo [PERHATIAN] local-config.js belum ada. Salin dari local-config.example.js
  echo             lalu isi kata sandi dashboard dan token kamera.
  echo.
)
python server.py
pause
