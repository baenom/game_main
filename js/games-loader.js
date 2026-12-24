/**
 * games/ 하위 게임 폴더 자동 로더
 * ------------------------------------------------------------
 * 로컬 서버와 GitHub Pages(정적 호스팅) 모두에서 자동 동작합니다.
 * 1) 로컬 server.py (/api/games)
 * 2) 로컬 정적 서버 디렉토리 리스팅 (games/)
 * 3) GitHub Pages: games/index.json + GitHub Contents API 자동 스캔 병합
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

  function safeDecode(str) {
    try {
      return decodeURIComponent(str);
    } catch {
      return str;
    }
  }

  function buildGameEntry(folderName, meta = {}, hasEntry = true) {
    const cleanName = folderName.normalize ? folderName.normalize("NFC") : folderName;
    const encodedFolder = encodeURIComponent(cleanName);
    const entryFilename = `${cleanName}.html`;
    const entryUrl = `games/${encodedFolder}/${encodeURIComponent(entryFilename)}`;

    return applyThemeDefaults({
      id: cleanName,
      folder: cleanName,
      title: meta.title || cleanName,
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

  // 1) 로컬 server.py API
  async function loadFromLocalApi() {
    const res = await fetch("/api/games", { cache: "no-store" });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) return null;
    const data = await res.json();
    if (!data || !Array.isArray(data.games)) return null;
    return data.games.map(applyThemeDefaults);
  }

  // 2) 로컬 정적 서버(python3 -m http.server 등) 디렉토리 리스팅 HTML 파싱
  function parseDirectoryLinks(htmlText) {
    const doc = new DOMParser().parseFromString(htmlText, "text/html");
    const links = Array.from(doc.querySelectorAll("a[href]"));
    return links
      .map((a) => a.getAttribute("href") || "")
      .filter((href) => href && !href.startsWith("?") && !href.startsWith("/") && !href.startsWith(".."));
  }

  async function inspectStaticProject(folderName) {
    const encodedFolder = encodeURIComponent(folderName);
    const entryFilename = `${folderName}.html`;

    let hasEntry = true;
    let meta = {};

    try {
      const subRes = await fetch(`games/${encodedFolder}/`, { cache: "no-store" });
      if (subRes.ok) {
        const subHtml = await subRes.text();
        const files = parseDirectoryLinks(subHtml).map((href) =>
          safeDecode(href.replace(/\/$/, ""))
        );
        const normEntry = entryFilename.normalize ? entryFilename.normalize("NFC") : entryFilename;
        hasEntry = files.some((f) => (f.normalize ? f.normalize("NFC") : f) === normEntry);

        if (files.includes("game.json")) {
          const metaRes = await fetch(`games/${encodedFolder}/game.json`, { cache: "no-store" });
          if (metaRes.ok) {
            const parsed = await metaRes.json();
            if (parsed && typeof parsed === "object") meta = parsed;
          }
        }
      }
    } catch {}

    return buildGameEntry(folderName, meta, hasEntry);
  }

  async function loadFromDirectoryListing() {
    const res = await fetch("games/", { cache: "no-store" });
    if (!res.ok) return null;
    const html = await res.text();
    const links = parseDirectoryLinks(html);

    const folders = [];
    const seen = new Set();
    for (const href of links) {
      if (!href.endsWith("/")) continue;
      const decoded = safeDecode(href.slice(0, -1));
      if (!decoded || decoded.startsWith(".") || decoded.includes("/")) continue;
      const norm = decoded.normalize ? decoded.normalize("NFC") : decoded;
      if (seen.has(norm)) continue;
      seen.add(norm);
      folders.push(norm);
    }

    if (!folders.length) return null;
    folders.sort((a, b) => a.localeCompare(b, "ko"));
    return Promise.all(folders.map(inspectStaticProject));
  }

  // 3) 정적 매니페스트 (games/index.json — GitHub Pages 기본 지원)
  async function loadFromStaticIndex() {
    const res = await fetch("games/index.json", { cache: "no-store" });
    if (!res.ok) return [];
    const data = await res.json();
    const list = Array.isArray(data) ? data : (Array.isArray(data?.games) ? data.games : []);
    return list.map(applyThemeDefaults);
  }

  // 4) GitHub Pages(*.github.io) 자동 폴더 스캔 (GitHub Contents API)
  async function loadFromGitHubApi() {
    const host = window.location.hostname || "";
    if (!host.endsWith(".github.io")) return [];

    const owner = host.replace(/\.github\.io$/, "");
    const pathParts = (window.location.pathname || "/").split("/").filter(Boolean);
    // Project site: https://owner.github.io/repo/... vs User site: https://owner.github.io/
    const repo =
      pathParts.length > 0 && !pathParts[0].endsWith(".html")
        ? pathParts[0]
        : `${owner}.github.io`;

    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/games`;
    const res = await fetch(apiUrl, {
      headers: { Accept: "application/vnd.github+json" }
    });
    if (!res.ok) return [];

    const items = await res.json();
    if (!Array.isArray(items)) return [];

    const dirs = items
      .filter((item) => item && item.type === "dir" && item.name && !item.name.startsWith("."))
      .map((item) => item.name);

    dirs.sort((a, b) => a.localeCompare(b, "ko"));

    return Promise.all(
      dirs.map(async (folderName) => {
        const cleanName = folderName.normalize ? folderName.normalize("NFC") : folderName;
        const encodedFolder = encodeURIComponent(cleanName);
        let meta = {};
        try {
          const metaRes = await fetch(`games/${encodedFolder}/game.json`, { cache: "no-store" });
          if (metaRes.ok) {
            const parsed = await metaRes.json();
            if (parsed && typeof parsed === "object") meta = parsed;
          }
        } catch {}
        return buildGameEntry(cleanName, meta, true);
      })
    );
  }

  function mergeGames(primary, secondary) {
    const map = new Map();
    for (const g of primary) {
      map.set(g.id, g);
    }
    for (const g of secondary) {
      if (!map.has(g.id)) {
        map.set(g.id, g);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.title.localeCompare(b.title, "ko"));
  }

  async function loadGames() {
    // 로컬 개발 서버 환경 우선 시도
    try {
      const fromApi = await loadFromLocalApi();
      if (fromApi !== null) return fromApi;
    } catch {}

    try {
      const fromDir = await loadFromDirectoryListing();
      if (fromDir !== null) return fromDir;
    } catch {}

    // GitHub Pages / 정적 호스팅 환경: index.json + GitHub API 병합
    let fromIndex = [];
    let fromGitHub = [];

    try {
      fromIndex = await loadFromStaticIndex();
    } catch {}

    try {
      fromGitHub = await loadFromGitHubApi();
    } catch {}

    if (fromIndex.length || fromGitHub.length) {
      return mergeGames(fromIndex, fromGitHub);
    }

    return [];
  }

  window.GamesLoader = {
    load: loadGames
  };
})();
