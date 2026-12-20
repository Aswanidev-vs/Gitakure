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
  /** Identity scene holding only the label: CSS2DRenderer traverses its input. */
  private readonly labelScene = new THREE.Scene();
  private text: string | null = null;

  constructor(container: HTMLElement, onActivate?: () => void) {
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
    if (onActivate) {
      // One prompt surface, also usable by mouse: the diegetic label is the
      // only prompt, and clicking it is the same command as pressing F.
      this.element.style.pointerEvents = 'auto';
      this.element.style.cursor = 'pointer';
      this.element.title = 'Interact (F)';
      this.element.addEventListener('click', onActivate);
    }

    this.object = new CSS2DObject(this.element);
    this.object.center.set(0.5, 1);
    this.object.visible = false;
    this.labelScene.add(this.object);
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
    // The system emits "[F] Verb"; the ticket draws its own F keycap in CSS
    // (`.world-prompt::before`), so the DOM text is the verb alone.
    const verb = text.replace(/^\[[A-Za-z]\]\s*/, '');
    if (verb !== this.text) {
      this.text = verb;
      this.element.textContent = verb;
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

  render(camera: THREE.Camera): void {
    if (this.object.visible) this.renderer.render(this.labelScene, camera);
  }

  dispose(): void {
    this.object.removeFromParent();
    this.renderer.domElement.remove();
  }
}
