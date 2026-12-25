/**
 * Gamepad API + 키보드 통합 입력 컨트롤러
 * - 표준/비표준(Xbox / PlayStation / Nintendo / Generic / HAT D-Pad) 게임패드 지원
 * - 여러 게임패드(가상 HID 포함)가 연결되어 있어도 실제 입력이 들어오는 패드를 자동 인식
 * - 게임 실행 중에는 일반 입력을 게임에 넘기고 런처 메뉴 호출 단축키만 감시
 */

window.PROMPT_SCHEMES = {
  xbox: {
    name: "Xbox (A / B / X / Y)",
    confirm: "A",
    cancel: "B",
    actionX: "X",
    actionY: "Y",
    lb: "LB",
    rb: "RB"
  },
  playstation: {
    name: "PlayStation (✕ / ○ / □ / △)",
    confirm: "✕",
    cancel: "○",
    actionX: "□",
    actionY: "△",
    lb: "L1",
    rb: "R1"
  },
  nintendo: {
    name: "Nintendo (B / A / Y / X)",
    confirm: "B",
    cancel: "A",
    actionX: "Y",
    actionY: "X",
    lb: "L",
    rb: "R"
  }
};

class InputController {
  constructor(callbacks) {
    this.callbacks = callbacks || {};
    this.deadzone = 0.35;
    this.repeatInitialMs = 300;
    this.repeatIntervalMs = 115;

    this.inGamePassthrough = false;
    this.activeGamepadIndex = null;
    this.detectedScheme = "xbox";

    // 패드 인덱스별 이전 버튼 상태 관리
    this.prevButtonsByPad = new Map();
    this.prevComboByPad = new Map();
    this.prevExitComboByPad = new Map();

    this.dirHold = {
      left: { held: false, nextAt: 0 },
      right: { held: false, nextAt: 0 },
      up: { held: false, nextAt: 0 },
      down: { held: false, nextAt: 0 }
    };

    this._rafId = null;
    this._bindEvents();
  }

  start() {
    if (this._rafId !== null) return;
    const loop = (now) => {
      this._pollGamepads(now);
      this._rafId = requestAnimationFrame(loop);
    };
    this._rafId = requestAnimationFrame(loop);
  }

  setInGamePassthrough(enabled) {
    this.inGamePassthrough = Boolean(enabled);
    this._resetDirectionHold();
  }

  _resetDirectionHold() {
    for (const key of Object.keys(this.dirHold)) {
      this.dirHold[key].held = false;
      this.dirHold[key].nextAt = 0;
    }
  }

  _detectSchemeFromId(id = "") {
    const lower = id.toLowerCase();
    if (
      lower.includes("dualsense") ||
      lower.includes("dualshock") ||
      lower.includes("playstation") ||
      lower.includes("054c") ||
      lower.includes("sony")
    ) {
      return "playstation";
    }
    if (
      lower.includes("nintendo") ||
      lower.includes("pro controller") ||
      lower.includes("joy-con") ||
      lower.includes("057e")
    ) {
      return "nintendo";
    }
    return "xbox";
  }

  _getAllGamepads() {
    const raw =
      (typeof navigator.getGamepads === "function" && navigator.getGamepads()) ||
      (typeof navigator.webkitGetGamepads === "function" && navigator.webkitGetGamepads()) ||
      [];
    const list = [];
    for (let i = 0; i < raw.length; i++) {
      if (raw[i] && raw[i].connected !== false) {
        list.push(raw[i]);
      }
    }
    return list;
  }

  _isPressed(gp, index) {
    if (!gp || !gp.buttons || index >= gp.buttons.length) return false;
    const btn = gp.buttons[index];
    if (typeof btn === "number") return btn > 0.5;
    return Boolean(btn && (btn.pressed || btn.touched && btn.value > 0.5 || btn.value > 0.5));
  }

  /**
   * 표준 D-Pad(buttons 12~15) + 좌측 아날로그 스틱(axes 0~1) 판독
   * (비표준 패드의 트리거 축(-1 중립) 오인식을 막기 위해 안전한 축만 사용)
   */
  _readDirections(gp) {
    const axes = gp.axes || [];
    const ax0 = axes[0] || 0;
    const ax1 = axes[1] || 0;

    const left = ax0 < -this.deadzone || this._isPressed(gp, 14);
    const right = ax0 > this.deadzone || this._isPressed(gp, 15);
    const up = ax1 < -this.deadzone || this._isPressed(gp, 12);
    const down = ax1 > this.deadzone || this._isPressed(gp, 13);

    return { left, right, up, down };
  }

  _hasAnyInput(gp) {
    if (!gp) return false;
    for (let i = 0; i < (gp.buttons?.length || 0); i++) {
      if (this._isPressed(gp, i)) return true;
    }
    const dirs = this._readDirections(gp);
    return dirs.left || dirs.right || dirs.up || dirs.down;
  }

  _bindEvents() {
    window.addEventListener("gamepadconnected", (e) => {
      const gp = e.gamepad;
      this.activeGamepadIndex = gp.index;
      this.detectedScheme = this._detectSchemeFromId(gp.id);
      this.callbacks.onSchemeDetected?.(this.detectedScheme);
    });

    window.addEventListener("gamepaddisconnected", (e) => {
      this.prevButtonsByPad.delete(e.gamepad.index);
      this.prevComboByPad.delete(e.gamepad.index);
      this.prevExitComboByPad.delete(e.gamepad.index);
      if (this.activeGamepadIndex === e.gamepad.index) {
        this.activeGamepadIndex = null;
      }
    });

    // 키보드 Fallback
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (this.inGamePassthrough) {
          this.callbacks.onSystemMenu?.();
        } else {
          this.callbacks.onAction?.("cancel");
        }
        return;
      }

      if (this.inGamePassthrough) return;

      switch (e.key) {
        case "ArrowLeft":
        case "a":
        case "A":
          e.preventDefault();
          this.callbacks.onDirection?.("left");
          break;
        case "ArrowRight":
        case "d":
        case "D":
          e.preventDefault();
          this.callbacks.onDirection?.("right");
          break;
        case "ArrowUp":
        case "w":
        case "W":
          e.preventDefault();
          this.callbacks.onDirection?.("up");
          break;
        case "ArrowDown":
        case "s":
        case "S":
          e.preventDefault();
          this.callbacks.onDirection?.("down");
          break;
        case "Enter":
        case " ":
          e.preventDefault();
          this.callbacks.onAction?.("confirm");
          break;
        case "Backspace":
          e.preventDefault();
          this.callbacks.onAction?.("cancel");
          break;
        case "f":
        case "F":
        case "x":
        case "X":
          e.preventDefault();
          this.callbacks.onAction?.("actionX");
          break;
        case "y":
        case "Y":
        case "?":
          e.preventDefault();
          this.callbacks.onAction?.("actionY");
          break;
        case "q":
        case "Q":
        case "[":
          e.preventDefault();
          this.callbacks.onAction?.("lb");
          break;
        case "e":
        case "E":
        case "]":
          e.preventDefault();
          this.callbacks.onAction?.("rb");
          break;
        case "Tab":
          e.preventDefault();
          this.callbacks.onAction?.(e.shiftKey ? "lb" : "rb");
          break;
        case "m":
        case "M":
          e.preventDefault();
          this.callbacks.onAction?.("mute");
          break;
      }
    });
  }

  _pollGamepads(now) {
    const pads = this._getAllGamepads();
    if (!pads.length) {
      this._resetDirectionHold();
      this.callbacks.onRawState?.(null);
      return;
    }

    // 실제 입력이 발생한 패드를 최우선으로 활성화 (가상 HID가 index 0을 점유하는 문제 해결)
    for (const pad of pads) {
      if (this._hasAnyInput(pad)) {
        if (this.activeGamepadIndex !== pad.index) {
          this.activeGamepadIndex = pad.index;
          this.detectedScheme = this._detectSchemeFromId(pad.id);
          this.callbacks.onSchemeDetected?.(this.detectedScheme);
        }
        break;
      }
    }

    const activePad =
      pads.find((p) => p.index === this.activeGamepadIndex) || pads[0];
    this.activeGamepadIndex = activePad.index;

    // 실시간 입력 테스터 전달
    this.callbacks.onRawState?.(activePad);

    // 1) 모든 연결 패드에서 게임 즉시 나가기(Start + RB/R1) 및 시스템 메뉴(Select + Start / Home) 감시
    let triggeredExit = false;
    let triggeredMenu = false;
    for (const gp of pads) {
      const selectHeld = this._isPressed(gp, 8);
      const startHeld = this._isPressed(gp, 9);
      const rbHeld = this._isPressed(gp, 5);
      const guideHeld = this._isPressed(gp, 16);

      const exitComboHeld = startHeld && rbHeld;
      const prevExitCombo = this.prevExitComboByPad.get(gp.index) || false;
      if (exitComboHeld && !prevExitCombo) {
        triggeredExit = true;
      }
      this.prevExitComboByPad.set(gp.index, exitComboHeld);

      const comboHeld = (selectHeld && startHeld) || guideHeld;
      const prevCombo = this.prevComboByPad.get(gp.index) || false;
      if (comboHeld && !prevCombo) {
        triggeredMenu = true;
      }
      this.prevComboByPad.set(gp.index, comboHeld);
    }

    if (triggeredExit) {
      this.callbacks.onExitGame?.();
      for (const gp of pads) this._snapshotButtons(gp);
      return;
    }

    if (triggeredMenu) {
      this.callbacks.onSystemMenu?.();
      for (const gp of pads) this._snapshotButtons(gp);
      return;
    }

    // 게임 실행 중에는 일반 입력을 게임에 양보
    if (this.inGamePassthrough) {
      for (const gp of pads) this._snapshotButtons(gp);
      return;
    }

    // 2) 방향 입력 처리 (모든 연결 패드 OR 합산)
    const dirState = { left: false, right: false, up: false, down: false };
    for (const gp of pads) {
      const d = this._readDirections(gp);
      if (d.left) dirState.left = true;
      if (d.right) dirState.right = true;
      if (d.up) dirState.up = true;
      if (d.down) dirState.down = true;
    }

    for (const dir of ["left", "right", "up", "down"]) {
      const hold = this.dirHold[dir];
      if (dirState[dir]) {
        if (!hold.held) {
          hold.held = true;
          hold.nextAt = now + this.repeatInitialMs;
          this.callbacks.onDirection?.(dir);
        } else if (now >= hold.nextAt) {
          hold.nextAt = now + this.repeatIntervalMs;
          this.callbacks.onDirection?.(dir);
        }
      } else {
        hold.held = false;
        hold.nextAt = 0;
      }
    }

    // 3) 액션 버튼 엣지 트리거 (모든 연결 패드 체크)
    //    물리 버튼 기준: A = buttons[1], B = buttons[2], X = buttons[0], Y = buttons[3]
    const buttonActionMap = [
      [1, "confirm"],
      [2, "cancel"],
      [0, "actionX"],
      [3, "actionY"],
      [4, "lb"],
      [5, "rb"],
      [9, "start"]
    ];

    for (const gp of pads) {
      const prev = this.prevButtonsByPad.get(gp.index) || [];
      for (const [btnIndex, actionName] of buttonActionMap) {
        const pressed = this._isPressed(gp, btnIndex);
        const wasPressed = Boolean(prev[btnIndex]);
        if (pressed && !wasPressed) {
          this.callbacks.onAction?.(actionName);
        }
      }
      this._snapshotButtons(gp);
    }
  }

  _snapshotButtons(gp) {
    const arr = [];
    const len = gp.buttons?.length || 0;
    for (let i = 0; i < len; i++) {
      arr[i] = this._isPressed(gp, i);
    }
    this.prevButtonsByPad.set(gp.index, arr);
  }
}

window.InputController = InputController;
