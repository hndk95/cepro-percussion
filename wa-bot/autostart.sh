#!/bin/bash
# Menyalakan bot WhatsApp otomatis setiap login ke Mac (LaunchAgent).
# Pemakaian: ./autostart.sh install | uninstall | restart | status | log
set -euo pipefail

LABEL="com.cepro.wa-bot"
DIR="$(cd "$(dirname "$0")" && pwd)"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/cepro-wa-bot.log"
DOMAIN="gui/$(id -u)"

is_loaded() { launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; }

unload() {
  is_loaded || return 0
  launchctl bootout "$DOMAIN/$LABEL" || true
  for _ in $(seq 20); do is_loaded || return 0; sleep 0.5; done
  echo "❌ Bot belum berhenti. Coba lagi sebentar lagi."; exit 1
}

# Cari bot dari folder ini yang dijalankan manual di Terminal
manual_bot_running() {
  local pid
  for pid in $(pgrep -f 'node index\.js' || true); do
    if lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | grep -qxF "n$DIR"; then return 0; fi
  done
  return 1
}

case "${1:-}" in
  install)
    NODE="$(command -v node)" || { echo "❌ Node.js tidak ditemukan."; exit 1; }
    if [ ! -d "$DIR/.wwebjs_auth/session" ]; then
      echo "❌ WhatsApp belum ditautkan. Jalankan 'node index.js', scan QR, tunggu sampai"
      echo "   muncul 'sudah siap dan terkoneksi', tekan Ctrl+C, lalu ulangi perintah ini."
      exit 1
    fi
    unload
    if manual_bot_running; then
      echo "❌ Bot masih berjalan di Terminal. Hentikan dengan Ctrl+C, lalu ulangi perintah ini."
      exit 1
    fi
    mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
    rm -f "$PLIST"
    plutil -create xml1 "$PLIST"
    plutil -insert Label -string "$LABEL" "$PLIST"
    # caffeinate -s: cegah Mac tidur selama tersambung ke charger
    plutil -insert ProgramArguments -json '[]' "$PLIST"
    i=0
    for arg in /usr/bin/caffeinate -s "$NODE" index.js; do
      plutil -insert "ProgramArguments.$i" -string "$arg" "$PLIST"; i=$((i + 1))
    done
    plutil -insert WorkingDirectory -string "$DIR" "$PLIST"
    plutil -insert RunAtLoad -bool true "$PLIST"
    plutil -insert KeepAlive -bool true "$PLIST"
    plutil -insert ThrottleInterval -integer 30 "$PLIST"
    plutil -insert Umask -integer 63 "$PLIST" # log hanya bisa dibaca pemilik
    plutil -insert StandardOutPath -string "$LOG" "$PLIST"
    plutil -insert StandardErrorPath -string "$LOG" "$PLIST"
    launchctl bootstrap "$DOMAIN" "$PLIST"
    echo "✅ Terpasang. Bot sedang dinyalakan. Cek hasilnya: ./autostart.sh log"
    ;;
  uninstall)
    unload
    rm -f "$PLIST"
    echo "✅ Autostart dihapus dan bot dihentikan. Sesi WhatsApp tetap tersimpan."
    ;;
  restart)
    is_loaded || { echo "❌ Autostart belum terpasang."; exit 1; }
    launchctl kickstart -k "$DOMAIN/$LABEL"
    echo "✅ Bot dinyalakan ulang."
    ;;
  status)
    if ! is_loaded; then echo "Autostart belum terpasang."
    elif launchctl print "$DOMAIN/$LABEL" | grep -q 'state = running'; then echo "✅ Bot sedang berjalan."
    else echo "⚠️ Autostart terpasang, tetapi bot tidak berjalan. Cek: ./autostart.sh log"; fi
    ;;
  log) tail -n 40 "$LOG" ;;
  *) echo "Pemakaian: ./autostart.sh install | uninstall | restart | status | log"; exit 1 ;;
esac
