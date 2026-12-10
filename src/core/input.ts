import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config';

export class InputManager {
  private keysDown = new Set<string>();
  private keysPressed = new Set<string>();
  public mouseX = LOGICAL_WIDTH / 2;
  public mouseY = LOGICAL_HEIGHT / 2;
  public mouseClicked = false;
  public mouseDown = false;
  public mouseReleased = false;
  public rightClicked = false;
  private canvas: HTMLCanvasElement;
  private onAnyKeyCallback: ((code: string) => void) | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    canvas.addEventListener('mousemove', this.handleMouseMove);
    canvas.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  public captureNextKey(cb: (code: string) => void): void {
    this.onAnyKeyCallback = cb;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
      return;
    }

    if (
      e.code === 'Tab' ||
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if (this.onAnyKeyCallback && !e.repeat) {
      const cb = this.onAnyKeyCallback;
      this.onAnyKeyCallback = null;
      cb(e.code);
      return;
    }

    if (!this.keysDown.has(e.code)) {
      this.keysPressed.add(e.code);
    }
    this.keysDown.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keysDown.clear();
    this.keysPressed.clear();
    this.mouseDown = false;
  };

  private updateMousePos(e: MouseEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.mouseX = ((e.clientX - rect.left) / rect.width) * LOGICAL_WIDTH;
    this.mouseY = ((e.clientY - rect.top) / rect.height) * LOGICAL_HEIGHT;
  }

  private handleMouseMove = (e: MouseEvent): void => {
    this.updateMousePos(e);
  };

  private handleMouseDown = (e: MouseEvent): void => {
    this.updateMousePos(e);
    if (e.button === 0) {
      this.mouseClicked = true;
      this.mouseDown = true;
    }
    if (e.button === 2) this.rightClicked = true;
  };

  private handleMouseUp = (e: MouseEvent): void => {
    this.updateMousePos(e);
    if (e.button === 0) {
      this.mouseDown = false;
      this.mouseReleased = true;
    }
  };

  public isDown(code: string): boolean {
    if (code === 'ShiftLeft') {
      return this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight');
    }
    if (code === 'KeyA' && this.keysDown.has('ArrowLeft')) return true;
    if (code === 'KeyD' && this.keysDown.has('ArrowRight')) return true;
    if (code === 'KeyW' && this.keysDown.has('ArrowUp')) return true;
    if (code === 'KeyS' && this.keysDown.has('ArrowDown')) return true;
    return this.keysDown.has(code);
  }

  public wasPressed(code: string): boolean {
    if (code === 'ShiftLeft') {
      return this.keysPressed.has('ShiftLeft') || this.keysPressed.has('ShiftRight');
    }
    if (code === 'KeyA' && this.keysPressed.has('ArrowLeft')) return true;
    if (code === 'KeyD' && this.keysPressed.has('ArrowRight')) return true;
    if (code === 'KeyW' && this.keysPressed.has('ArrowUp')) return true;
    if (code === 'KeyS' && this.keysPressed.has('ArrowDown')) return true;
    return this.keysPressed.has(code);
  }

  public isMouseIn(x: number, y: number, w: number, h: number): boolean {
    return this.mouseX >= x && this.mouseX <= x + w && this.mouseY >= y && this.mouseY <= y + h;
  }

  public clearKeyPresses(): void {
    this.keysPressed.clear();
  }

  public endFrame(): void {
    this.keysPressed.clear();
    this.mouseClicked = false;
    this.mouseReleased = false;
    this.rightClicked = false;
  }
}
