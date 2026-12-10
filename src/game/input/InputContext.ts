// One small context stack shared by the engine and the DOM layer. Each open
// surface (dialogue, a gameplay panel, a modal) holds a token; the engine asks
// `locked` before it consumes F, G, or a movement key.

export class InputContext {
  private readonly owners = new Set<string>();

  push(owner: string): void {
    this.owners.add(owner);
  }

  pop(owner: string): void {
    this.owners.delete(owner);
  }

  clear(): void {
    this.owners.clear();
  }

  has(owner: string): boolean {
    return this.owners.has(owner);
  }

  get locked(): boolean {
    return this.owners.size > 0;
  }
}
