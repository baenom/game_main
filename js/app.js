/**
 * ARCADE HUB 메인 런처 컨트롤러
 * 상태(mode): "home" | "settings" | "info" | "playing" | "ingame-menu"
 * 게임 목록은 games/ 하위 프로젝트 폴더를 동적으로 인식하여 구성됩니다.
 */
(() => {
  const STORAGE_KEYS = {
    favorites: "arcade_hub_favorites_v1",
    sound: "arcade_hub_sound_v1",
    scheme: "arcade_hub_scheme_v1"
  };

  const SCHEMES = window.PROMPT_SCHEMES || {};
  const SCHEME_ORDER = ["xbox", "playstation", "nintendo"];

  const BUTTON_LABELS = [
    "B0 (X)", "B1 (A)", "B2 (B)", "B3 (Y)",
    "LB / L1", "RB / R1", "LT / L2", "RT / R2",
    "Select", "Start", "L3", "R3",
    "Up", "Down", "Left", "Right"
  ];

  // DOM References
  const el = {
    categoryTabs: document.getElementById("category-tabs"),
    refreshGamesBtn: document.getElementById("btn-refresh-games"),
    topSettingsBtn: document.getElementById("btn-top-settings"),
    soundToggleBtn: document.getElementById("btn-sound-toggle"),
    clock: document.getElementById("system-clock"),

    heroCategory: document.getElementById("hero-category"),
    heroPlayers: document.getElementById("hero-players"),
    heroFavBadge: document.getElementById("hero-fav-badge"),
    heroTitle: document.getElementById("hero-title"),
    heroDesc: document.getElementById("hero-desc"),

    playBtn: document.getElementById("btn-play-game"),
    playLabel: document.getElementById("btn-play-label"),
    favBtn: document.getElementById("btn-favorite-game"),
    favLabel: document.getElementById("btn-favorite-label"),
    settingsBtn: document.getElementById("btn-open-settings"),

    libraryHeading: document.getElementById("library-heading"),
    libraryCounter: document.getElementById("library-counter"),
    gameTrackWrapper: document.getElementById("game-track-wrapper"),
    gameTrack: document.getElementById("game-track"),

    gameStage: document.getElementById("game-stage"),
    gameFrame: document.getElementById("game-frame"),
    ingameOverlay: document.getElementById("ingame-overlay"),
    overlayGameTitle: document.getElementById("overlay-game-title"),
    overlayMenuItems: Array.from(document.querySelectorAll("#overlay-menu-list .menu-item")),

    settingsModal: document.getElementById("settings-modal"),
    settingsMenuItems: Array.from(document.querySelectorAll("#settings-menu-list .menu-item")),
    settingLayoutValue: document.getElementById("setting-layout-value"),
    settingSoundValue: document.getElementById("setting-sound-value"),
    settingFullscreenValue: document.getElementById("setting-fullscreen-value"),
    vizLStick: document.getElementById("viz-lstick"),
    vizRStick: document.getElementById("viz-rstick"),
    vizButtons: document.getElementById("viz-buttons"),

    infoModal: document.getElementById("info-modal"),
    infoModalTitle: document.getElementById("info-modal-title"),
    infoModalMessage: document.getElementById("info-modal-message"),
    btnInfoClose: document.getElementById("btn-info-close"),

    systemToast: document.getElementById("system-toast")
  };

  // App State
  const state = {
    mode: "home",
    games: [],
    categories: [
      { id: "all", label: "전체" },
      { id: "favorites", label: "즐겨찾기" }
    ],
    loading: true,
    categoryIndex: 0,
    selectedGameIndex: 0,
    settingsIndex: 0,
    overlayIndex: 0,
    activeGame: null,
    favorites: loadFavorites(),
    scheme: loadScheme(),
    userSelectedScheme: Boolean(localStorage.getItem(STORAGE_KEYS.scheme)),
    toastTimer: null
  };

  const sound = new window.ConsoleSound();
  sound.enabled = loadSoundEnabled();

  // =========================================
  // Persistence Helpers
  // =========================================
  function loadFavorites() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.favorites);
      const parsed = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch {
      return new Set();
    }
  }

  function saveFavorites() {
    try {
      localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify([...state.favorites]));
    } catch {}
  }

  function loadSoundEnabled() {
    try {
      const val = localStorage.getItem(STORAGE_KEYS.sound);
      return val === null ? true : val === "true";
    } catch {
      return true;
    }
  }

  function loadScheme() {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.scheme);
      return saved && SCHEMES[saved] ? saved : "xbox";
    } catch {
      return "xbox";
    }
  }

  // =========================================
  // Dynamic Folder Loading
  // =========================================
  function rebuildCategories() {
    const customMap = new Map();
    for (const game of state.games) {
      if (game.category && game.category !== "game" && game.category !== "all" && game.category !== "favorites") {
        if (!customMap.has(game.category)) {
          customMap.set(game.category, game.categoryLabel || game.category);
        }
      }
    }

    const nextCategories = [{ id: "all", label: "전체" }];
    for (const [id, label] of customMap.entries()) {
      nextCategories.push({ id, label });
    }
    nextCategories.push({ id: "favorites", label: "즐겨찾기" });

    const prevCatId = state.categories[state.categoryIndex]?.id || "all";
    state.categories = nextCategories;
    const preservedIdx = nextCategories.findIndex((c) => c.id === prevCatId);
    state.categoryIndex = preservedIdx >= 0 ? preservedIdx : 0;
  }

  async function refreshGames(showFeedback = false) {
    state.loading = true;
    const prevSelectedId = getSelectedGame()?.id || null;

    const loaded = await window.GamesLoader.load();
    state.games = Array.isArray(loaded) ? loaded : [];
    state.loading = false;

    rebuildCategories();

    const filtered = getFilteredGames();
    if (prevSelectedId) {
      const idx = filtered.findIndex((g) => g.id === prevSelectedId);
      state.selectedGameIndex = idx >= 0 ? idx : 0;
    } else {
      state.selectedGameIndex = 0;
    }

    renderAll();

    if (showFeedback) {
      sound.tab();
      showToast(`게임 목록을 불러왔습니다 (${state.games.length}개)`);
    }
  }

  // =========================================
  // Helpers
  // =========================================
  function getFilteredGames() {
    const cat = state.categories[state.categoryIndex] || state.categories[0];
    if (!cat || cat.id === "all") return state.games;
    if (cat.id === "favorites") {
      return state.games.filter((g) => state.favorites.has(g.id));
    }
    return state.games.filter((g) => g.category === cat.id);
  }

  function getSelectedGame() {
    const list = getFilteredGames();
    if (!list.length) return null;
    if (state.selectedGameIndex >= list.length) {
      state.selectedGameIndex = list.length - 1;
    }
    if (state.selectedGameIndex < 0) {
      state.selectedGameIndex = 0;
    }
    return list[state.selectedGameIndex];
  }

  function showToast(message, duration = 2000) {
    el.systemToast.textContent = message;
    el.systemToast.classList.remove("hidden");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      el.systemToast.classList.add("hidden");
    }, duration);
  }

  function applyPromptScheme(schemeKey) {
    const scheme = SCHEMES[schemeKey] || SCHEMES.xbox;
    state.scheme = schemeKey;
    document.querySelectorAll("[data-prompt]").forEach((node) => {
      const key = node.getAttribute("data-prompt");
      if (scheme[key]) {
        node.textContent = scheme[key];
      }
    });
    el.settingLayoutValue.textContent = scheme.name;
  }

  function updateSoundUI() {
    el.soundToggleBtn.textContent = sound.enabled ? "사운드 켜짐" : "사운드 꺼짐";
    el.settingSoundValue.textContent = sound.enabled ? "켜짐" : "꺼짐";
  }

  function updateFullscreenUI() {
    el.settingFullscreenValue.textContent = document.fullscreenElement ? "켜짐" : "꺼짐";
  }

  function updateClock() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    el.clock.textContent = `${hh}:${mm}`;
  }

  // =========================================
  // Rendering
  // =========================================
  function renderCategories() {
    el.categoryTabs.innerHTML = "";
    state.categories.forEach((cat, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "category-tab" + (idx === state.categoryIndex ? " active" : "");
      btn.role = "tab";
      btn.ariaSelected = String(idx === state.categoryIndex);
      btn.textContent = cat.label;
      btn.addEventListener("click", () => {
        if (state.categoryIndex !== idx) {
          state.categoryIndex = idx;
          state.selectedGameIndex = 0;
          sound.tab();
          renderAll();
        }
      });
      el.categoryTabs.appendChild(btn);
    });
  }

  function renderGameCards() {
    const games = getFilteredGames();
    const currentCat = state.categories[state.categoryIndex] || state.categories[0];
    el.libraryHeading.textContent = `${currentCat.label} 게임`;

    el.gameTrack.innerHTML = "";

    if (state.loading) {
      el.libraryCounter.textContent = "...";
      const loadingBox = document.createElement("div");
      loadingBox.className = "empty-library";
      loadingBox.innerHTML = `
        <strong>게임 목록을 불러오는 중...</strong>
        <span>잠시만 기다려 주세요.</span>
      `;
      el.gameTrack.appendChild(loadingBox);
      renderHero(null);
      return;
    }

    if (!games.length) {
      el.libraryCounter.textContent = "0 / 0";
      const empty = document.createElement("div");
      empty.className = "empty-library";
      if (currentCat.id === "favorites") {
        empty.innerHTML = `
          <strong>즐겨찾기한 게임이 없습니다</strong>
          <span>전체 목록에서 X 버튼으로 즐겨찾기를 추가해 보세요.</span>
        `;
      } else {
        empty.innerHTML = `
          <strong>등록된 게임이 없습니다</strong>
          <span>새 게임이 추가되면 여기에 표시됩니다.</span>
        `;
      }
      el.gameTrack.appendChild(empty);
      renderHero(null);
      return;
    }

    if (state.selectedGameIndex >= games.length) {
      state.selectedGameIndex = games.length - 1;
    }
    el.libraryCounter.textContent = `${state.selectedGameIndex + 1} / ${games.length}`;

    games.forEach((game, idx) => {
      const isFocused = idx === state.selectedGameIndex;
      const isFav = state.favorites.has(game.id);

      const card = document.createElement("button");
      card.type = "button";
      card.className = `game-card${isFocused ? " focused" : ""}`;
      card.style.setProperty("--card-bg", game.cardColor || "#131c31");
      card.setAttribute("role", "option");
      card.setAttribute("aria-selected", String(isFocused));

      card.innerHTML = `
        <div class="game-card-top">
          <span class="game-card-genre">${game.categoryLabel || "GAME"}</span>
          ${isFav ? '<span class="card-fav-tag">즐겨찾기</span>' : ""}
        </div>
        <div class="game-card-bottom">
          <span class="game-card-title">${game.title}</span>
          <span class="game-card-players">${game.players || "1P"}</span>
        </div>
      `;

      card.addEventListener("click", () => {
        if (state.selectedGameIndex === idx) {
          activateSelectedGame();
        } else {
          state.selectedGameIndex = idx;
          sound.move();
          renderAll();
        }
      });

      el.gameTrack.appendChild(card);
    });

    const focusedCard = el.gameTrack.children[state.selectedGameIndex];
    if (focusedCard) {
      focusedCard.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
        inline: "center"
      });
    }

    renderHero(games[state.selectedGameIndex]);
  }

  function renderHero(game) {
    if (!game) {
      const currentCat = state.categories[state.categoryIndex] || state.categories[0];
      el.heroCategory.textContent = "GAMES";
      el.heroPlayers.textContent = "-";
      el.heroFavBadge.classList.add("hidden");
      if (state.loading) {
        el.heroTitle.textContent = "불러오는 중";
        el.heroDesc.textContent = "게임 목록을 불러오고 있습니다.";
      } else if (currentCat.id === "favorites") {
        el.heroTitle.textContent = "즐겨찾기한 게임이 없습니다";
        el.heroDesc.textContent = "전체 목록에서 마음에 드는 게임을 즐겨찾기에 추가해 보세요.";
      } else {
        el.heroTitle.textContent = "등록된 게임이 없습니다";
        el.heroDesc.textContent = "플레이할 게임이 준비되면 이곳에서 바로 시작할 수 있습니다.";
      }
      el.playLabel.textContent = "게임 시작";
      el.favLabel.textContent = "즐겨찾기";
      return;
    }

    const isFav = state.favorites.has(game.id);

    document.documentElement.style.setProperty("--accent", game.accent || "#38bdf8");
    document.documentElement.style.setProperty("--accent-secondary", game.accentSecondary || "#818cf8");
    document.documentElement.style.setProperty("--accent-glow", hexToRgba(game.accent || "#38bdf8", 0.42));

    el.heroCategory.textContent = game.categoryLabel || "GAME";
    el.heroPlayers.textContent = game.players || "1P";
    el.heroFavBadge.classList.toggle("hidden", !isFav);

    el.heroTitle.textContent = game.title;
    el.heroDesc.textContent = game.description;

    el.playLabel.textContent = "게임 시작";
    el.favLabel.textContent = isFav ? "즐겨찾기 해제" : "즐겨찾기 추가";
  }

  function hexToRgba(hex, alpha) {
    const clean = hex.replace("#", "");
    if (clean.length !== 6) return `rgba(56, 189, 248, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function renderAll() {
    renderCategories();
    renderGameCards();
  }

  function renderSettingsFocus() {
    el.settingsMenuItems.forEach((item, idx) => {
      item.classList.toggle("focused", idx === state.settingsIndex);
    });
  }

  function renderOverlayFocus() {
    el.overlayMenuItems.forEach((item, idx) => {
      item.classList.toggle("focused", idx === state.overlayIndex);
    });
  }

  function initVisualizerButtons() {
    el.vizButtons.innerHTML = "";
    BUTTON_LABELS.forEach((label) => {
      const chip = document.createElement("div");
      chip.className = "viz-btn";
      chip.textContent = label;
      el.vizButtons.appendChild(chip);
    });
  }

  function updateVisualizer(gp) {
    if (state.mode !== "settings") return;
    if (!gp) {
      el.vizLStick.style.left = "50%";
      el.vizLStick.style.top = "50%";
      el.vizRStick.style.left = "50%";
      el.vizRStick.style.top = "50%";
      Array.from(el.vizButtons.children).forEach((node) => node.classList.remove("active"));
      return;
    }

    const lx = Math.max(-1, Math.min(1, gp.axes[0] || 0));
    const ly = Math.max(-1, Math.min(1, gp.axes[1] || 0));
    const rx = Math.max(-1, Math.min(1, gp.axes[2] || 0));
    const ry = Math.max(-1, Math.min(1, gp.axes[3] || 0));

    el.vizLStick.style.left = `${50 + lx * 34}%`;
    el.vizLStick.style.top = `${50 + ly * 34}%`;
    el.vizRStick.style.left = `${50 + rx * 34}%`;
    el.vizRStick.style.top = `${50 + ry * 34}%`;

    const nodes = el.vizButtons.children;
    for (let i = 0; i < nodes.length; i++) {
      const btn = gp.buttons[i];
      const active = Boolean(btn && (btn.pressed || btn.value > 0.5));
      nodes[i].classList.toggle("active", active);
    }
  }

  // =========================================
  // Game Execution & Modals
  // =========================================
  function activateSelectedGame() {
    const game = getSelectedGame();
    if (!game) {
      sound.error();
      return;
    }

    if (game.hasEntry === false) {
      sound.error();
      openInfoModal(game);
      return;
    }

    launchGame(game);
  }

  function launchGame(game) {
    sound.launch();
    state.activeGame = game;
    state.mode = "playing";
    input.setInGamePassthrough(true);

    el.overlayGameTitle.textContent = game.title;
    el.ingameOverlay.classList.add("hidden");
    el.gameStage.classList.remove("hidden");
    el.gameStage.setAttribute("aria-hidden", "false");

    el.gameFrame.src = game.url;
    el.gameFrame.onload = () => {
      focusGameFrame();
      attachIframeKeyBridge();
    };
  }

  function focusGameFrame() {
    try {
      el.gameFrame.focus();
      el.gameFrame.contentWindow?.focus();
    } catch {}
  }

  function attachIframeKeyBridge() {
    try {
      const win = el.gameFrame.contentWindow;
      if (!win) return;
      win.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          toggleInGameOverlay();
        }
      });
    } catch {}
  }

  function toggleInGameOverlay() {
    if (state.mode === "playing") {
      sound.confirm();
      state.mode = "ingame-menu";
      state.overlayIndex = 0;
      input.setInGamePassthrough(false);
      el.ingameOverlay.classList.remove("hidden");
      renderOverlayFocus();
    } else if (state.mode === "ingame-menu") {
      resumeGame();
    }
  }

  function resumeGame() {
    sound.cancel();
    state.mode = "playing";
    el.ingameOverlay.classList.add("hidden");
    input.setInGamePassthrough(true);
    focusGameFrame();
  }

  function restartGame() {
    if (!state.activeGame || !state.activeGame.url) return;
    sound.launch();
    state.mode = "playing";
    el.ingameOverlay.classList.add("hidden");
    input.setInGamePassthrough(true);
    el.gameFrame.src = "about:blank";
    setTimeout(() => {
      if (state.activeGame && state.activeGame.url) {
        el.gameFrame.src = state.activeGame.url;
      }
    }, 40);
  }

  function exitGameToHome() {
    sound.cancel();
    state.activeGame = null;
    state.mode = "home";
    input.setInGamePassthrough(false);
    el.ingameOverlay.classList.add("hidden");
    el.gameStage.classList.add("hidden");
    el.gameStage.setAttribute("aria-hidden", "true");
    el.gameFrame.src = "about:blank";
    window.focus();
  }

  function executeOverlayAction(action) {
    switch (action) {
      case "resume":
        resumeGame();
        break;
      case "restart":
        restartGame();
        break;
      case "fullscreen":
        toggleFullscreen();
        break;
      case "exit":
        exitGameToHome();
        break;
    }
  }

  function openSettingsModal() {
    sound.confirm();
    state.mode = "settings";
    state.settingsIndex = 0;
    updateSoundUI();
    updateFullscreenUI();
    el.settingsModal.classList.remove("hidden");
    renderSettingsFocus();
  }

  function closeSettingsModal() {
    sound.cancel();
    state.mode = "home";
    el.settingsModal.classList.add("hidden");
  }

  function executeSettingsAction(action) {
    switch (action) {
      case "refresh":
        closeSettingsModal();
        refreshGames(true);
        break;
      case "layout": {
        const nextIdx = (SCHEME_ORDER.indexOf(state.scheme) + 1) % SCHEME_ORDER.length;
        const nextScheme = SCHEME_ORDER[nextIdx];
        state.userSelectedScheme = true;
        try {
          localStorage.setItem(STORAGE_KEYS.scheme, nextScheme);
        } catch {}
        applyPromptScheme(nextScheme);
        sound.tab();
        break;
      }
      case "sound":
        toggleSound();
        break;
      case "fullscreen":
        toggleFullscreen();
        break;
      case "close":
        closeSettingsModal();
        break;
    }
  }

  function openInfoModal(game) {
    state.mode = "info";
    el.infoModalTitle.textContent = game.title || "안내";
    el.infoModalMessage.textContent = "현재 준비 중인 게임입니다. 잠시 후 다시 이용해 주세요.";
    el.infoModal.classList.remove("hidden");
  }

  function closeInfoModal() {
    sound.cancel();
    state.mode = "home";
    el.infoModal.classList.add("hidden");
  }

  function toggleFavoriteSelected() {
    const game = getSelectedGame();
    if (!game) return;
    if (state.favorites.has(game.id)) {
      state.favorites.delete(game.id);
      sound.cancel();
      showToast(`"${game.title}" 즐겨찾기 해제`);
    } else {
      state.favorites.add(game.id);
      sound.favorite();
      showToast(`"${game.title}" 즐겨찾기 추가`);
    }
    saveFavorites();
    renderGameCards();
  }

  function toggleSound() {
    sound.enabled = !sound.enabled;
    try {
      localStorage.setItem(STORAGE_KEYS.sound, String(sound.enabled));
    } catch {}
    updateSoundUI();
    if (sound.enabled) {
      sound.confirm();
      showToast("UI 효과음 켜짐");
    } else {
      showToast("UI 효과음 꺼짐");
    }
  }

  function toggleFullscreen() {
    sound.tab();
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {
        showToast("브라우저가 전체 화면 전환을 차단했습니다.");
      });
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  function switchCategory(delta) {
    if (state.categories.length <= 1) return;
    const next = (state.categoryIndex + delta + state.categories.length) % state.categories.length;
    if (next !== state.categoryIndex) {
      state.categoryIndex = next;
      state.selectedGameIndex = 0;
      sound.tab();
      renderAll();
    }
  }

  // =========================================
  // Unified Input Dispatch (Gamepad + Keyboard)
  // =========================================
  const input = new window.InputController({
    onSchemeDetected: (scheme) => {
      if (!state.userSelectedScheme && scheme && SCHEMES[scheme]) {
        applyPromptScheme(scheme);
      }
    },

    onRawState: (gp) => {
      updateVisualizer(gp);
    },

    onExitGame: () => {
      if (state.mode === "playing" || state.mode === "ingame-menu") {
        exitGameToHome();
      }
    },

    onSystemMenu: () => {
      if (state.mode === "playing" || state.mode === "ingame-menu") {
        toggleInGameOverlay();
      } else if (state.mode === "home") {
        openSettingsModal();
      } else if (state.mode === "settings") {
        closeSettingsModal();
      }
    },

    onDirection: (dir) => {
      if (state.mode === "home") {
        const games = getFilteredGames();
        if (!games.length) return;
        if (dir === "left") {
          state.selectedGameIndex = (state.selectedGameIndex - 1 + games.length) % games.length;
          sound.move();
          renderGameCards();
        } else if (dir === "right") {
          state.selectedGameIndex = (state.selectedGameIndex + 1) % games.length;
          sound.move();
          renderGameCards();
        } else if (dir === "up") {
          switchCategory(-1);
        } else if (dir === "down") {
          switchCategory(1);
        }
        return;
      }

      if (state.mode === "settings") {
        const total = el.settingsMenuItems.length;
        if (dir === "up") {
          state.settingsIndex = (state.settingsIndex - 1 + total) % total;
          sound.move();
          renderSettingsFocus();
        } else if (dir === "down") {
          state.settingsIndex = (state.settingsIndex + 1) % total;
          sound.move();
          renderSettingsFocus();
        }
        return;
      }

      if (state.mode === "ingame-menu") {
        const total = el.overlayMenuItems.length;
        if (dir === "up") {
          state.overlayIndex = (state.overlayIndex - 1 + total) % total;
          sound.move();
          renderOverlayFocus();
        } else if (dir === "down") {
          state.overlayIndex = (state.overlayIndex + 1) % total;
          sound.move();
          renderOverlayFocus();
        }
      }
    },

    onAction: (action) => {
      if (action === "mute") {
        toggleSound();
        return;
      }

      if (state.mode === "home") {
        switch (action) {
          case "confirm":
          case "start":
            activateSelectedGame();
            break;
          case "actionX":
            toggleFavoriteSelected();
            break;
          case "actionY":
            openSettingsModal();
            break;
          case "lb":
            switchCategory(-1);
            break;
          case "rb":
            switchCategory(1);
            break;
        }
        return;
      }

      if (state.mode === "settings") {
        if (action === "cancel" || action === "actionY") {
          closeSettingsModal();
        } else if (action === "confirm") {
          const item = el.settingsMenuItems[state.settingsIndex];
          executeSettingsAction(item?.dataset.settingsAction);
        }
        return;
      }

      if (state.mode === "info") {
        if (action === "confirm" || action === "cancel") {
          closeInfoModal();
        }
        return;
      }

      if (state.mode === "ingame-menu") {
        if (action === "cancel") {
          resumeGame();
        } else if (action === "confirm") {
          const item = el.overlayMenuItems[state.overlayIndex];
          executeOverlayAction(item?.dataset.overlayAction);
        }
      }
    }
  });

  // =========================================
  // Mouse / Click Event Bindings & PostMessage Bridge
  // =========================================
  el.playBtn.addEventListener("click", activateSelectedGame);
  el.favBtn.addEventListener("click", toggleFavoriteSelected);
  el.settingsBtn.addEventListener("click", openSettingsModal);
  el.topSettingsBtn.addEventListener("click", openSettingsModal);
  el.refreshGamesBtn.addEventListener("click", () => refreshGames(true));
  el.soundToggleBtn.addEventListener("click", toggleSound);
  el.btnInfoClose.addEventListener("click", closeInfoModal);

  window.addEventListener("keydown", (e) => {
    if (state.mode === "home" && (e.key === "r" || e.key === "R")) {
      e.preventDefault();
      refreshGames(true);
    }
  });

  el.settingsMenuItems.forEach((item, idx) => {
    item.addEventListener("mouseenter", () => {
      state.settingsIndex = idx;
      renderSettingsFocus();
    });
    item.addEventListener("click", () => {
      executeSettingsAction(item.dataset.settingsAction);
    });
  });

  el.overlayMenuItems.forEach((item, idx) => {
    item.addEventListener("mouseenter", () => {
      state.overlayIndex = idx;
      renderOverlayFocus();
    });
    item.addEventListener("click", () => {
      executeOverlayAction(item.dataset.overlayAction);
    });
  });

  document.addEventListener("fullscreenchange", updateFullscreenUI);

  window.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || typeof data !== "object") return;
    if (data.type === "ARCADE_OPEN_MENU") {
      if (state.mode === "playing") toggleInGameOverlay();
    } else if (data.type === "ARCADE_EXIT_GAME") {
      if (state.mode === "playing" || state.mode === "ingame-menu") {
        exitGameToHome();
      }
    }
  });

  // =========================================
  // Boot
  // =========================================
  initVisualizerButtons();
  applyPromptScheme(state.scheme);
  updateSoundUI();
  updateFullscreenUI();
  updateClock();
  setInterval(updateClock, 15000);
  renderAll();
  refreshGames(false);
  input.start();
})();
