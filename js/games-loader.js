/**
 * games/ 하위 게임 프로젝트 폴더 자동 로더
 * ------------------------------------------------------------
 * 규칙:
 *   games/<프로젝트폴더명>/<프로젝트폴더명>.html
 *
 * 1순위: python3 server.py 의 /api/games JSON API 사용
 * 2순위: python3 -m http.server 등 일반 정적 서버의 games/ 디렉토리 목록 HTML 자동 파싱
 */
(() => {
  const PALETTE = [
    { accent: "#38bdf8", accentSecondary: "#818cf8", cardColor: "#132038" },
    { accent: "#22c55e", accentSecondary: "#14b8a6", cardColor: "#112622" },
    { accent: "#f43f5e", accentSecondary: "#fb923c", cardColor: "#261422" },
    { accent: "#f59e0b", accentSecondary: "#ef4444", cardColor: "#271d12" },
    { accent: "#a855f7", accentSecondary: "#ec4899", cardColor: "#211532" },
    { accent: "#10b981", accentSecondary: "#84cc16", cardColor: "#13261b" }
  ];

  function hashString(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) {
      h = (h * 31 + str.charCodeAt(i)) >>> 0;
    }
    return h;
  }

  function applyThemeDefaults(game) {
    const theme = PALETTE[hashString(game.folder || game.id || "game") % PALETTE.length];
    return {
      ...game,
      accent: game.accent || theme.accent,
      accentSecondary: game.accentSecondary || theme.accentSecondary,
      cardColor: game.cardColor || theme.cardColor
    };
  }

  async function loadFromApi() {
    const res = await fetch("/api/games", { cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || !Array.isArray(data.games)) return null;
    return data.games.map(applyThemeDefaults);
  }

  function parseDirectoryLinks(htmlText) {
    const doc = new DOMParser().parseFromString(htmlText, "text/html");
    const links = Array.from(doc.querySelectorAll("a[href]"));
    return links
      .map((a) => a.getAttribute("href") || "")
      .filter((href) => href && !href.startsWith("?") && !href.startsWith("/") && !href.startsWith(".."));
  }

  function safeDecode(str) {
    try {
      return decodeURIComponent(str);
    } catch {
      return str;
    }
  }

  async function inspectStaticProject(folderName) {
    const encodedFolder = encodeURIComponent(folderName);
    const entryFilename = `${folderName}.html`;
    const entryUrl = `games/${encodedFolder}/${encodeURIComponent(entryFilename)}`;

    let hasEntry = true;
    let meta = {};

    try {
      const subRes = await fetch(`games/${encodedFolder}/`, { cache: "no-store" });
      if (subRes.ok) {
        const subHtml = await subRes.text();
        const files = parseDirectoryLinks(subHtml).map((href) =>
          safeDecode(href.replace(/\/$/, ""))
        );
        hasEntry = files.includes(entryFilename);

        if (files.includes("game.json")) {
          const metaRes = await fetch(`games/${encodedFolder}/game.json`, { cache: "no-store" });
          if (metaRes.ok) {
            const parsed = await metaRes.json();
            if (parsed && typeof parsed === "object") {
              meta = parsed;
            }
          }
        }
      }
    } catch {
      // 디렉토리 리스팅 조회 실패 시 기본 경로로 실행 시도
    }

    return applyThemeDefaults({
      id: folderName,
      folder: folderName,
      title: meta.title || folderName,
      category: meta.category || "game",
      categoryLabel: meta.categoryLabel || "GAME",
      players: meta.players || "1P",
      description: meta.description || "게임을 선택해 플레이해 보세요.",
      entryFile: entryFilename,
      url: entryUrl,
      hasEntry,
      accent: meta.accent,
      accentSecondary: meta.accentSecondary,
      cardColor: meta.cardColor
    });
  }

  async function loadFromDirectoryListing() {
    const res = await fetch("games/", { cache: "no-store" });
    if (!res.ok) return [];
    const html = await res.text();
    const links = parseDirectoryLinks(html);

    const folders = [];
    const seen = new Set();

    for (const href of links) {
      if (!href.endsWith("/")) continue;
      const decoded = safeDecode(href.slice(0, -1));
      if (!decoded || decoded.startsWith(".") || decoded.includes("/")) continue;
      if (seen.has(decoded)) continue;
      seen.add(decoded);
      folders.push(decoded);
    }

    folders.sort((a, b) => a.localeCompare(b, "ko"));
    const projects = await Promise.all(folders.map(inspectStaticProject));
    return projects;
  }

  async function loadGames() {
    try {
      const fromApi = await loadFromApi();
      if (fromApi !== null) return fromApi;
    } catch {
      // /api/games 미지원 서버일 경우 아래 정적 디렉토리 파싱으로 자동 폴백
    }

    try {
      return await loadFromDirectoryListing();
    } catch {
      return [];
    }
  }

  window.GamesLoader = {
    load: loadGames
  };
})();
