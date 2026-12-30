import * as THREE from 'three';
import type { GraphicsSettings } from '@/types';

// Owns the WebGLRenderer. Caps pixel ratio and internal resolution for
// low-end hardware per spec §18.

export class Renderer {
  readonly instance: THREE.WebGLRenderer;
  private readonly container: HTMLElement;
  private settings: GraphicsSettings;
  private maxPixelCount: number;
  /** Pixel ratio the quality preset and pixel budget allow, before adaptation. */
  private baseRatio = 1;
  /** Adaptive resolution multiplier in (0, 1]; 1 means native preset ratio. */
  private renderScale = 1;
  private contextLost = false;
  public onContextLost: (() => void) | null = null;
  public onContextRestored: (() => void) | null = null;

  constructor(container: HTMLElement, settings: GraphicsSettings) {
    this.container = container;
    this.settings = settings;
    this.maxPixelCount = settings.maxPixelCount;

    this.instance = new THREE.WebGLRenderer({
      // The default framebuffer is never the one sampled: every frame goes
      // through the composer, so MSAA lives on the composer's render targets
      // instead (see `msaaSamples`). Antialiasing the unused back buffer would
      // only cost memory.
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.instance.setPixelRatio(Math.min(window.devicePixelRatio, settings.pixelRatioCap));
    this.instance.toneMapping = THREE.NeutralToneMapping;
    // OutputPass applies tone mapping + sRGB once across the composer, so the
    // exposure must account for the full chain (lower than a raw renderer pass).
    // Neutral keeps the toon ramp's saturation; ACES was greying sakura and
    // browning the terracotta roofs (DIRECTION.md §7).
    this.instance.toneMappingExposure = 1.0;
    // Explicit sRGB output keeps the warm golden-hour palette from shifting (§1.2).
    this.instance.outputColorSpace = THREE.SRGBColorSpace;
    this.instance.shadowMap.enabled = settings.shadows;
    // In current Three (r186+) PCFShadowMap is the soft PCF path: it reads
    // shadow.radius for edge blur, while PCFSoftShadowMap is deprecated and
    // silently falls back to PCFShadowMap. Keep PCFShadowMap + radius 3 (set in
    // Lighting.ts) so golden-hour shadows stay long, soft and artifact-free.
    this.instance.shadowMap.type = THREE.PCFShadowMap;
    // The sun shadow camera is re-fitted to the player, so an unconditional
    // re-render would redo the whole depth pass every frame. Lighting requests
    // an update explicitly when the anchor or the sun direction actually moves.
    this.instance.shadowMap.autoUpdate = false;

    const { clientWidth, clientHeight } = container;
    // updateStyle must stay true: with `false` the canvas never gets a CSS size
    // and collapses to 0x0 inside a sized container.
    this.instance.setSize(clientWidth, clientHeight);
    this.applyPixelCap();
    // WebGL context loss recovery: a GPU reset or memory pressure can
    // drop the context mid-session. Without handling the canvas renders black.
    this.instance.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
      this.onContextLost?.();
    });
    this.instance.domElement.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      // Re-apply renderer state that was lost with the context.
      this.instance.shadowMap.enabled = this.settings.shadows;
      this.instance.shadowMap.type = THREE.PCFShadowMap;
      this.instance.outputColorSpace = THREE.SRGBColorSpace;
      this.instance.toneMapping = THREE.NeutralToneMapping;
      this.onContextRestored?.();
    });
    container.appendChild(this.instance.domElement);
  }

  get domElement(): HTMLCanvasElement {
    return this.instance.domElement;
  }
  get isContextLost(): boolean {
    return this.contextLost;
  }

  get renderer(): THREE.WebGLRenderer {
    return this.instance;
  }

  /**
   * MSAA sample count the composer render targets should request.
   *
   * Multisampled half-float targets need `EXT_color_buffer_float`; without it
   * the framebuffer would come back incomplete, so fall back to FXAA.
   */
  get msaaSamples(): number {
    if (!this.settings.antialias || this.settings.quality === 'low') return 0;
    if (!this.instance.extensions.has('EXT_color_buffer_float')) return 0;
    return 4;
  }

  /** Anisotropic filtering limit for procedurally generated surface textures. */
  get maxAnisotropy(): number {
    return this.instance.capabilities.getMaxAnisotropy();
  }

  setSize(width: number, height: number): void {
    this.instance.setSize(width, height);
    this.applyPixelCap();
  }

  /**
   * Step the internal drawing buffer down or back up.
   *
   * The canvas keeps its CSS size, so the page chrome stays crisp and the world
   * is simply shaded at a lower resolution while the device is struggling.
   * Returns true when the ratio actually changed, so the caller can resize the
   * composer to match.
   */
  setRenderScale(scale: number): boolean {
    const clamped = Math.max(0.4, Math.min(1, scale));
    if (Math.abs(clamped - this.renderScale) < 0.005) return false;
    this.renderScale = clamped;
    this.instance.setPixelRatio(this.baseRatio * clamped);
    return true;
  }

  /**
   * Cap the drawing buffer so total pixels stay within budget, then re-apply
   * the adaptive scale on top.
   *
   * Three.js owns the pixel ratio and the canvas CSS size; this only lowers the
   * ratio when the buffer would exceed the budget, so the canvas keeps filling
   * its container instead of being sized in device pixels. Unlike the old cap it
   * is allowed to go below 1: a 4K display on the low preset must be able to
   * render fewer pixels than its CSS size, or the budget is not a budget.
   */
  private applyPixelCap(): void {
    this.baseRatio = this.computeBaseRatio();
    this.instance.setPixelRatio(this.baseRatio * this.renderScale);
  }

  private computeBaseRatio(): number {
    const canvas = this.instance.domElement;
    const cssW = canvas.clientWidth || this.container.clientWidth;
    const cssH = canvas.clientHeight || this.container.clientHeight;
    const wanted = Math.min(window.devicePixelRatio, this.settings.pixelRatioCap);
    if (cssW > 0 && cssH > 0) {
      const count = cssW * cssH * wanted * wanted;
      if (count > this.maxPixelCount) {
        return Math.max(0.5, wanted * Math.sqrt(this.maxPixelCount / count));
      }
    }
    return wanted;
  }

  applySettings(settings: GraphicsSettings): void {
    this.settings = settings;
    this.maxPixelCount = settings.maxPixelCount;
    this.instance.shadowMap.enabled = settings.shadows;
    // autoUpdate is off, so re-enabling shadows must request a fresh depth pass.
    if (settings.shadows) this.instance.shadowMap.needsUpdate = true;
    this.applyPixelCap();
  }

  dispose(): void {
    this.instance.dispose();
    this.instance.domElement.remove();
  }
}