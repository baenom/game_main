#!/usr/bin/env python3
"""
ARCADE HUB 경량 로컬 서버
- 정적 파일 서빙 (index.html, css, js, games/)
- GET /api/games : games/ 폴더 내 하위 게임 프로젝트 폴더를 실시간 스캔하여 반환
  규칙: games/<폴더명>/<폴더명>.html 을 메인 실행 파일로 인식
  (선택) 폴더 안에 game.json 을 두면 제목/설명/카테고리 등을 커스터마이징 가능

실행 방법:
  python3 server.py
  또는 포트 지정: python3 server.py 8080
"""

import json
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import quote, urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
GAMES_DIR = os.path.join(BASE_DIR, "games")


def scan_game_projects():
    os.makedirs(GAMES_DIR, exist_ok=True)
    projects = []

    try:
        entries = sorted(os.listdir(GAMES_DIR), key=lambda s: s.lower())
    except OSError:
        return projects

    for name in entries:
        if name.startswith("."):
            continue
        folder_path = os.path.join(GAMES_DIR, name)
        if not os.path.isdir(folder_path):
            continue

        entry_filename = f"{name}.html"
        entry_file_path = os.path.join(folder_path, entry_filename)
        has_entry = os.path.isfile(entry_file_path)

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
    port = 8000
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            pass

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
