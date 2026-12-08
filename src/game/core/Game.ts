import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { GameLoop } from './GameLoop';
import { GameBridge, gameBridge, type FieldNoteEntry, type GameCommand } from './GameBridge';
import { resolveGraphics } from './GameConfig';
import { Renderer } from '@/game/rendering/Renderer';
import { ResolutionScaler } from '@/game/rendering/ResolutionScaler';
import { SceneManager } from '@/game/rendering/SceneManager';
import { CameraController } from '@/game/rendering/CameraController';
import { Lighting } from '@/game/rendering/Lighting';
import { SkySystem } from '@/game/rendering/SkySystem';
import { InteractionLabel } from '@/game/rendering/InteractionLabel';
import { CloudSystem } from '@/game/rendering/CloudSystem';
import { WorldManager } from '@/game/world/WorldManager';
import { Player } from '@/game/entities/Player';
import { Campfire } from '@/game/entities/Campfire';
import { NPC, type NPCRole } from '@/game/entities/NPC';
import { MovementSystem, PLAYER_HEIGHT, type CylinderCollider } from '@/game/systems/MovementSystem';
import { InteractionSystem } from '@/game/systems/InteractionSystem';
import { InventorySystem, ITEM_DEFS } from '@/game/systems/InventorySystem';
import { FriendshipSystem } from '@/game/systems/FriendshipSystem';
import { reactionFor, friendshipPoints } from '@/game/systems/VillagerPreferences';
import { TimeSystem } from '@/game/systems/TimeSystem';
import { WeatherSystem } from '@/game/systems/WeatherSystem';
import { SeasonSystem } from '@/game/systems/SeasonSystem';
import { AudioSystem } from '@/game/systems/AudioSystem';
import { GitHubWorldSystem } from '@/game/systems/GitHubWorldSystem';
import { Cat } from '@/game/entities/Cat';
import { Boat } from '@/game/entities/Boat';
import { createStoneLantern } from '@/game/procedural/props';
import { setSurfaceAnisotropy } from '@/game/procedural/textures';
import { Rng } from '@/utils/rng';
import { gameStateRepo, settingsRepo } from '@/database/repositories';
import { DEFAULT_SETTINGS, type GameSettings, type PlayerState, type WorldState } from '@/types';
import { AnimationStateMachine, ONE_SHOT_STATES, clipsMatchRig, type AnimState } from '@/game/animations/AnimationStateMachine';
import { WaterField } from '@/game/physics/WaterField';
import { PlayerStats } from '@/game/gameplay/PlayerStats';
import { GameplayRuntime } from '@/game/gameplay/GameplayRuntime';
import { PlayerController } from '@/game/gameplay/PlayerController';
import type { GameplayContext, WorldClock } from '@/game/gameplay/types';
import { assetLoader } from '@/game/assets/AssetLoader';
import { FishingSystem } from '@/game/gameplay/fishing/FishingSystem';
import { FarmingSystem } from '@/game/gameplay/farming/FarmingSystem';
import { AnimalSystem } from '@/game/gameplay/animals/AnimalSystem';
import { HuntingSystem } from '@/game/gameplay/animals/HuntingSystem';
import { CookingSystem } from '@/game/gameplay/cooking/CookingSystem';
import { FamilySystem } from '@/game/gameplay/family/FamilySystem';

/**
 * Game — top-level Three.js orchestrator. Owns the renderer, scene, camera,
 * lighting, loop, and the world systems. Communicates with Vue only through
 * the typed GameBridge. No Three.js objects are exposed to Pinia.
 */
export class Game {
  private readonly bridge: GameBridge;
  private readonly container: HTMLElement;
  private readonly loop: GameLoop;
  private interactionLabel!: InteractionLabel;
  private readonly renderer: Renderer;
  private readonly sceneManager: SceneManager;
  private readonly camera: CameraController;
  private readonly lighting: Lighting;
  private readonly sky: SkySystem;
  private readonly clouds: CloudSystem;
  private readonly worldManager: WorldManager;
  private player: Player | null = null;
  private campfire: Campfire | null = null;
  private movement: MovementSystem | null = null;
  private interactions: InteractionSystem | null = null;
  private readonly inventory = new InventorySystem();
  private readonly friendships = new FriendshipSystem();
  private readonly discoveredLandmarks = new Set<string>();
  /** Pages for the field-notes journal, keyed by the id that unlocks them. */
  private readonly noteCatalog = new Map<string, { title: string; detail: string }>();
  private timeSystem: TimeSystem;
  private weatherSystem: WeatherSystem;
  private seasonSystem: SeasonSystem;
  private audioSystem: AudioSystem;
  private githubWorld: GitHubWorldSystem;
  private npcs: NPC[] = [];
  private cat: Cat | null = null;
  private boat: Boat | null = null;
  private lantern: THREE.Group | null = null;
  private playerController: PlayerController | null = null;
  private readonly animations = new AnimationStateMachine();
  private readonly stats = new PlayerStats();
  private playRuntime!: GameplayRuntime;
  private readonly waterField: WaterField;
  private playEmitTimer = 0;
  /** True while the player is seated in the canoe rather than walking. */
  private boating = false;
  private isMenuMode = true;
  /** Set by dispose(); an in-flight start()/build must not touch a dead game. */
  private disposed = false;
  private starting = false;
  private resumeTime = 0.725;
  private resumeDay = 1;
  private composer: EffectComposer | null = null;
  private gtao: GTAOPass | null = null;
  private lastSaveTime = 0;
  /** Adaptive resolution policy, fed by real render frame times. */
  private readonly resolution = new ResolutionScaler();
  private appliedRenderScale = 1;
  /** Wall-clock stamp of the previous adaptation sample. */
  private lastAdaptTime = 0;
  /** The frame-time harness flips this to compare adaptive on/off. */
  private adaptiveResolution = true;

  private settings: GameSettings;
  private playerState: PlayerState;
  private world: WorldState;
  private running = false;
  private loadedSavedState = false;
  private suspendedByPage = false;
  private manuallyPaused = false;
  private lastInteraction: string | null = null;
  private lastSentPrompt: string | null = null;
  /** Saved gameplay state, applied once the modules are registered. */
  private pendingGameplay: unknown = null;
  /** Last time-of-day the sky, clouds and lights were rebuilt for. */
  private ambientTime = Number.NaN;
  /** Reused blocker list so the NPC loop allocates nothing per frame. */
  private readonly npcBlockers: CylinderCollider[] = [];
  private dragging = false;
  private dragButton = 0;
  private dragDistance = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private fps = 0;
  private snapshotTimer = 0;

  constructor(container: HTMLElement, settings: GameSettings) {
    this.container = container;
    this.bridge = gameBridge;
    this.settings = settings;

    this.loop = new GameLoop();
    this.renderer = new Renderer(container, resolveGraphics(settings.graphics.quality));
    this.sceneManager = new SceneManager();
    this.camera = new CameraController(
      container.clientWidth / Math.max(1, container.clientHeight),
      {
        mode: settings.camera.mode,
        followDistance: settings.camera.followDistance,
        fov: settings.camera.fov,
        // The camera must be able to ask the ground how high it is, or it
        // buries itself in a hillside the moment the player walks uphill. In a
        // channel the water plane is the floor: a swimmer's camera belongs
        // above the surface, not inside the river.
        groundHeight: (x, z) => {
          const ground = this.worldManager.terrain.heightAt(x, z);
          const water = this.waterField.sample(x, z);
          return water.inChannel ? Math.max(ground, water.surfaceY) : ground;
        },
      },
    );
    this.buildComposer();
    this.lighting = new Lighting(
      this.sceneManager.scene,
      this.renderer.instance,
      this.shadowMapSize(),
    );
    // Must run before the first procedural material is built so the canvas
    // textures bake in with the hardware's filtering limit.
    setSurfaceAnisotropy(this.renderer.maxAnisotropy);
    this.sky = new SkySystem(this.sceneManager.scene, this.camera.camera);
    this.interactionLabel = new InteractionLabel(this.container);
    this.clouds = new CloudSystem(this.sceneManager.scene);
    this.worldManager = new WorldManager(1);
    this.sceneManager.scene.add(this.worldManager.group);
    this.waterField = new WaterField(this.worldManager.terrain);
    this.playRuntime = new GameplayRuntime({
      stats: this.stats,
      clock: () => this.clock(),
    });

    // Living-world systems.
    this.timeSystem = new TimeSystem();
    this.weatherSystem = new WeatherSystem(this.sceneManager.scene);
    this.seasonSystem = new SeasonSystem();
    this.audioSystem = new AudioSystem(settings.audio);
    this.githubWorld = new GitHubWorldSystem(this.worldManager.terrain);
    this.sceneManager.scene.add(this.githubWorld.group);
    this.weatherSystem.onWeatherChange((w) => {
      this.world.weather = w;
      this.bridge.send({ type: 'snapshot', snapshot: this.buildSnapshot() });
    });
    this.seasonSystem.onSeasonChange((s) => {
      this.world.season = s;
    });
    this.worldManager.attachSeasons(this.seasonSystem);
    this.weatherSystem.setReducedMotion(settings.reducedMotion);

    this.playerState = { position: [0, 0, 0], rotation: 0 };
    this.world = { time: 0.725, day: 1, season: 'spring', weather: 'clear' };

    this.loop.onRender(() => this.render(this.dtSeconds()));
    this.loop.onTick((dt) => this.update(dt));

    window.addEventListener('resize', this.onResize);
    window.addEventListener('blur', this.onPageBlur);
    window.addEventListener('focus', this.onPageFocus);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('contextmenu', this.onContextMenu);

    // The frame-time harness reads renderer.info from here. Measurement used to
    // be guesswork, so the stats need to be reachable from the page.
    (window as unknown as { __gitakure?: unknown }).__gitakure = {
      renderer: this.renderer.instance,
      playerPosition: () => this.player?.group.position.toArray() ?? null,
      catPosition: () => this.cat?.group.position.toArray() ?? null,
      /** True when the avatar is driven by a real AnimationMixer. */
      clipDriven: () => this.player?.clipDriven ?? false,
      animState: () => this.animations.state,
      swimming: () => this.movement?.isSwimming ?? false,
      moveEnabled: () => this.movement?.isEnabled ?? false,
      menuMode: () => this.isMenuMode,
      loopRunning: () => this.loop.isRunning,
      boating: () => this.boating,
      playState: () => this.playRuntime.state(),
      teleport: (x: number, z: number) => this.handleCommand({ type: 'teleport', x, y: 0, z }),
      /** Send a UI command exactly as the DOM layer would. */
      playAction: (action: string, payload?: unknown) =>
        this.handleCommand({ type: 'playAction', action, payload }),
      /** Drop the player into the middle of the river channel at a given Z. */
      teleportRiver: (z: number) => {
        const x = this.worldManager.terrain.riverCenterAt(z);
        this.handleCommand({ type: 'teleport', x, y: 0, z });
      },
      renderScale: () => this.resolution.scale,
      setAdaptive: (on: boolean) => {
        this.adaptiveResolution = on;
        this.resolution.reset();
        this.appliedRenderScale = 1;
        this.lastAdaptTime = 0;
        if (this.renderer.setRenderScale(1)) this.applyComposerSize();
      },
    };

    // Register last: onCommand flushes commands queued before the engine
    // existed, and every system a command can touch is constructed by now.
    this.bridge.onCommand((cmd) => this.handleCommand(cmd));
  }

  private shadowMapSize(): number {
    return this.settings.graphics.quality === 'low' ? 1024 : 2048;
  }

  /**
   * Build the post chain for the current quality preset.
   *
   * Order: scene into a multisampled HDR target -> half-res GTAO -> bloom ->
   * OutputPass (the single tone-map + sRGB conversion) -> FXAA on low only.
   */
  private buildComposer(): void {
    if (this.composer) {
      for (const pass of this.composer.passes) pass.dispose();
      this.composer.dispose();
    }
    const renderer = this.renderer.instance;
    const size = renderer.getSize(new THREE.Vector2());
    const width = Math.max(1, size.x);
    const height = Math.max(1, size.y);
    // `new EffectComposer(renderer)` allocates its own HalfFloat target without
    // `samples`, so every sample the renderer was asked for is silently lost.
    const samples = this.renderer.msaaSamples;
    const target = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      samples,
    });
    target.texture.name = 'EffectComposer.rt1';
    const composer = new EffectComposer(renderer, target);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(width, height);

    composer.addPass(new RenderPass(this.sceneManager.scene, this.camera.camera));

    this.gtao = null;
    if (this.settings.graphics.quality !== 'low') {
      // GTAO grounds props that have no baked vertex AO. It re-renders the scene
      // into a normal/depth gbuffer, so it runs at half resolution: the effect
      // only carries low frequencies and full res would cost a second beauty
      // pass.
      const ao = new GTAOPass(this.sceneManager.scene, this.camera.camera, 1, 1);
      ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.2, thickness: 1, scale: 1.1 });
      composer.addPass(ao);
      this.gtao = ao;
    }

    composer.addPass(new UnrealBloomPass(new THREE.Vector2(width, height), 0.18, 0.4, 0.95));
    composer.addPass(new OutputPass());
    if (samples === 0) composer.addPass(new FXAAPass());

    this.composer = composer;
    this.applyComposerSize();
  }

  /** Keep the composer, its passes and the half-res AO in step with the canvas. */
  private applyComposerSize(): void {
    if (!this.composer) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const ratio = this.renderer.instance.getPixelRatio();
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(width, height);
    // composer.setSize resizes every pass, so pull the AO back down afterwards.
    this.gtao?.setSize(
      Math.max(1, Math.round(width * ratio * 0.5)),
      Math.max(1, Math.round(height * ratio * 0.5)),
    );
    this.interactionLabel?.setSize(width, height);
  }

  /**
   * Re-apply persisted settings that were loaded after the renderer, lighting
   * and audio were constructed. The quality preset stays authoritative for the
   * pixel budget (an old save can carry a stale 4K cap); the shadow toggle is
   * the one per-user override.
   */
  private applyLoadedSettings(): void {
    const graphics = {
      ...resolveGraphics(this.settings.graphics.quality),
      shadows: this.settings.graphics.shadows,
    };
    this.settings.graphics = graphics;
    this.renderer.applySettings(graphics);
    this.lighting.setShadows(graphics.shadows);
    this.lighting.setShadowMapSize(this.shadowMapSize());
    this.audioSystem.setSettings(this.settings.audio);
    this.weatherSystem.setReducedMotion(this.settings.reducedMotion);
    this.camera.setFollowDistance(this.settings.camera.followDistance);
    this.camera.setMode(this.settings.camera.mode);
    this.applyComposerSize();
  }

  async start(): Promise<void> {
    if (this.starting || this.running || this.disposed) return;
    this.starting = true;
    try {
      // The manifest is optional and may not exist yet; this resolves either
      // way and simply warms the loader for the gameplay modules.
      void assetLoader.loadManifest();
      // Load persisted settings + player/world state (spec §17). The two reads
      // are independent, so they share one round trip instead of two.
      try {
        const [savedSettings, savedState] = await Promise.all([
          settingsRepo.load(),
          gameStateRepo.load(),
        ]);
        if (savedSettings) {
          this.settings = savedSettings;
          this.applyLoadedSettings();
        }
        if (savedState) {
          this.loadedSavedState = true;
          this.playerState = savedState.player;
          this.world = savedState.world;
          this.timeSystem.setTime(savedState.world.time);
          this.resumeTime = savedState.world.time;
          this.resumeDay = savedState.world.day;
          this.inventory.load(savedState.inventory);
          this.friendships.load(savedState.friendships);
          this.pendingGameplay = savedState.gameplay ?? null;
          for (const id of savedState.discoveredLandmarks ?? []) this.discoveredLandmarks.add(id);
          // Without this the fresh SeasonSystem overwrites the saved season
          // on the first tick and the next autosave persists "spring".
          this.seasonSystem.setSeason(savedState.world.season);
        }
      } catch {
        // Dexie unavailable — start fresh.
      }

      await this.buildWorld();
      if (this.disposed) return;
      // Compile the static materials now rather than stalling the first
      // interactive frames with dozens of shader compiles.
      await this.renderer.instance
        .compileAsync(this.sceneManager.scene, this.camera.camera)
        .catch(() => {});
      if (this.disposed) return;
      this.running = true;
      this.loop.start();
      this.bridge.send({ type: 'inventory', items: this.inventory.list() });
      this.emitNotes();
      this.bridge.send({ type: 'ready' });
    } finally {
      this.starting = false;
    }
  }

  /** Register a page worth remembering; discovery flips it to found. */
  private note(id: string, title: string, detail: string): void {
    if (!this.noteCatalog.has(id)) this.noteCatalog.set(id, { title, detail });
  }

  private markDiscovered(id: string): void {
    if (this.discoveredLandmarks.has(id)) return;
    this.discoveredLandmarks.add(id);
    this.emitNotes();
  }

  private emitNotes(): void {
    const entries: FieldNoteEntry[] = [...this.noteCatalog].map(([id, page]) => ({
      id,
      title: page.title,
      detail: page.detail,
      found: this.discoveredLandmarks.has(id),
    }));
    this.bridge.send({ type: 'notes', entries });
  }

  stop(): void {
    this.running = false;
    this.loop.stop();
  }

  get isRunning(): boolean {
    return this.running;
  }

  private async buildWorld(): Promise<void> {
    const scene = this.sceneManager.scene;

    // Build the async vegetation layer (loads GLB prototypes).
    await this.worldManager.build();

    // Player entity (stylized low-poly humanoid).
    this.player = new Player();
    scene.add(this.player.group);

    // New games begin at the village overlook. Saved journeys retain their
    // exact position so returning to the game feels like continuing a walk.
    const start = this.worldManager.benchPosition;
    if (!this.loadedSavedState || Math.hypot(this.playerState.position[0], this.playerState.position[2]) < 0.01) {
      this.playerState.position = [
        start.x + 2,
        this.worldManager.heightAt(start.x + 2, start.z + 2),
        start.z + 2,
      ];
    } else {
      this.playerState.position[1] = this.worldManager.heightAt(this.playerState.position[0], this.playerState.position[2]);
    }
    this.player.group.position.set(...this.playerState.position);
    this.syncPlayerVisibility();
    this.worldManager.update(0, 0, this.playerState.position[0], this.playerState.position[2]);

    // Movement system (WASD + collision + terrain/bridge-aware).
    this.movement = new MovementSystem(this.worldManager.terrain);
    this.movement.enable();
    this.movement.setDynamicCylinders(this.worldManager.wilderness.trunks);
    for (const c of this.worldManager.colliders) {
      this.movement.addCollider(c.min, c.max);
    }
    for (const arch of this.worldManager.walkableArches) {
      this.movement.addWalkableArch(arch);
    }
    for (const t of this.worldManager.vegetation.trunks) {
      this.movement.addCylinder(t.x, t.z, t.radius, t.top);
    }
    for (const t of this.worldManager.props.trunks) {
      this.movement.addCylinder(t.x, t.z, t.radius, t.top);
    }
    for (const t of this.worldManager.village.trunks) {
      this.movement.addCylinder(t.x, t.z, t.radius, t.top);
    }

    // Campfire experience at the village campfire spot.
    this.campfire = new Campfire(this.worldManager.campfirePosition);
    this.campfire.setReducedMotion(this.settings.reducedMotion);
    scene.add(this.campfire.group);

    // Interaction system: sit by the campfire / bench.
    this.interactions = new InteractionSystem(this.player, this.movement);
    this.interactions.setPromptListener((prompt) => {
      this.lastInteraction = prompt;
      this.interactionLabel.set(prompt, this.interactions?.active?.position);
    });

    // Deep channels become swim zones; the same sampler floats the canoe.
    this.movement.setWaterField(this.waterField);

    // Movement, collision, animation state, follow camera and shadow anchor.
    this.playerController = new PlayerController({
      player: this.player,
      movement: this.movement,
      camera: this.camera,
      interactions: this.interactions,
      lighting: this.lighting,
      animations: this.animations,
      cameraColliders: [this.worldManager.village.group],
    });

    // If the art pipeline has shipped a rigged player whose clips bind, hand
    // the pose to a real AnimationMixer. When it has not (the normal case
    // today) the same state machine drives the procedural rig instead.
    void this.tryBindPlayerClips();
    const collect = (id: string, text: string) => {
      this.inventory.add(id);
      this.player?.playAction('harvest');
      this.bridge.send({ type: 'inventory', items: this.inventory.list() });
      this.bridge.send({ type: 'dialogue', speaker: 'You', text });
    };
    this.note('campfire', 'The village campfire', 'A ring of stones and a warm flame where you can sit and let a day pass.');
    this.interactions.add({
      id: 'campfire',
      label: 'Rest by the campfire',
      position: this.worldManager.campfirePosition.clone().add(new THREE.Vector3(0, 0.5, 0)),
      radius: 2.5,
      sit: true,
      onInteract: () => {
        this.markDiscovered('campfire');
        if (this.movement?.isSitting) {
          this.timeSystem.setTime(0.25);
          this.world.day = this.timeSystem.day + 1;
          this.timeSystem.day = this.world.day;
          this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'You wake with the sunrise, fully rested.' });
        }
      },
    });

    this.note('house', 'The riverside cottage', 'A warm door and a quiet room to rest in.');
    this.interactions.add({
      id: 'house',
      label: 'Enter the cottage',
      position: new THREE.Vector3(18, this.worldManager.heightAt(18, -10) + 0.5, -10),
      radius: 2.5,
      onInteract: () => {
        this.markDiscovered('house');
        this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'The door is warm. You step inside and rest for a moment.' });
      },
    });

    this.interactions.add({
      id: 'forage',
      label: 'Gather wild herbs',
      position: this.worldManager.campfirePosition.clone().add(new THREE.Vector3(3, 0.5, -2)),
      radius: 2,
      onInteract: () => collect('flower', 'You gather a handful of fragrant herbs.'),
    });

    // Landmarks and nature become detectable interactables as the player roams.
    const interactions = this.interactions;
    const addLandmark = (id: string, label: string, x: number, z: number, radius: number, text: string, item?: string, effect?: () => void) => {
      this.note(id, label, text);
      interactions.add({
        id,
        label,
        position: new THREE.Vector3(x, this.worldManager.heightAt(x, z) + 0.5, z),
        radius,
        onInteract: () => {
          this.markDiscovered(id);
          if (item) collect(item, text);
          else this.bridge.send({ type: 'dialogue', speaker: 'You', text });
          effect?.();
        },
      });
    };
    addLandmark('sakura-river', 'Gather riverside petals', 22, -10, 2.6,
      'You gather a handful of rose-coloured petals.', 'flower');
    addLandmark('sakura-hill', 'Rest beneath the sakura', -18, -26, 2.6,
      'The blossoms hush the village noise. You stay a while.');
    addLandmark('sakura-grove', 'Walk through the blossoms', 16, -32, 2.6,
      'A soft pink canopy arches over the path.');
    addLandmark('torii', 'Offer a prayer at the shrine', -1, -38, 2.8,
      'You bow beneath the old gate. The quiet restores you.');
    addLandmark('bridge', 'Float a glowing lantern from the bridge', 18, -2, 2.6,
      'You set a warm lotus lantern adrift upon the stream.',
      undefined,
      () => {
        this.worldManager.spawnRiverLantern(18, -2);
        this.audioSystem.playWaterChime();
      });
    const southBridgeX = this.worldManager.terrain.riverCenterAt(28);
    addLandmark('south-bridge', 'Float a river Deepam', southBridgeX, 28, 2.8,
      'A glowing paper lantern drifts softly toward the southern bend.',
      undefined,
      () => {
        this.worldManager.spawnRiverLantern(southBridgeX, 28);
        this.audioSystem.playWaterChime();
      });

    // Kavu-Jinja Shrine Bell & Omikuji Fortune Ritual
    const ringShrineBell = (id: string, x: number, z: number) => {
      addLandmark(id, 'Ring the Suzu bell & pray', x, z, 2.8,
        'The brass bell echoes across the valley. Peace settles over your shoulders.',
        undefined,
        () => {
          this.audioSystem.playBell();
          const fortunes = [
            'Omikuji — Great Blessing: The monsoon breeze favors your travels.',
            'Omikuji — River’s Favor: Calm waters shimmer beneath your feet.',
            'Omikuji — Sunlit Harvest: Warm earth blesses every seed you sow.',
            'Omikuji — Artisan’s Spark: Timber and stone yield willingly today.',
          ];
          const text = fortunes[Math.floor(Math.random() * fortunes.length)]!;
          this.bridge.send({ type: 'dialogue', speaker: 'Shrine', text });
        });
    };
    ringShrineBell('shrine-bell-main', -1, -46.8);
    ringShrineBell('shrine-bell-north', -15.5, -36.8);

    // Tsukubai Bamboo Purification Basin
    addLandmark('shrine-tsukubai', 'Purify hands at the bamboo basin', 1.65, -46.4, 2.2,
      'Cool spring water trickles from the bamboo spout, washing away fatigue.',
      undefined,
      () => {
        this.audioSystem.playWaterChime();
      });

    // Kerala Charupadi Veranda Bench & Tea Brewing at the Main Manor (-13, -10.2)
    this.note('manor-charupadi', 'The veranda charupadi', 'A cool teak bench under the manor eaves, made for tea.');
    this.interactions.add({
      id: 'manor-charupadi',
      label: 'Rest on the veranda charupadi & sip tea',
      position: new THREE.Vector3(-12, this.worldManager.heightAt(-12, -10) + 0.5, -10),
      radius: 2.6,
      sit: true,
      onInteract: () => {
        this.markDiscovered('manor-charupadi');
        if (this.inventory.count('tea') > 0 && this.inventory.remove('tea', 1)) {
          this.audioSystem.playWaterChime();
          this.bridge.send({ type: 'inventory', items: this.inventory.list() });
          this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'You brew spiced cardamom matcha on the veranda and rest a while.' });
        } else {
          this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'You lean back on the cool teak charupadi beneath the eaves.' });
        }
      },
    });
    addLandmark('bamboo', 'Gather a bamboo stalk', -14, -12, 2.4,
      'You cut a slender stalk and tuck it into your pack.', 'bamboo');
    addLandmark('lantern-west', 'Steady the stone lantern', -3.5, 6, 2,
      'The paper glows warmly even in daylight.');
    addLandmark('lantern-path', 'Steady the stone lantern', 3.5, -10, 2,
      'You brush the moss from the old stone.');
    addLandmark('paddy', 'Pluck tender tea leaves', -20, 10, 2.4,
      'You pick a handful of young leaves from the terraces.', 'tea');
    addLandmark('market', 'Browse the market stall', 10, 16, 2.4,
      'You buy a sweet citrus fruit and a packet of seeds.', 'seed');
    // The one item the family progression needs and the world did not yet sell.
    this.note('silversmith', 'The silversmith stall', 'A plain band of silver, wrapped in cloth, kept for one question.');
    this.interactions.add({
      id: 'silversmith',
      label: 'Buy a simple silver ring',
      position: new THREE.Vector3(11.9, this.worldManager.heightAt(11.9, 17.4) + 0.5, 17.4),
      radius: 1.9,
      onInteract: () => {
        if (this.inventory.has('ring')) {
          this.bridge.send({ type: 'dialogue', speaker: 'Silversmith', text: 'You already carry one. Keep it safe until the right evening.' });
          return;
        }
        this.markDiscovered('silversmith');
        this.inventory.add('ring');
        this.bridge.send({ type: 'inventory', items: this.inventory.list() });
        this.bridge.send({ type: 'dialogue', speaker: 'Silversmith', text: 'A plain band, wrapped in cloth. It feels heavier than it looks.' });
      },
    });
    addLandmark('riverstone', 'Collect a river stone', 8, 8, 2,
      'You pocket a smooth stone from the bank.', 'stone');
    addLandmark('mushrooms', 'Gather forest mushrooms', 3, -5, 2,
      'A cluster of earthy mushrooms hides in the moss.', 'mushroom');

    // Peaceful NPCs: 5 villager archetypes placed per npc.md §2.
    const npcRng = new Rng(4242);
    // `y: null` means settle onto the terrain; explicit y is the spec spawn height.
    const npcDefs: Array<{
      name: string;
      role: NPCRole;
      x: number;
      y: number | null;
      z: number;
      wanderRadius: number;
    }> = [
      { name: 'Aoi', role: 'maiden', x: 8, y: 0.2, z: 4, wanderRadius: 4.5 }, // flower garden
      { name: 'Hiroshi', role: 'elder-man', x: -5, y: null, z: -20, wanderRadius: 3.5 }, // bridge/pagoda path
      { name: 'Yuki', role: 'elder-woman', x: 15, y: null, z: -9, wanderRadius: 3.0 }, // tea house west road
      { name: 'Haru', role: 'child', x: 1, y: 0, z: 4, wanderRadius: 2.5 }, // plaza/campfire
      { name: 'Devan', role: 'farmer', x: -10, y: 0.2, z: -16, wanderRadius: 5.0 }, // rice/vegetable patch
    ];
    // Daily routines: morning at home, midday at work, evening by the square.
    const schedules: Record<string, Array<{ start: number; x: number; z: number }>> = {
      Hiroshi: [{ start: 0, x: 6, z: 3 }, { start: 0.3, x: 2, z: -20 }, { start: 0.7, x: 6, z: 3 }],
      Yuki: [{ start: 0, x: 15, z: -9 }, { start: 0.35, x: 8, z: 4 }, { start: 0.75, x: 15, z: -9 }],
      Haru: [{ start: 0, x: 1, z: 4 }, { start: 0.4, x: 14, z: 10 }, { start: 0.72, x: 1, z: 4 }],
      Aoi: [{ start: 0, x: 8, z: 4 }, { start: 0.35, x: 16, z: -32 }, { start: 0.78, x: 8, z: 4 }],
      Devan: [{ start: 0, x: -10, z: -16 }, { start: 0.3, x: -20, z: 10 }, { start: 0.75, x: -10, z: -16 }],
    };
    const roleLabel: Record<NPCRole, string> = {
      maiden: 'the shrine maiden',
      'elder-man': 'an elder who watches the bridge',
      'elder-woman': 'the tea-house keeper',
      child: 'a child of the village',
      farmer: 'a farmer of the paddy',
    };
    for (const def of npcDefs) {
      const y = def.y ?? this.worldManager.heightAt(def.x, def.z);
      const npc = new NPC(
        { name: def.name, role: def.role, wanderRadius: def.wanderRadius, seed: npcRng.int(0, 9999), schedule: schedules[def.name] },
        new THREE.Vector3(def.x, y, def.z),
      );
      this.npcs.push(npc);
      scene.add(npc.group);
      this.note(`npc-${def.name}`, `Met ${def.name}`, `${def.name} is ${roleLabel[def.role]}.`);

      this.interactions.add({
        id: `npc-${def.name}`,
        label: `Talk to ${def.name}`,
        position: npc.group.position,
        radius: 2.4,
        onInteract: () => {
          this.markDiscovered(`npc-${def.name}`);
          if (this.player) {
            const dialogue = npc.talkTo(this.player.group.position, {
              timeOfDay: this.world.time,
              weather: this.weatherSystem.current,
              friendship: this.friendships.pointsWith(def.name),
            });
            this.player?.playAction('wave', 1.1);
            this.bridge.send({ type: 'dialogue', speaker: def.name, text: dialogue });
          }
        },
      });
    }

    // F (and legacy E) interacts.
    window.addEventListener('keydown', this.onInteractKey);
    window.addEventListener('keydown', this.onGiftKey);
    // Audio must start on a user gesture (browser autoplay policy).
    window.addEventListener('pointerdown', this.onFirstGesture);
    window.addEventListener('keydown', this.onFirstGesture);

    // Companion Cat on the bench
    this.cat = new Cat();
    const benchPos = this.worldManager.benchPosition;
    this.cat.group.position.set(benchPos.x + 0.54, benchPos.y + 0.57, benchPos.z - 0.3);
    this.cat.group.rotation.y = Math.PI + 0.5;
    scene.add(this.cat.group);

    // The cat is a real companion: it follows you, and a fish buys its
    // affection. Its interactable anchor is moved every tick with the cat.
    this.note('cat', 'The bench cat', 'A chubby tabby who pads along behind you and purrs when fed.');
    this.interactions.add({
      id: 'cat',
      label: 'Greet the cat',
      position: this.cat.group.position.clone().add(new THREE.Vector3(0, 0.35, 0)),
      radius: 1.1,
      onInteract: () => {
        this.markDiscovered('cat');
        this.cat?.pet();
        if (this.inventory.has('fish') && this.inventory.remove('fish', 1)) {
          this.bridge.send({ type: 'inventory', items: this.inventory.list() });
          this.bridge.send({ type: 'dialogue', speaker: 'Cat', text: 'The cat accepts the fish, purrs deeply, and pads closer to your heels.' });
        } else {
          this.bridge.send({ type: 'dialogue', speaker: 'Cat', text: 'The cat leans into your hand and purrs.' });
        }
      },
    });

    // Stone Lantern near bench on riverbank
    this.lantern = createStoneLantern({ withLight: true });
    this.lantern.position.set(benchPos.x + 1.8, this.worldManager.heightAt(benchPos.x + 1.8, benchPos.z - 0.8), benchPos.z - 0.8);
    scene.add(this.lantern);

    // Canoe on the backwater: board with E, drift with the current, step ashore.
    const canoeZ = 9;
    const canoeX = this.worldManager.terrain.riverCenterAt(canoeZ);
    this.boat = new Boat(canoeX, canoeZ, this.waterField.surfaceY(canoeX, canoeZ) + 0.28);
    scene.add(this.boat.group);
    this.note('canoe', 'The backwater canoe', 'A hollowed wooden punt that rides the current past the paddies.');
    this.interactions.add({
      id: 'canoe',
      label: 'Board the canoe',
      position: this.boat.group.position.clone(),
      radius: 2.4,
      onInteract: () => this.toggleBoat(),
    });

    this.registerGameplay();

    this.applyTimeOfDay(this.world.time, true);
    this.lighting.setShadowMapSize(this.shadowMapSize());
    this.setMenuMode(this.isMenuMode);
  }

  /** Build the module context once; it is read every tick and must not allocate. */
  private context: GameplayContext | null = null;

  /** Shared context handed to every gameplay module. */
  private gameplayContext(): GameplayContext {
    if (this.context) return this.context;
    this.context = {
      scene: this.sceneManager.scene,
      player: this.player!,
      movement: this.movement!,
      inventory: this.inventory,
      interactions: this.interactions!,
      water: this.waterField,
      stats: this.stats,
      bridge: this.bridge,
      rng: new Rng(9001),
      campfirePosition: this.worldManager.campfirePosition.clone(),
      benchPosition: this.worldManager.benchPosition.clone(),
      villagers: () => this.npcs.map((npc) => ({ name: npc.name, position: npc.group.position })),
      friendship: this.friendships,
      heightAt: (x, z) => this.worldManager.heightAt(x, z),
      ripple: (x, z, strength = 1) => this.worldManager.addWaterRipple(x, z, strength),
      addInteractable: (item) => this.interactions?.add(item),
      removeInteractable: (id) => this.interactions?.remove(id),
      setAnim: (state, duration) => this.setAnimState(state, duration),
      toast: (text, tone) => this.playRuntime.toast(text, tone),
      refreshUi: () => this.bridge.send({ type: 'playState', state: this.playRuntime.state() }),
      clock: () => this.clock(),
    };
    return this.context;
  }

  private clock(): WorldClock {
    return { timeOfDay: this.world.time, day: this.world.day, season: this.world.season };
  }

  /** Route an animation request from a gameplay module to the rig. */
  private setAnimState(state: AnimState, duration = 0.9): void {
    if (ONE_SHOT_STATES.includes(state) && state !== 'jump') {
      this.playerController?.playPose(state, duration);
      return;
    }
    this.animations.set(state, { force: true });
    this.player?.setAnimState(state);
  }

  private registerGameplay(): void {
    this.playRuntime.attach(this.gameplayContext());
    // Order is the order they appear in the state snapshot, not a dependency
    // chain: every module talks to the world through the same context.
    this.playRuntime.register(new FishingSystem());
    this.playRuntime.register(new FarmingSystem());
    this.playRuntime.register(new AnimalSystem());
    this.playRuntime.register(new HuntingSystem());
    this.playRuntime.register(new CookingSystem());
    this.playRuntime.register(new FamilySystem());
    if (this.pendingGameplay) {
      this.playRuntime.load(this.pendingGameplay as { modules?: Record<string, unknown> });
      this.pendingGameplay = null;
    }
    this.bridge.send({ type: 'playState', state: this.playRuntime.state() });
  }

  /**
   * Try to drive the avatar with a real AnimationMixer, but only when the clips
   * genuinely match the model's skeleton. Otherwise the procedural rig — the
   * default until the art pipeline ships a compatible rig — stays in charge.
   */
  private async tryBindPlayerClips(): Promise<void> {
    if (!this.player) return;
    try {
      const instance = await assetLoader.createInstance('player_mito');
      if (instance.fallback || instance.clips.length === 0) {
        instance.mixer.stopAllAction();
        return;
      }
      if (!clipsMatchRig(instance.group, instance.clips)) {
        instance.mixer.stopAllAction();
        return;
      }
      // Sanity-check the body: a wrong-scale or floating model is worse than
      // the procedural rig it would replace.
      const box = new THREE.Box3().setFromObject(instance.group);
      const size = box.getSize(new THREE.Vector3());
      if (size.y < 1.2 || size.y > 2.4) {
        instance.mixer.stopAllAction();
        return;
      }
      // Feet on the ground plane, matching the procedural rig contract.
      instance.group.position.y -= box.min.y;
      if (!this.animations.bindMixer(instance.mixer, instance.clips)) return;
      this.player.attachClipModel(instance.group);
    } catch {
      // No compatible rig: the procedural body remains authoritative.
    }
  }

  private toggleBoat(): void {
    if (!this.boat || !this.player || !this.movement) return;
    if (!this.boating) {
      this.boating = true;
      this.boat.board();
      this.movement.setSitting(true);
      this.player.setAnim('sit');
      this.interactions?.setLabel('canoe', 'Step ashore');
      this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'You settle into the canoe. The current takes it gently downstream.' });
      return;
    }
    this.boating = false;
    this.boat.dismount();
    this.movement.setSitting(false);
    const z = this.boat.group.position.z;
    const x = this.worldManager.terrain.riverCenterAt(z) + this.worldManager.terrain.opts.riverHalfWidth + 1.5;
    this.player.group.position.set(x, this.worldManager.heightAt(x, z), z);
    this.player.setAnim('idle');
    this.interactions?.setLabel('canoe', 'Board the canoe');
    this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'You step out onto the warm bank.' });
  }

  setMenuMode(isMenu: boolean): void {
    const wasMenu = this.isMenuMode;
    this.isMenuMode = isMenu;
    this.syncPlayerVisibility();
    const benchPos = this.worldManager.benchPosition;
    if (isMenu) {
      if (!wasMenu) {
        // Remember the player's time of day so gameplay resumes where it left
        // off instead of staying at the menu's golden-hour setting.
        this.resumeTime = this.world.time;
        this.resumeDay = this.world.day;
      }
      this.movement?.disable();
      this.movement?.setSitting(false);
      // Leaving the world while afloat must release the canoe, or the menu
      // avatar is pulled back to the boat and the seat state survives.
      if (this.boating) {
        this.boating = false;
        this.boat?.dismount();
        this.interactions?.setLabel('canoe', 'Board the canoe');
      }
      if (this.player) {
        this.player.group.position.set(benchPos.x, benchPos.y + 0.03, benchPos.z);
        this.player.setFacing(Math.PI + 0.5);
        this.player.setAnim('sit');
      }
      // Golden hour: the sun sits just above the horizon behind the village.
      this.timeSystem.day = this.resumeDay;
      this.timeSystem.setTime(0.74);
      this.applyTimeOfDay(0.74, true);
      this.camera.setMode('menu');
      this.camera.snap(benchPos);
    } else {
      if (this.player) {
        this.player.stand();
        this.player.setAnim('idle');
        const [x, , z] = this.playerState.position;
        this.player.group.position.set(x, this.worldManager.heightAt(x, z), z);
        this.worldManager.update(this.elapsedTime, 0, x, z);
      }
      this.movement?.enable();
      // Restore gameplay time and apply it immediately (the per-frame update
      // otherwise keeps the menu's golden hour).
      this.timeSystem.day = this.resumeDay;
      this.timeSystem.setTime(this.resumeTime);
      this.world.time = this.resumeTime;
      this.applyTimeOfDay(this.resumeTime, true);
      this.camera.setMode(this.settings.camera.mode);
      this.syncPlayerVisibility();
      const p = new THREE.Vector3(...this.playerState.position);
      this.player?.setFacing(this.playerState.rotation);
      this.camera.snap(p);
    }
  }

  private onInteractKey = (e: KeyboardEvent): void => {
    // F is the primary interact key; E is kept as a legacy alias.
    if ((e.code === 'KeyF' || e.code === 'KeyE') && !e.repeat) {
      this.interactions?.interact();
    }
  };

  private onGiftKey = (e: KeyboardEvent): void => {
    if (e.code !== 'KeyG' || e.repeat) return;
    const active = this.interactions?.active;
    if (!active?.id.startsWith('npc-')) {
      this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'Get closer to a villager to offer a gift.' });
      return;
    }
    const name = active.id.slice(4);
    const gift = [...this.inventory.list()].find((it) => FriendshipSystem.isGift(it.id));
    if (!gift) {
      this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'You have nothing to give right now.' });
      return;
    }
    const reaction = reactionFor(name, gift.id);
    this.inventory.remove(gift.id);
    this.friendships.gift(name, gift.id, friendshipPoints(name, gift.id));
    this.player?.playAction('wave', 1.1);
    this.bridge.send({ type: 'inventory', items: this.inventory.list() });
    const thanks =
      reaction === 'loved'
        ? `${gift.name} — you remembered. That means a great deal.`
        : reaction === 'disliked'
          ? `${gift.name}... I will find a use for it.`
          : `Thank you for the ${gift.name}!`;
    this.bridge.send({
      type: 'dialogue',
      speaker: name,
      text: `${thanks} You are now ${this.friendships.level(name)}s.`,
    });
  };

  private onFirstGesture = (): void => {
    this.audioSystem.start();
    window.removeEventListener('pointerdown', this.onFirstGesture);
    window.removeEventListener('keydown', this.onFirstGesture);
  };

  // Mouse camera control: wheel zooms, drag orbits, a short left-click interacts.
  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.camera.zoom(e.deltaY);
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.button !== 2) return;
    this.dragging = true;
    this.dragButton = e.button;
    this.dragDistance = 0;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.dragging) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.dragDistance += Math.abs(dx) + Math.abs(dy);
    this.camera.orbit(dx, dy);
  };

  private onPointerUp = (): void => {
    if (!this.dragging) return;
    this.dragging = false;
    if (this.dragButton === 0 && this.dragDistance < 6) {
      this.interactions?.interact();
    }
  };

  private onContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  /** Push a time-of-day change to lights, sky and clouds, throttled. */
  private applyTimeOfDay(time: number, force = false): void {
    if (!force && Math.abs(time - this.ambientTime) < 0.0005) return;
    this.ambientTime = time;
    this.lighting.setTimeOfDay(time);
    this.sky.setTimeOfDay(time);
    this.clouds.setTimeOfDay(time);
    // The water reflects the live sky keys, so it is updated on the same clock.
    this.worldManager.setWaterMood(this.sky.horizonColor, this.sky.sunColor, this.sky.sunDirection);
  }

  private elapsedTime = 0;
  private update(dt: number): void {
    if (!this.running) return;
    this.elapsedTime += dt;

    // Time of day (drives lighting + audio + snapshot). The sun moves ~1/600
    // of a day per second, so rebuilding the sky every fixed tick is wasted
    // work; a 0.05% step is invisible.
    if (!this.isMenuMode) this.timeSystem.update(dt);
    this.applyTimeOfDay(this.timeSystem.time);
    this.world.time = this.timeSystem.time;
    this.world.day = this.timeSystem.day;
    this.world.weather = this.weatherSystem.current;

    // World ambience (water shader, grass sway, instanced props, seasonal drift).
    if (this.player) {
      this.worldManager.update(this.elapsedTime, dt, this.player.group.position.x, this.player.group.position.z);
      this.movement?.setDynamicCylinders(this.worldManager.wilderness.trunks);
    }

    // Season + weather.
    this.seasonSystem.update(dt);
    this.world.season = this.seasonSystem.season;
    const camPos = this.camera.camera.position;
    this.weatherSystem.update(dt, camPos);
    this.sceneManager.setFogDensity(this.weatherSystem.fogDensity());

    // Read villager blockers once per tick; both the player and the NPC pass
    // below use the same list.
    const npcBodies = this.npcs.map((npc) => npc.collisionBody);

    if (this.player && this.movement && this.playerController) {
      this.syncPlayerVisibility();
      if (this.boating && this.boat) {
        // The canoe owns the avatar while afloat: the rig just rides along.
        this.player.group.position.copy(this.boat.seatPosition());
        this.player.setFacing(this.boat.headingYaw);
        this.player.setAnim('sit');
        this.player.update(dt, 0);
        this.playerController.followOnly(dt);
        this.stats.update(dt, { running: false, swimming: false, sitting: true });
      } else {
        const frame = this.playerController.update(dt, {
          menuMode: this.isMenuMode,
          blockers: npcBodies,
        });
        if (this.isMenuMode) {
          this.player.setAnim('sit');
        } else {
          this.playerState.rotation = frame.rotation;
          this.player.setFacing(frame.rotation);
        }
        this.stats.update(dt, {
          running: frame.speed > 4.2,
          swimming: frame.swimming,
          sitting: this.movement.isSitting,
          sleeping: this.isMenuMode,
        });
        this.movement.setSpeedMultiplier(this.stats.speedFactor);
      }
      // In the menu the avatar is parked on the bench; capturing that pose
      // would make "Continue" resume at the bench and overwrite the save.
      if (!this.isMenuMode) {
        this.playerState.position = [
          this.player.group.position.x,
          this.player.group.position.y,
          this.player.group.position.z,
        ];
      }
    }

    // Gameplay modules: fishing, farming, animals, cooking, family. They pause
    // with the menu so a fishing line cannot snap while nobody is watching.
    if (!this.isMenuMode) this.playRuntime.update(dt, this.gameplayContext());

    // NPCs wander (or follow their daily schedule).
    const playerBody = this.player
      ? {
          x: this.player.group.position.x,
          z: this.player.group.position.z,
          radius: 0.4,
          top: this.player.group.position.y + PLAYER_HEIGHT,
        }
      : undefined;
    const blockers = this.npcBlockers;
    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i]!;
      npc.setWorldTime(this.world.time);
      blockers.length = 0;
      for (let j = 0; j < npcBodies.length; j++) if (j !== i) blockers.push(npcBodies[j]!);
      if (playerBody) blockers.push(playerBody);
      npc.update(dt, this.movement ?? undefined, blockers);
    }

    // Companion cat: follows the player over the same terrain sampler.
    this.cat?.update(dt, this.player?.group.position, (x, z) => this.worldManager.heightAt(x, z));
    if (this.cat) this.interactions?.setPosition('cat', this.cat.group.position);

    // The canoe rides the current, buoyant on the sampled water plane.
    if (this.boat) {
      if (this.boating) {
        const z = this.boat.group.position.z + dt * 0.9;
        const driftX = this.worldManager.terrain.riverCenterAt(z);
        this.boat.group.position.z = z;
        this.boat.group.position.x += (driftX - this.boat.group.position.x) * Math.min(1, dt * 0.5);
      }
      const boatX = this.boat.group.position.x;
      const boatZ = this.boat.group.position.z;
      this.boat.update(dt, this.elapsedTime, this.waterField.surfaceY(boatX, boatZ));
      // Keep the disembark anchor on the hull: it used to freeze at the
      // boarding point, trapping the player once the canoe drifted away.
      this.interactions?.setPosition('canoe', this.boat.group.position);
    }

    // Campfire flame/smoke animation.
    this.campfire?.update(dt, this.elapsedTime);

    // Audio responds to time + weather.
    this.audioSystem.update(dt, this.timeSystem.phase, this.weatherSystem.current);

    // Auto-save every 15s (spec §17) while playing. In the menu the avatar is
    // seated on the bench, so saving there would overwrite the journey.
    if (!this.isMenuMode) {
      this.lastSaveTime += dt;
      if (this.lastSaveTime >= 15) {
        this.lastSaveTime = 0;
        void gameStateRepo.save(this.playerState, this.world, this.inventory.serialize(), this.friendships.serialize(), [...this.discoveredLandmarks], this.playRuntime.serialize()).catch(() => {});
      }
    }
  }

  private lastTime = performance.now();
  private dtSeconds(): number {
    const now = performance.now();
    const dt = Math.min(0.25, (now - this.lastTime) / 1000);
    this.lastTime = now;
    return dt;
  }

  private buildSnapshot() {
    return {
      player: {
        x: this.playerState.position[0],
        y: this.playerState.position[1],
        z: this.playerState.position[2],
        rotation: this.playerState.rotation,
      },
      time: this.world.time,
      day: this.world.day,
      season: this.world.season,
      weather: this.world.weather,
      cameraMode: this.camera.cameraMode,
      fps: this.fps,
      drawCalls: this.renderer.instance.info.render.calls,
    };
  }

  private render(dt: number): void {
    this.adaptResolution();
    // FPS sampling.
    this.fpsAccum += dt;
    this.fpsFrames++;
    this.snapshotTimer += dt;
    if (this.fpsAccum >= 0.5) {
      this.fps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    this.sky.update();
    if (this.composer) this.composer.render();
    else this.renderer.instance.render(this.sceneManager.scene, this.camera.camera);
    this.interactionLabel.render(this.camera.camera);

    if (this.snapshotTimer >= 0.25) {
      this.snapshotTimer = 0;
      this.bridge.send({ type: 'snapshot', snapshot: this.buildSnapshot() });
    }

    // Gameplay UI state (stats, panel slices, toasts) at 4 Hz. The inventory is
    // published on the same beat: modules harvest and cook into it directly, and
    // without this the bag would only refresh on an unrelated pickup.
    this.playEmitTimer += dt;
    if (this.playEmitTimer >= 0.25) {
      this.playEmitTimer = 0;
      this.bridge.send({ type: 'playState', state: this.playRuntime.state() });
      this.bridge.send({ type: 'inventory', items: this.inventory.list() });
    }

    // Emit interaction prompt changes.
    const prompt = this.lastInteraction;
    if (prompt !== this.lastSentPrompt) {
      this.lastSentPrompt = prompt;
      this.bridge.send({ type: 'interaction', prompt });
    }
  }

  /**
   * Step the internal resolution down when frames stay slow, and back up when
   * the device has headroom again. The composer has to follow the renderer's
   * ratio, or its targets would keep the previous resolution.
   *
   * This times rendered frames directly rather than reusing the simulation
   * delta: the latter is clamped to 0.25 s, which would turn a 1 fps fallback
   * into a "250 ms" device and blunt the response.
   */
  private adaptResolution(): void {
    if (!this.adaptiveResolution) return;
    const now = performance.now();
    if (this.lastAdaptTime === 0) {
      this.lastAdaptTime = now;
      return;
    }
    const frameMs = now - this.lastAdaptTime;
    this.lastAdaptTime = now;
    const scale = this.resolution.sample(frameMs);
    if (scale === this.appliedRenderScale) return;
    this.appliedRenderScale = scale;
    if (this.renderer.setRenderScale(scale)) this.applyComposerSize();
  }

  private handleCommand(cmd: GameCommand): void {
    switch (cmd.type) {
      case 'setMenuMode':
        this.setMenuMode(cmd.isMenu);
        break;
      case 'setCharacterModel':
        this.player?.setModel(cmd.model);
        break;
      case 'setCameraMode':
        this.camera.setMode(cmd.mode);
        this.settings.camera.mode = cmd.mode;
        this.syncPlayerVisibility();
        break;
      case 'setFollowDistance':
        this.camera.setFollowDistance(cmd.distance);
        this.settings.camera.followDistance = cmd.distance;
        break;
      case 'setQuality': {
        // The preset is the single source of truth for the pixel caps. A save
        // made by an older build can carry a stale maxPixelCount (the old low
        // default was 4K), and trusting it here would quietly undo the low
        // preset on exactly the machines that chose it. Only the shadow toggle
        // is a genuine per-user override.
        const preset = { ...resolveGraphics(cmd.settings.quality), shadows: cmd.settings.shadows };
        this.settings.graphics = preset;
        this.renderer.applySettings(preset);
        this.resolution.reset();
        this.appliedRenderScale = 1;
        this.lastAdaptTime = 0;
        this.renderer.setRenderScale(1);
        this.lighting.setShadows(preset.shadows);
        this.lighting.setShadowMapSize(this.shadowMapSize());
        // Samples, AO and FXAA all live on the composer, so the preset change
        // needs a fresh chain rather than just a renderer flag.
        this.buildComposer();
        break;
      }
      case 'setAudio':
        this.settings.audio = cmd.settings;
        this.audioSystem.setSettings(cmd.settings);
        break;
      case 'moveInput':
        this.movement?.setVirtualInput(cmd.x, cmd.z, cmd.run);
        break;
      case 'jump':
        this.movement?.requestJump();
        break;
      case 'interact':
        this.interactions?.interact();
        break;
      case 'playAction':
        if (this.playRuntime.handleAction(cmd.action, cmd.payload)) {
          this.bridge.send({ type: 'playState', state: this.playRuntime.state() });
        }
        break;
      case 'setPaused':
        this.manuallyPaused = cmd.paused;
        if (cmd.paused) {
          // The loop stops here, so an armed jump would never integrate and
          // would fire on the next resume. Drop it instead.
          this.movement?.cancelJump();
          this.movement?.setVirtualInput(0, 0, false);
          this.loop.stop();
        } else if (this.running && !this.suspendedByPage) this.loop.start();
        break;
      case 'setReducedMotion':
        this.settings.reducedMotion = cmd.value;
        this.campfire?.setReducedMotion(cmd.value);
        this.weatherSystem.setReducedMotion(cmd.value);
        break;
      case 'setTimeOfDay':
        this.timeSystem.setTime(cmd.time);
        this.applyTimeOfDay(cmd.time, true);
        break;
      case 'setSeason':
        this.seasonSystem.setSeason(cmd.season as WorldState['season']);
        this.world.season = cmd.season as WorldState['season'];
        break;
      case 'setWeather':
        // Weather cycles automatically; setting is a debug override for now.
        this.world.weather = cmd.weather as WorldState['weather'];
        break;
      case 'teleport':
        this.movement?.cancelJump();
        this.playerState.position = [cmd.x, cmd.y, cmd.z];
        if (this.player) {
          // y=0 keeps the harness's "drop to terrain" meaning; an explicit
          // height now actually lands on a rooftop or bridge.
          const y = cmd.y !== 0 ? cmd.y : this.worldManager.heightAt(cmd.x, cmd.z);
          this.player.group.position.set(cmd.x, y, cmd.z);
          this.playerState.position = [cmd.x, y, cmd.z];
          this.worldManager.update(this.elapsedTime, 0, cmd.x, cmd.z);
          this.camera.snap(this.player.group.position);
        }
        break;
      case 'useItem': {
        const text = this.inventory.use(cmd.id);
        this.bridge.send({ type: 'inventory', items: this.inventory.list() });
        if (text) this.bridge.send({ type: 'dialogue', speaker: 'You', text });
        break;
      }
      case 'dropItem':
        if (this.inventory.remove(cmd.id)) {
          this.bridge.send({ type: 'inventory', items: this.inventory.list() });
          this.bridge.send({ type: 'dialogue', speaker: 'You', text: `You leave the ${ITEM_DEFS[cmd.id]?.name ?? 'item'} behind.` });
        }
        break;
      case 'saveState':
        void gameStateRepo.save(this.playerState, this.world, this.inventory.serialize(), this.friendships.serialize(), [...this.discoveredLandmarks], this.playRuntime.serialize()).catch(() => {});
        void settingsRepo.save(this.settings).catch(() => {});
        break;
      case 'connectGithub':
        void this.connectGithub(cmd.username, cmd.token);
        break;
      case 'disconnectGithub':
        this.githubWorld.dispose();
        break;
      case 'spawnGithubKeepsake':
        this.spawnNextKeepsake();
        break;
    }
  }

  private syncPlayerVisibility(): void {
    if (!this.player) return;
    // The first-person camera lives inside the avatar. Hide the entire player
    // subtree in that mode so arms, torso, and accessory meshes never clip
    // into the view. Menu/third-person retain the full character silhouette.
    this.player.group.visible = this.isMenuMode || this.camera.cameraMode !== 'firstPerson';
  }

  private async connectGithub(username: string, token?: string): Promise<void> {
    try {
      const { GithubInterpreter } = await import('@/github/interpreter/github-interpreter');
      const interpreter = new GithubInterpreter();
      const result = await interpreter.interpret(username, token);
      this.githubWorld.setPending(result.discoveries);
      this.spawnNextKeepsake();
    } catch {
      // Non-fatal: GitHub is optional (spec §16).
    }
  }

  private spawnNextKeepsake(): void {
    const villageCenter = this.worldManager.village.group.position;
    const placement = this.githubWorld.spawnNext(villageCenter);
    if (placement) {
      this.lastInteraction = `[E] ${placement.milestone.label}`;
    }
  }

  private onResize = (): void => {
    const w = this.container.clientWidth;
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h);
    this.camera.setAspect(w / h);
    this.applyComposerSize();
  };

  private onPageBlur = (): void => {
    this.suspendForPage();
  };

  private onPageFocus = (): void => {
    if (!document.hidden) this.resumeFromPage();
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) this.suspendForPage();
    else this.resumeFromPage();
  };

  private suspendForPage(): void {
    if (!this.running || this.suspendedByPage) return;
    this.suspendedByPage = true;
    this.movement?.cancelJump();
    this.loop.stop();
  }

  private resumeFromPage(): void {
    if (!this.suspendedByPage) return;
    this.suspendedByPage = false;
    // The gap while the tab was hidden is not a slow frame.
    this.lastAdaptTime = 0;
    if (this.running && !this.manuallyPaused) this.loop.start();
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('blur', this.onPageBlur);
    window.removeEventListener('focus', this.onPageFocus);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('keydown', this.onInteractKey);
    window.removeEventListener('keydown', this.onGiftKey);
    window.removeEventListener('pointerdown', this.onFirstGesture);
    window.removeEventListener('keydown', this.onFirstGesture);
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('wheel', this.onWheel);
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.movement?.dispose();
    this.interactions?.dispose();
    this.campfire?.dispose();
    this.playRuntime.dispose();
    this.animations.dispose();
    this.context = null;
    this.boat?.dispose();
    this.boat = null;
    for (const npc of this.npcs) npc.dispose();
    this.npcs.length = 0;
    this.weatherSystem.dispose();
    this.audioSystem.dispose();
    this.githubWorld.dispose();
    this.worldManager.dispose();
    this.interactionLabel.dispose();
    if (this.composer) {
      for (const pass of this.composer.passes) pass.dispose();
      this.composer.dispose();
    }
    this.renderer.dispose();
    this.sceneManager.dispose();
    this.lighting.dispose();
    this.sky.dispose();
    this.clouds.dispose();
    delete (window as unknown as { __gitakure?: unknown }).__gitakure;
    this.bridge.onCommand(() => {});
  }
}

export { gameBridge };
export type { GameCommand };
export const GAME_DEFAULT_SETTINGS = DEFAULT_SETTINGS;
