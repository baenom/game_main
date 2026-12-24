#!/usr/bin/env python3
"""
ARCADE HUB 경량 로컬 서버 & 정적 게임 목록(games/index.json) 생성기
- 정적 파일 서빙 (index.html, css, js, games/)
- GET /api/games : games/ 폴더 내 하위 게임 프로젝트 폴더를 실시간 스캔하여 반환
- --build-index  : GitHub Pages 등 정적 호스팅용 games/index.json 파일 생성

실행 방법:
  python3 server.py
  python3 server.py --build-index
"""

import json
import os
import sys
import unicodedata
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import quote, urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
GAMES_DIR = os.path.join(BASE_DIR, "games")
INDEX_FILE = os.path.join(GAMES_DIR, "index.json")


def nfc(text):
    return unicodedata.normalize("NFC", text)


def scan_game_projects():
    os.makedirs(GAMES_DIR, exist_ok=True)
    projects = []

    try:
        entries = sorted(os.listdir(GAMES_DIR), key=lambda s: nfc(s).lower())
    except OSError:
        return projects

    for raw_name in entries:
        if raw_name.startswith("."):
            continue
        folder_path = os.path.join(GAMES_DIR, raw_name)
        if not os.path.isdir(folder_path):
            continue

        name = nfc(raw_name)
        entry_filename = f"{name}.html"

        # macOS(NFD)와 Linux/GitHub(NFC) 모두에서 동일 이름 HTML 파일 확인
        has_entry = False
        try:
            for f in os.listdir(folder_path):
                if nfc(f) == entry_filename and os.path.isfile(os.path.join(folder_path, f)):
                    has_entry = True
                    break
        except OSError:
            has_entry = False

        encoded_name = quote(name)
        entry_url = f"games/{encoded_name}/{quote(entry_filename)}"

        meta = {}
        meta_path = os.path.join(folder_path, "game.json")
        if os.path.isfile(meta_path):
            try:
                with open(meta_path, "r", encoding="utf-8") as f:
                    loaded = json.load(f)
                    if isinstance(loaded, dict):
                        meta = loaded
            except (OSError, json.JSONDecodeError):
                meta = {}

        projects.append({
            "id": name,
            "folder": name,
            "title": meta.get("title") or name,
            "category": meta.get("category") or "game",
            "categoryLabel": meta.get("categoryLabel") or "GAME",
            "players": meta.get("players") or "1P",
            "description": meta.get("description") or "게임을 선택해 플레이해 보세요.",
            "entryFile": entry_filename,
            "url": entry_url,
            "hasEntry": has_entry,
            "accent": meta.get("accent"),
            "accentSecondary": meta.get("accentSecondary"),
            "cardColor": meta.get("cardColor"),
        })

    return projects


def write_games_index():
    projects = scan_game_projects()
    with open(INDEX_FILE, "w", encoding="utf-8") as f:
        json.dump({"games": projects}, f, ensure_ascii=False, indent=2)
        f.write("\n")
    return projects


class ArcadeHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/games":
            payload = json.dumps(
                {"games": scan_game_projects()},
                ensure_ascii=False,
            ).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return

        super().do_GET()


def main():
    if "--build-index" in sys.argv:
        projects = write_games_index()
        print(f"Updated {INDEX_FILE} ({len(projects)} games)")
        return

    port = 8000
    for arg in sys.argv[1:]:
        if arg.isdigit():
            port = int(arg)

    os.makedirs(GAMES_DIR, exist_ok=True)
    server = ThreadingHTTPServer(("0.0.0.0", port), ArcadeHandler)
    print(f"ARCADE HUB server running at http://localhost:{port}")
    print(f"Games directory: {GAMES_DIR}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
