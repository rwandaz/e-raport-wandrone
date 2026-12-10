#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
NODE_BIN="$(command -v node)"
SYSTEMD_USER_DIR="${HOME}/.config/systemd/user"
DESKTOP_DIR="${HOME}/.local/share/applications"

if [ -z "${NODE_BIN}" ]; then
  echo "Node.js tidak ditemukan di PATH."
  exit 1
fi

mkdir -p "${SYSTEMD_USER_DIR}" "${DESKTOP_DIR}"

cat > "${SYSTEMD_USER_DIR}/eraport-backup-server.service" <<EOF
[Unit]
Description=E-Raport WanDrone APP Database Backup Server
After=network-online.target graphical-session.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=${REPO_ROOT}
ExecStart="${NODE_BIN}" "${SCRIPT_DIR}/server.mjs"
ExecStartPost=/bin/sh -c '"${NODE_BIN}" "${SCRIPT_DIR}/cli.mjs" --startup &'
ExecStop="${NODE_BIN}" "${SCRIPT_DIR}/cli.mjs" --shutdown
TimeoutStopSec=22s
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
EOF

cat > "${DESKTOP_DIR}/eraport-backup-server.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=E-Raport WanDrone APP Database Backup Server
Comment=Server backup dan restore database Supabase E-Raport
Exec=/bin/sh -c 'systemctl --user start eraport-backup-server.service || true; if [ -f "${SCRIPT_DIR}/node_modules/electron/cli.js" ]; then "${NODE_BIN}" "${SCRIPT_DIR}/node_modules/electron/cli.js" --no-sandbox --class="E-Raport WanDrone APP Database Backup Server" "${SCRIPT_DIR}/electron-main.cjs"; elif command -v chromium >/dev/null 2>&1; then chromium --app=http://127.0.0.1:4820/ --start-maximized; else xdg-open http://127.0.0.1:4820/; fi'
Icon=${REPO_ROOT}/public/favicon.png
StartupWMClass=E-Raport WanDrone APP Database Backup Server
Terminal=false
Categories=Utility;Database;
EOF

chmod +x "${DESKTOP_DIR}/eraport-backup-server.desktop"

USER_DESKTOP_DIR="$(xdg-user-dir DESKTOP 2>/dev/null || echo "${HOME}/Desktop")"
if [ -d "${USER_DESKTOP_DIR}" ]; then
  rm -f "${USER_DESKTOP_DIR}/E-Raport Backup Server.desktop"
  cp "${DESKTOP_DIR}/eraport-backup-server.desktop" "${USER_DESKTOP_DIR}/E-Raport WanDrone APP Database Backup Server.desktop"
  chmod +x "${USER_DESKTOP_DIR}/E-Raport WanDrone APP Database Backup Server.desktop"
  if command -v gio >/dev/null 2>&1; then
    gio set "${USER_DESKTOP_DIR}/E-Raport WanDrone APP Database Backup Server.desktop" metadata::trusted true 2>/dev/null || true
  fi
fi

systemctl --user daemon-reload
systemctl --user enable --now eraport-backup-server.service

echo "Berhasil memasang E-Raport WanDrone APP Database Backup Server di Linux."
echo "Alamat aplikasi: http://127.0.0.1:4820/"
