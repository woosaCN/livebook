#!/bin/bash
set -eu
cd -P -- "$(dirname "$0")"
echo '请让手机和 Mac 连接同一可信 Wi-Fi，下载时保持此窗口打开。按 Control+C 停止服务。'
exec /usr/bin/python3 -I -S ./serve.py
