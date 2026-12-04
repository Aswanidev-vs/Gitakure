import * as THREE from 'three';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';

// Interaction prompts belong next to the thing they name, not in a corner of the
// screen. CSS2DRenderer projects a real DOM element to a world position, so the
// prompt is still selectable text for assistive tech while drifting with the
// camera. It also z-orders by distance on its own.
export class InteractionLabel {
  readonly object: CSS2DObject;
  private readonly renderer: CSS2DRenderer;
  private readonly element: HTMLDivElement;
  private readonly container: HTMLElement;
  private text: string | null = null;

  constructor(container: HTMLElement, scene: THREE.Scene) {
    this.container = container;
    this.renderer = new CSS2DRenderer();
    this.renderer.domElement.style.position = 'absolute';
    this.renderer.domElement.style.inset = '0';
    this.renderer.domElement.style.pointerEvents = 'none';
    this.renderer.setSize(container.clientWidth || 1, container.clientHeight || 1);
    container.appendChild(this.renderer.domElement);

    this.element = document.createElement('div');
    this.element.className = 'world-prompt';
    this.element.setAttribute('role', 'status');
    this.element.style.display = 'none';

    this.object = new CSS2DObject(this.element);
    this.object.center.set(0.5, 1);
    this.object.visible = false;
    scene.add(this.object);
  }

  set(text: string | null, position?: THREE.Vector3): void {
    if (!text) {
      if (this.text !== null) {
        this.text = null;
        this.element.style.display = 'none';
        this.object.visible = false;
      }
      return;
    }
    if (text !== this.text) {
      this.text = text;
      this.element.textContent = text;
      this.element.style.display = '';
      this.object.visible = true;
    }
    if (position) {
      // Lifted clear of the object's own geometry so the label never sinks into it.
      this.object.position.set(position.x, position.y + 1.9, position.z);
    }
  }

  setSize(width: number, height: number): void {
    this.renderer.setSize(width || 1, height || 1);
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.object.visible) this.renderer.render(scene, camera);
  }

  dispose(): void {
    this.object.removeFromParent();
    this.renderer.domElement.remove();
    if (this.container.contains(this.renderer.domElement)) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
