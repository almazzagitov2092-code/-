/**
 * Unified Input Manager bridging Desktop Keyboard/Mouse (PointerLock + Click-Drag orbit)
 * and Mobile Multi-Touch (Virtual Joystick + Gothic Action Buttons + Upper-Screen Camera Drag).
 */

export class InputManager {
  constructor(canvasEl, callbacks = {}) {
    this.canvasEl = canvasEl;
    this.callbacks = callbacks; // { onCameraDelta, onPauseToggle, onMuteToggle, onUnlockAudio }

    this.keys = new Set();
    this.edges = {
      attack: false,
      parry: false,
      dash: false,
      cannon: false,
      crossbow: false,
      knives: false,
      berserk: false,
      execute: false,
    };

    // Mouse camera drag & pointer lock state
    this.isPointerLocked = false;
    this.isMouseDragging = false;
    this.lastMouseX = 0;
    this.lastMouseY = 0;
    this.mouseDownStartX = 0;
    this.mouseDownStartY = 0;
    this.mouseDraggedDist = 0;

    // Virtual Joystick state (mobile bottom-left)
    this.joyActive = false;
    this.joyTouchId = null;
    this.joyCenterX = 0;
    this.joyCenterY = 0;
    this.joyMaxRadius = 46;
    this.joyX = 0;
    this.joyY = 0;

    // Upper-screen camera touch drag (mobile)
    this.camTouchId = null;
    this.camLastX = 0;
    this.camLastY = 0;

    this.enabled = false;
    this._bindDesktopEvents();
    this._bindMobileControls();
  }

  setGameplayEnabled(enabled) {
    this.enabled = enabled;
    if (!enabled) {
      this.clearHeld();
      if (document.pointerLockElement === this.canvasEl) {
        document.exitPointerLock?.();
      }
    }
  }

  clearHeld() {
    this.keys.clear();
    this.isMouseDragging = false;
    this.joyActive = false;
    this.joyTouchId = null;
    this.joyX = 0;
    this.joyY = 0;
    this.camTouchId = null;
    this._updateJoystickThumb(0, 0);
  }

  _bindDesktopEvents() {
    window.addEventListener('keydown', (e) => {
      const code = e.code;

      if (code === 'KeyM') {
        this.callbacks.onMuteToggle?.();
        return;
      }

      if (code === 'Escape' || code === 'KeyP') {
        if (this.callbacks.onPauseToggle?.()) {
          e.preventDefault();
        }
        return;
      }

      if (!this.enabled) return;

      if (
        code === 'Space' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight'
      ) {
        e.preventDefault();
      }

      const wasDown = this.keys.has(code);
      this.keys.add(code);

      if (!wasDown) {
        this.callbacks.onUnlockAudio?.();
        if (code === 'Space') this.edges.dash = true;
        if (code === 'Digit1' || code === 'KeyE') this.edges.cannon = true;
        if (code === 'Digit2' || code === 'KeyQ') this.edges.crossbow = true;
        if (code === 'Digit3' || code === 'KeyF') this.edges.knives = true;
        if (code === 'KeyR') this.edges.berserk = true;
        if (code === 'KeyV') this.edges.execute = true;
        if (code === 'KeyJ') this.edges.attack = true;
        if (code === 'KeyK') this.edges.parry = true;
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    // Release all held keys on blur / tab switch so controls never stick
    window.addEventListener('blur', () => this.clearHeld());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clearHeld();
    });

    document.addEventListener('pointerlockchange', () => {
      this.isPointerLocked = document.pointerLockElement === this.canvasEl;
    });

    this.canvasEl.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvasEl.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      this.callbacks.onUnlockAudio?.();

      if (e.button === 0) {
        this.edges.attack = true;
        this.isMouseDragging = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.mouseDownStartX = e.clientX;
        this.mouseDownStartY = e.clientY;
        this.mouseDraggedDist = 0;
      } else if (e.button === 2) {
        this.edges.parry = true;
      } else if (e.button === 1) {
        e.preventDefault();
        if (!this.isPointerLocked && this.canvasEl.requestPointerLock) {
          try {
            this.canvasEl.requestPointerLock();
          } catch {
            // PointerLock optional
          }
        }
      }
    });

    window.addEventListener('mouseup', () => {
      this.isMouseDragging = false;
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.isPointerLocked) {
        this.callbacks.onCameraDelta?.(e.movementX * 0.0045, e.movementY * 0.0032);
      } else if (this.isMouseDragging) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.mouseDraggedDist += Math.hypot(dx, dy);
        if (this.mouseDraggedDist > 4) {
          this.callbacks.onCameraDelta?.(dx * 0.0065, dy * 0.0042);
        }
      }
    });
  }

  _bindMobileControls() {
    this.joyZone = document.getElementById('mobile-joystick');
    this.joyThumb = document.getElementById('mobile-joystick-thumb');

    if (this.joyZone) {
      this.joyZone.addEventListener(
        'touchstart',
        (e) => {
          if (!this.enabled) return;
          e.preventDefault();
          this.callbacks.onUnlockAudio?.();
          const touch = e.changedTouches[0];
          const rect = this.joyZone.getBoundingClientRect();
          this.joyActive = true;
          this.joyTouchId = touch.identifier;
          this.joyCenterX = rect.left + rect.width * 0.5;
          this.joyCenterY = rect.top + rect.height * 0.5;
          this._updateJoystickFromTouch(touch.clientX, touch.clientY);
        },
        { passive: false }
      );

      this.joyZone.addEventListener(
        'touchmove',
        (e) => {
          if (!this.joyActive) return;
          e.preventDefault();
          for (const t of e.changedTouches) {
            if (t.identifier === this.joyTouchId) {
              this._updateJoystickFromTouch(t.clientX, t.clientY);
              break;
            }
          }
        },
        { passive: false }
      );

      const endJoy = (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier === this.joyTouchId) {
            this.joyActive = false;
            this.joyTouchId = null;
            this.joyX = 0;
            this.joyY = 0;
            this._updateJoystickThumb(0, 0);
            break;
          }
        }
      };
      this.joyZone.addEventListener('touchend', endJoy);
      this.joyZone.addEventListener('touchcancel', endJoy);
    }

    // Upper-screen touch drag rotates camera smoothly
    this.canvasEl.addEventListener(
      'touchstart',
      (e) => {
        if (!this.enabled) return;
        this.callbacks.onUnlockAudio?.();
        for (const t of e.changedTouches) {
          if (this.camTouchId === null && t.identifier !== this.joyTouchId) {
            this.camTouchId = t.identifier;
            this.camLastX = t.clientX;
            this.camLastY = t.clientY;
            break;
          }
        }
      },
      { passive: true }
    );

    this.canvasEl.addEventListener(
      'touchmove',
      (e) => {
        if (!this.enabled || this.camTouchId === null) return;
        for (const t of e.changedTouches) {
          if (t.identifier === this.camTouchId) {
            const dx = t.clientX - this.camLastX;
            const dy = t.clientY - this.camLastY;
            this.camLastX = t.clientX;
            this.camLastY = t.clientY;
            this.callbacks.onCameraDelta?.(dx * 0.008, dy * 0.0045);
            break;
          }
        }
      },
      { passive: true }
    );

    const endCam = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.camTouchId) {
          this.camTouchId = null;
          break;
        }
      }
    };
    this.canvasEl.addEventListener('touchend', endCam);
    this.canvasEl.addEventListener('touchcancel', endCam);

    // Bind mobile gothic action buttons cleanly (supports both touch and mouse tap)
    const buttonMap = [
      ['btn-touch-attack', 'attack'],
      ['btn-touch-dash', 'dash'],
      ['btn-touch-parry', 'parry'],
      ['btn-touch-cannon', 'cannon'],
      ['btn-touch-crossbow', 'crossbow'],
      ['btn-touch-knives', 'knives'],
      ['btn-touch-berserk', 'berserk'],
      ['btn-touch-execute', 'execute'],
    ];

    for (const [id, edgeName] of buttonMap) {
      const btn = document.getElementById(id);
      if (!btn) continue;
      const fire = (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        e.stopPropagation();
        this.callbacks.onUnlockAudio?.();
        this.edges[edgeName] = true;
      };
      btn.addEventListener('touchstart', fire, { passive: false });
      btn.addEventListener('mousedown', fire);
    }
  }

  _updateJoystickFromTouch(clientX, clientY) {
    let dx = clientX - this.joyCenterX;
    let dy = clientY - this.joyCenterY;
    const dist = Math.hypot(dx, dy);
    if (dist > this.joyMaxRadius) {
      dx = (dx / dist) * this.joyMaxRadius;
      dy = (dy / dist) * this.joyMaxRadius;
    }
    this.joyX = dx / this.joyMaxRadius;
    this.joyY = dy / this.joyMaxRadius;
    this._updateJoystickThumb(dx, dy);
  }

  _updateJoystickThumb(dx, dy) {
    if (this.joyThumb) {
      this.joyThumb.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    }
  }

  /**
   * Poll combined movement + consume edge-triggered one-shot combat actions for this tick.
   */
  poll() {
    let moveX = 0;
    let moveY = 0;

    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveY -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveY += 1;

    if (Math.abs(this.joyX) > 0.08 || Math.abs(this.joyY) > 0.08) {
      moveX = this.joyX;
      moveY = this.joyY;
    }

    const snap = {
      moveX,
      moveY,
      attackPressed: this.edges.attack,
      parryPressed: this.edges.parry,
      dashPressed: this.edges.dash,
      cannonPressed: this.edges.cannon,
      crossbowPressed: this.edges.crossbow,
      knivesPressed: this.edges.knives,
      berserkPressed: this.edges.berserk,
      executePressed: this.edges.execute,
    };

    // Consume all one-shot edge triggers
    this.edges.attack = false;
    this.edges.parry = false;
    this.edges.dash = false;
    this.edges.cannon = false;
    this.edges.crossbow = false;
    this.edges.knives = false;
    this.edges.berserk = false;
    this.edges.execute = false;

    return snap;
  }
}
