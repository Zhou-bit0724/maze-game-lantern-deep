// Keyboard and mouse, translated into game intents. Held keys are tracked
// as a stack so the most recent direction wins and turning feels instant.

const KEY_DIRS = {
  ArrowUp: { dx: 0, dy: -1 }, KeyW: { dx: 0, dy: -1 },
  ArrowDown: { dx: 0, dy: 1 }, KeyS: { dx: 0, dy: 1 },
  ArrowLeft: { dx: -1, dy: 0 }, KeyA: { dx: -1, dy: 0 },
  ArrowRight: { dx: 1, dy: 0 }, KeyD: { dx: 1, dy: 0 },
};

export function attachInput(canvas, handlers) {
  const held = [];

  window.addEventListener('keydown', (event) => {
    // One-shot actions ignore key auto-repeat, so holding Space cannot
    // drain every compass spark and holding P cannot flicker pause.
    if (event.repeat && !KEY_DIRS[event.code]) { event.preventDefault(); return; }
    if (event.code === 'Space') { event.preventDefault(); handlers.onCompass(); return; }
    if (event.code === 'KeyP' || event.code === 'Escape') { handlers.onPauseToggle(); return; }
    if (event.code === 'KeyR') { handlers.onRestart(); return; }
    if (event.code === 'KeyM') { handlers.onMuteToggle(); return; }
    if (event.code === 'Enter') { handlers.onConfirm(); return; }
    const dir = KEY_DIRS[event.code];
    if (!dir) return;
    event.preventDefault();
    if (!held.includes(event.code)) held.push(event.code);
    handlers.onDirection(dir);
  });

  window.addEventListener('keyup', (event) => {
    const i = held.indexOf(event.code);
    if (i >= 0) held.splice(i, 1);
  });

  window.addEventListener('blur', () => { held.length = 0; });

  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    handlers.onCanvasPoint(event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height);
  });

  return {
    // The direction currently held, most recent key first, or null.
    heldDirection() {
      for (let i = held.length - 1; i >= 0; i--) {
        if (KEY_DIRS[held[i]]) return KEY_DIRS[held[i]];
      }
      return null;
    },
    clearHeld() { held.length = 0; },
  };
}
