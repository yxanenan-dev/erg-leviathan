/**
 * Unified InputManager tracking keyboard actions (WASD, Space, Shift, E, F, P, M, R),
 * native Pointer Lock API raw mouse look (with spike clamping), and optional wheel zoom bias.
 * Drag-to-look is completely removed in favor of true in-game Pointer Lock control.
 */
export class InputManager {
  /**
   * @param {HTMLElement} [targetElement]
   */
  constructor(targetElement = document.body) {
    this._target = targetElement;
    /** @type {Set<string>} */
    this._held = new Set();
    /** @type {Set<string>} */
    this._justPressed = new Set();

    this._lookDeltaX = 0;
    this._lookDeltaY = 0;
    this._wheelDelta = 0;
    this._isPointerLocked = false;
    this._pointerLockEnabled = false;
    this._disposed = false;

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onMouseMove = this._onMouseMove.bind(this);
    this._onMouseDown = this._onMouseDown.bind(this);
    this._onWheel = this._onWheel.bind(this);
    this._onPointerLockChange = this._onPointerLockChange.bind(this);
    this._onPointerLockError = this._onPointerLockError.bind(this);
    this._onBlur = this._onBlur.bind(this);
    this._onVisibilityChange = this._onVisibilityChange.bind(this);

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('visibilitychange', this._onVisibilityChange);
    document.addEventListener('pointerlockchange', this._onPointerLockChange);
    document.addEventListener('pointerlockerror', this._onPointerLockError);
    if (this._target) {
      this._target.addEventListener('mousedown', this._onMouseDown);
      this._target.addEventListener('wheel', this._onWheel, { passive: true });
    }
  }

  /**
   * Maps keyboard event codes to logical input tokens.
   * Note: Escape is reserved for releasing Pointer Lock (browser standard) and resuming from Pause,
   * while KeyP toggles the Pause menu directly.
   * @param {KeyboardEvent} e
   * @returns {string | null}
   */
  _mapCode(e) {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        return 'forward';
      case 'KeyS':
      case 'ArrowDown':
        return 'backward';
      case 'KeyA':
      case 'ArrowLeft':
        return 'left';
      case 'KeyD':
      case 'ArrowRight':
        return 'right';
      case 'Space':
        return 'jump';
      case 'ShiftLeft':
      case 'ShiftRight':
        return 'sprint';
      case 'KeyE':
        return 'stake';
      case 'KeyF':
        return 'hook';
      case 'KeyC':
        return 'driftStep';
      case 'KeyQ':
        return 'apexStance';
      case 'KeyV':
        return 'cameraMode';
      case 'ControlLeft':
      case 'ControlRight':
        return 'crouch';
      case 'KeyP':
        return 'pause';
      case 'Escape':
        return 'escape';
      case 'KeyM':
        return 'mute';
      case 'KeyR':
        return 'reset';
      case 'Enter':
        return 'confirm';
      default:
        return null;
    }
  }

  /** @param {KeyboardEvent} e */
  _onKeyDown(e) {
    const action = this._mapCode(e);
    if (!action) return;

    if (
      action === 'jump' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if (!this._held.has(action)) {
      this._justPressed.add(action);
    }
    this._held.add(action);
  }

  /** @param {KeyboardEvent} e */
  _onKeyUp(e) {
    const action = this._mapCode(e);
    if (!action) return;
    this._held.delete(action);
  }

  /** @param {MouseEvent} e */
  _onMouseDown(e) {
    if (e.button !== 0) return;
    // Ignore clicks on top-right HUD control buttons, links, or modals so they stay cleanly clickable
    if (e.target && e.target.closest && e.target.closest('button, a, input, [data-ui-interactive]')) {
      return;
    }
    if (this._pointerLockEnabled && !this._isPointerLocked) {
      this.requestPointerLock();
    }
  }

  /** @param {MouseEvent} e */
  _onMouseMove(e) {
    if (!this._isPointerLocked) return;
    const rawX = e.movementX || 0;
    const rawY = e.movementY || 0;
    // Clamp rare browser pointer-lock warp spikes (>150px) cleanly
    const dx = Math.max(-150, Math.min(150, rawX));
    const dy = Math.max(-150, Math.min(150, rawY));
    this._lookDeltaX += dx;
    this._lookDeltaY += dy;
  }

  /** @param {WheelEvent} e */
  _onWheel(e) {
    if (!this._pointerLockEnabled) return;
    // Normalize wheel delta subtly for optional camera distance bias without breaking pointer lock
    const delta = Math.max(-120, Math.min(120, e.deltaY || 0));
    this._wheelDelta += delta * 0.005;
  }

  _onPointerLockChange() {
    this._isPointerLocked = document.pointerLockElement === this._target;
    if (!this._isPointerLocked) {
      this._lookDeltaX = 0;
      this._lookDeltaY = 0;
    }
  }

  _onPointerLockError() {
    this._isPointerLocked = document.pointerLockElement === this._target;
  }

  _onBlur() {
    this.clearAll();
  }

  _onVisibilityChange() {
    if (document.hidden) {
      this.clearAll();
    }
  }

  /**
   * Enables or disables automatic canvas click-to-lock (enabled only during active gameplay).
   * @param {boolean} enabled
   */
  setPointerLockEnabled(enabled) {
    this._pointerLockEnabled = Boolean(enabled);
    if (!this._pointerLockEnabled && this._isPointerLocked) {
      this.exitPointerLock();
    }
  }

  /**
   * Requests native Pointer Lock on the 3D canvas element.
   */
  requestPointerLock() {
    if (!this._target || typeof this._target.requestPointerLock !== 'function') return;
    try {
      const promise = this._target.requestPointerLock();
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {});
      }
    } catch {
      // Headless / iframe sandbox fallback without console spam
    }
  }

  exitPointerLock() {
    if (document.pointerLockElement && typeof document.exitPointerLock === 'function') {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore
      }
    }
  }

  /** @returns {boolean} */
  isPointerLocked() {
    return this._isPointerLocked;
  }

  /**
   * Check whether a logical action is currently held.
   * @param {string} action
   * @returns {boolean}
   */
  isDown(action) {
    return this._held.has(action);
  }

  /**
   * Edge-triggered check that consumes the press so holding a key never repeats.
   * @param {string} action
   * @returns {boolean}
   */
  consumeJustPressed(action) {
    if (this._justPressed.has(action)) {
      this._justPressed.delete(action);
      return true;
    }
    return false;
  }

  /**
   * Reads and resets accumulated mouse look deltas into an existing {x, y} object (zero GC).
   * @param {{x: number, y: number}} out
   * @returns {{x: number, y: number}}
   */
  consumeLookDelta(out) {
    out.x = this._lookDeltaX;
    out.y = this._lookDeltaY;
    this._lookDeltaX = 0;
    this._lookDeltaY = 0;
    return out;
  }

  /**
   * Reads and resets accumulated wheel zoom delta (zero GC).
   * @returns {number}
   */
  consumeWheelDelta() {
    const d = this._wheelDelta;
    this._wheelDelta = 0;
    return d;
  }

  /**
   * Clear single-frame edges at the end of a simulation step.
   */
  endFrame() {
    this._justPressed.clear();
  }

  /**
   * Release all held inputs (called on blur, pause, or state transitions).
   */
  clearAll() {
    this._held.clear();
    this._justPressed.clear();
    this._lookDeltaX = 0;
    this._lookDeltaY = 0;
    this._wheelDelta = 0;
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this.exitPointerLock();
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('blur', this._onBlur);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    document.removeEventListener('pointerlockchange', this._onPointerLockChange);
    document.removeEventListener('pointerlockerror', this._onPointerLockError);
    if (this._target) {
      this._target.removeEventListener('mousedown', this._onMouseDown);
      this._target.removeEventListener('wheel', this._onWheel);
    }
    this.clearAll();
  }
}
