import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { GameLoop } from './GameLoop';
import { GameBridge, gameBridge, type GameCommand } from './GameBridge';
import { resolveGraphics } from './GameConfig';
import { Renderer } from '@/game/rendering/Renderer';
import { SceneManager } from '@/game/rendering/SceneManager';
import { CameraController } from '@/game/rendering/CameraController';
import { Lighting } from '@/game/rendering/Lighting';
import { SkySystem } from '@/game/rendering/SkySystem';
import { CloudSystem } from '@/game/rendering/CloudSystem';
import { WorldManager } from '@/game/world/WorldManager';
import { Player } from '@/game/entities/Player';
import { Campfire } from '@/game/entities/Campfire';
import { NPC, type NPCRole } from '@/game/entities/NPC';
import { MovementSystem, PLAYER_HEIGHT } from '@/game/systems/MovementSystem';
import { InteractionSystem } from '@/game/systems/InteractionSystem';
import { InventorySystem, ITEM_DEFS, ENERGY_BY_ITEM } from '@/game/systems/InventorySystem';
import { FarmSystem } from '@/game/systems/FarmSystem';
import { FriendshipSystem } from '@/game/systems/FriendshipSystem';
import { reactionFor, friendshipPoints } from '@/game/systems/VillagerPreferences';
import { EnergySystem, MAX_ENERGY } from '@/game/systems/EnergySystem';
import { FishingSystem } from '@/game/systems/FishingSystem';
import { EconomySystem } from '@/game/systems/EconomySystem';
import { QuestSystem, type Quest } from '@/game/systems/QuestSystem';
import { MiningSystem } from '@/game/systems/MiningSystem';
import { CookingSystem } from '@/game/systems/CookingSystem';
import { SkillSystem, type SkillId } from '@/game/systems/SkillSystem';
import { FestivalSystem } from '@/game/systems/FestivalSystem';
import { TimeSystem } from '@/game/systems/TimeSystem';
import { WeatherSystem } from '@/game/systems/WeatherSystem';
import { SeasonSystem } from '@/game/systems/SeasonSystem';
import { AudioSystem } from '@/game/systems/AudioSystem';
import { GitHubWorldSystem } from '@/game/systems/GitHubWorldSystem';
import { Cat } from '@/game/entities/Cat';
import { createStoneLantern } from '@/game/procedural/props';
import { setSurfaceAnisotropy } from '@/game/procedural/textures';
import { Rng } from '@/utils/rng';
import { gameStateRepo, settingsRepo } from '@/database/repositories';
import { DEFAULT_SETTINGS, type GameSettings, type PlayerState, type WorldState } from '@/types';

/**
 * Game — top-level Three.js orchestrator. Owns the renderer, scene, camera,
 * lighting, loop, and the world systems. Communicates with Vue only through
 * the typed GameBridge. No Three.js objects are exposed to Pinia.
 */
export class Game {
  private readonly bridge: GameBridge;
  private readonly container: HTMLElement;
  private readonly loop: GameLoop;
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
  private readonly energy = new EnergySystem();
  private readonly fishing = new FishingSystem();
  private readonly economy = new EconomySystem();
  private readonly quests = new QuestSystem();
  private readonly mining = new MiningSystem();
  private readonly cooking = new CookingSystem();
  private readonly skills = new SkillSystem();
  private readonly festivals = new FestivalSystem();
  private readonly mineInteractables: Array<{ id: string; label: string }> = [];
  private readonly discoveredLandmarks = new Set<string>();
  private farm: FarmSystem | null = null;
  private farmSave: { plantedAt: number | null; crop: string } | undefined;
  private timeSystem: TimeSystem;
  private weatherSystem: WeatherSystem;
  private seasonSystem: SeasonSystem;
  private audioSystem: AudioSystem;
  private githubWorld: GitHubWorldSystem;
  private npcs: NPC[] = [];
  private cat: Cat | null = null;
  private lantern: THREE.Group | null = null;
  private isMenuMode = true;
  private resumeTime = 0.725;
  private resumeDay = 1;
  private composer: EffectComposer | null = null;
  private gtao: GTAOPass | null = null;
  private lastSaveTime = 0;

  private settings: GameSettings;
  private playerState: PlayerState;
  private world: WorldState;
  private running = false;
  private loadedSavedState = false;
  private suspendedByPage = false;
  private manuallyPaused = false;
  private lastInteraction: string | null = null;
  private lastSentPrompt: string | null = null;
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
    this.bridge.onCommand((cmd) => this.handleCommand(cmd));

    this.loop = new GameLoop();
    this.renderer = new Renderer(container, resolveGraphics(settings.graphics.quality));
    this.sceneManager = new SceneManager();
    this.camera = new CameraController(
      container.clientWidth / Math.max(1, container.clientHeight),
      {
        mode: settings.camera.mode,
        followDistance: settings.camera.followDistance,
        fov: settings.camera.fov,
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
    this.clouds = new CloudSystem(this.sceneManager.scene);
    this.worldManager = new WorldManager(1);
    this.sceneManager.scene.add(this.worldManager.group);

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

    this.bridge.send({ type: 'ready' });

    // The frame-time harness reads renderer.info from here. Measurement used to
    // be guesswork, so the stats need to be reachable from the page.
    (window as unknown as { __gitakure?: unknown }).__gitakure = {
      renderer: this.renderer.instance,
    };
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
  }

  async start(): Promise<void> {
    // Load persisted settings + player/world state (spec §17).
    try {
      const savedSettings = await settingsRepo.load();
      if (savedSettings) this.settings = savedSettings;
      const savedState = await gameStateRepo.load();
      if (savedState) {
        this.loadedSavedState = true;
        this.playerState = savedState.player;
        this.world = savedState.world;
        this.timeSystem.setTime(savedState.world.time);
        this.resumeTime = savedState.world.time;
        this.resumeDay = savedState.world.day;
        this.inventory.load(savedState.inventory);
        this.farmSave = savedState.farm;
        this.friendships.load(savedState.friendships);
        this.energy.load(savedState.energy);
        this.economy.load(savedState.coins);
        this.quests.load(savedState.quests);
        for (const id of savedState.discoveredLandmarks ?? []) this.discoveredLandmarks.add(id);
        this.mining.load(savedState.mining);
        this.skills.load(savedState.skills);
        this.festivals.load(savedState.festival);
      }
    } catch {
      // Dexie unavailable — start fresh.
    }

    await this.buildWorld();
    this.running = true;
    this.loop.start();
    this.bridge.send({ type: 'energy', current: this.energy.current, max: MAX_ENERGY });
    this.bridge.send({ type: 'inventory', items: this.inventory.list() });
    this.bridge.send({ type: 'shop', coins: this.economy.coins, items: this.inventory.list() });
    this.bridge.send({ type: 'quests', quests: this.quests.list() });
    this.bridge.send({ type: 'skills', skills: this.skills.list() });
    this.bridge.send({ type: 'ready' });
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
      this.bridge.send({ type: 'interaction', prompt });
    });
        const spendEnergy = (amount: number): boolean => {
      if (!this.energy.spend(amount)) {
        this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'You are too tired. Rest by the campfire.' });
        return false;
      }
      this.bridge.send({ type: 'energy', current: this.energy.current, max: MAX_ENERGY });
      return true;
    };
    const collect = (id: string, text: string) => {
      if (!spendEnergy(this.skillCost('foraging', 2))) return;
      this.gainSkill('foraging');
      this.inventory.add(id);
      this.advanceQuest('forage');
      this.player?.playAction('harvest');
      this.bridge.send({ type: 'inventory', items: this.inventory.list() });
      this.bridge.send({ type: 'dialogue', speaker: 'You', text });
    };
    this.interactions.add({
      id: 'campfire',
      label: 'Rest by the campfire',
      position: this.worldManager.campfirePosition.clone().add(new THREE.Vector3(0, 0.5, 0)),
      radius: 2.5,
      sit: true,
      onInteract: () => {
        if (this.movement?.isSitting) {
          this.energy.rest();
          this.timeSystem.setTime(0.25);
          this.world.day = this.timeSystem.day + 1;
          this.timeSystem.day = this.world.day;
          this.bridge.send({ type: 'energy', current: this.energy.current, max: MAX_ENERGY });
          this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'You wake with the sunrise, fully rested.' });
        }
      },
    });
    this.interactions.add({
      id: 'fishing',
      label: 'Fish by the river',
      position: new THREE.Vector3(0, this.worldManager.heightAt(0, 0) + 0.5, 0),
      radius: 2.5,
      onInteract: () => {
        if (this.fishing.phase === 'idle' || this.fishing.phase === 'caught' || this.fishing.phase === 'missed') {
          if (!spendEnergy(this.skillCost('fishing', 3))) return;
          this.fishing.reset();
          this.fishing.cast();
          this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'You cast your line into the quiet water...' });
        } else {
          const catchId = this.fishing.reel();
          if (catchId) {
            this.inventory.add(catchId, 1 + this.skills.bonus('fishing'));
            this.gainSkill('fishing');
            this.advanceQuest('fish');
            this.player?.playAction('harvest');
            this.bridge.send({ type: 'inventory', items: this.inventory.list() });
            this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'A silver fish tugs at the line — you reel it in!' });
          } else {
            this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'The fish slipped away. Cast again!' });
          }
        }
        this.fishing.reset();
      },
    });

    this.interactions.add({
      id: 'house',
      label: 'Enter the cottage',
      position: new THREE.Vector3(18, this.worldManager.heightAt(18, -10) + 0.5, -10),
      radius: 2.5,
      onInteract: () => {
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
      interactions.add({
        id,
        label,
        position: new THREE.Vector3(x, this.worldManager.heightAt(x, z) + 0.5, z),
        radius,
        onInteract: () => {
          if (!this.discoveredLandmarks.has(id)) {
            this.discoveredLandmarks.add(id);
            this.advanceQuest('explore');
          }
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
      'You bow beneath the old gate. The quiet restores you.',
      undefined,
      () => {
        this.energy.restore(15);
        this.bridge.send({ type: 'energy', current: this.energy.current, max: MAX_ENERGY });
      });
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
            'Omikuji — Great Blessing: The monsoon breeze favors your travels (+20 Energy).',
            'Omikuji — River’s Favor: Calm waters shimmer beneath your feet (+20 Energy, +5 coins).',
            'Omikuji — Sunlit Harvest: Warm earth blesses every seed you sow (+20 Energy).',
            'Omikuji — Artisan’s Spark: Timber and stone yield willingly today (+20 Energy).',
          ];
          const text = fortunes[Math.floor(Math.random() * fortunes.length)]!;
          this.energy.restore(20);
          if (text.includes('+5 coins')) {
            this.economy.coins += 5;
            this.bridge.send({ type: 'shop', coins: this.economy.coins, items: this.inventory.list() });
          }
          this.bridge.send({ type: 'energy', current: this.energy.current, max: MAX_ENERGY });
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
        this.energy.restore(15);
        this.bridge.send({ type: 'energy', current: this.energy.current, max: MAX_ENERGY });
      });

    // Kerala Charupadi Veranda Bench & Tea Brewing at the Main Manor (-13, -10.2)
    this.interactions.add({
      id: 'manor-charupadi',
      label: 'Rest on the veranda charupadi & sip tea',
      position: new THREE.Vector3(-12, this.worldManager.heightAt(-12, -10) + 0.5, -10),
      radius: 2.6,
      sit: true,
      onInteract: () => {
        if (this.inventory.count('tea') > 0 && this.inventory.remove('tea', 1)) {
          this.energy.restore(40);
          this.audioSystem.playWaterChime();
          this.bridge.send({ type: 'inventory', items: this.inventory.list() });
          this.bridge.send({ type: 'energy', current: this.energy.current, max: MAX_ENERGY });
          this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'You brew spiced cardamom matcha on the veranda and rest (+40 Energy).' });
        } else {
          this.energy.restore(10);
          this.bridge.send({ type: 'energy', current: this.energy.current, max: MAX_ENERGY });
          this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'You lean back on the cool teak charupadi beneath the eaves (+10 Energy).' });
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
    addLandmark('riverstone', 'Collect a river stone', 8, 8, 2,
      'You pocket a smooth stone from the bank.', 'stone');
    addLandmark('mushrooms', 'Gather forest mushrooms', 3, -5, 2,
      'A cluster of earthy mushrooms hides in the moss.', 'mushroom');

    // Stardew-inspired farm plot beside the village path.
    const farmX = 5, farmZ = 12;
    this.farm = new FarmSystem(farmX, this.worldManager.heightAt(farmX, farmZ), farmZ);
    this.farm.load(this.farmSave);
    scene.add(this.farm.group);
    const farmInteractable = {
      id: 'farm',
      label: this.farm.label,
      position: new THREE.Vector3(farmX, this.worldManager.heightAt(farmX, farmZ) + 0.5, farmZ),
      radius: 2.4,
      onInteract: () => {
        const farm = this.farm;
        if (!farm) return;
        if (!farm.isPlanted) {
          if (!this.inventory.has('seed')) {
            this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'You need seeds. The market stall sells them.' });
            return;
          }
          if (!spendEnergy(this.skillCost('farming', 5))) return;
          this.inventory.remove('seed');
          farm.plant(this.world.day + this.world.time);
          this.gainSkill('farming');
          this.player?.playAction('harvest');
          this.bridge.send({ type: 'inventory', items: this.inventory.list() });
          this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'You plant the seeds in the tilled earth.' });
        } else if (farm.ready) {
          if (!spendEnergy(this.skillCost('farming', 3))) return;
          const crop = farm.harvest();
          if (crop) {
            this.inventory.add(crop, 2 + this.skills.bonus('farming'));
            this.gainSkill('farming');
            this.advanceQuest('farm');
            this.player?.playAction('harvest');
            this.bridge.send({ type: 'inventory', items: this.inventory.list() });
            this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'The sakura blossoms have grown! You harvest two flowers.' });
          }
        } else {
          this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'The sprouts are still growing. Come back later.' });
        }
        farmInteractable.label = farm.label;
      },
    };
    this.interactions.add(farmInteractable);

    // Village quarry: mine a node, then wait for it to regrow.
    for (const node of this.mining.nodes) {
      const interactable = {
        id: node.id,
        label: 'Mine the rock face',
        position: new THREE.Vector3(node.x, this.worldManager.heightAt(node.x, node.z) + 0.5, node.z),
        radius: 2.2,
        onInteract: () => {
          if (!spendEnergy(this.skillCost('mining', 5))) return;
          const reward = this.mining.mine(node.id, Math.random());
          if (!reward) {
            this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'This rock has been worked out. It will weather again soon.' });
            return;
          }
          this.inventory.add(reward, 1 + this.skills.bonus('mining'));
          this.gainSkill('mining');
          this.advanceQuest('forage');
          this.player?.playAction('harvest');
          this.bridge.send({ type: 'inventory', items: this.inventory.list() });
          this.bridge.send({ type: 'dialogue', speaker: 'You', text: reward === 'ore' ? 'A glittering seam of ore! Into the pack it goes.' : 'You chip a loose stone from the face.' });
          interactable.label = this.mining.isAvailable(node.id) ? 'Mine the rock face' : 'Rock face (worked out)';
        },
      };
      this.mineInteractables.push(interactable);
      this.interactions.add(interactable);
    }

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
    for (const def of npcDefs) {
      const y = def.y ?? this.worldManager.heightAt(def.x, def.z);
      const npc = new NPC(
        { name: def.name, role: def.role, wanderRadius: def.wanderRadius, seed: npcRng.int(0, 9999), schedule: schedules[def.name] },
        new THREE.Vector3(def.x, y, def.z),
      );
      this.npcs.push(npc);
      scene.add(npc.group);

      this.interactions.add({
        id: `npc-${def.name}`,
        label: `Talk to ${def.name}`,
        position: npc.group.position,
        radius: 2.4,
        onInteract: () => {
          if (this.player) {
            const dialogue = npc.talkTo(this.player.group.position);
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

    // Stone Lantern near bench on riverbank
    this.lantern = createStoneLantern({ withLight: true });
    this.lantern.position.set(benchPos.x + 1.8, this.worldManager.heightAt(benchPos.x + 1.8, benchPos.z - 0.8), benchPos.z - 0.8);
    scene.add(this.lantern);

    this.lighting.setTimeOfDay(this.world.time);
    this.lighting.setShadowMapSize(this.shadowMapSize());
    this.setMenuMode(this.isMenuMode);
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
      if (this.player) {
        this.player.group.position.set(benchPos.x, benchPos.y + 0.03, benchPos.z);
        this.player.setFacing(Math.PI + 0.5);
        this.player.setAnim('sit');
      }
      // Golden hour: the sun sits just above the horizon behind the village.
      this.timeSystem.day = this.resumeDay;
      this.timeSystem.setTime(0.74);
      this.lighting.setTimeOfDay(0.74);
      this.sky.setTimeOfDay(0.74);
      this.clouds.setTimeOfDay(0.74);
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
      this.lighting.setTimeOfDay(this.resumeTime);
      this.sky.setTimeOfDay(this.resumeTime);
      this.clouds.setTimeOfDay(this.resumeTime);
      this.camera.setMode(this.settings.camera.mode);
      this.syncPlayerVisibility();
      const p = new THREE.Vector3(...this.playerState.position);
      this.camera.snap(p);
    }
  }

  private onInteractKey = (e: KeyboardEvent): void => {
    // F is the primary interact key; E is kept as a legacy alias.
    if ((e.code === 'KeyF' || e.code === 'KeyE') && !e.repeat) {
      this.interactions?.interact();
    }
  };

  private gainSkill(id: SkillId): void {
    if (this.skills.add(id)) {
      this.bridge.send({ type: 'dialogue', speaker: 'Journal', text: `Your ${id} skill improved to level ${this.skills.level(id)}!` });
    }
    this.bridge.send({ type: 'skills', skills: this.skills.list() });
  }

  private skillCost(id: SkillId, base: number): number {
    return Math.max(1, base - this.skills.discount(id));
  }

  private advanceQuest(id: string): void {
    const done: Quest | null = this.quests.advance(id);
    if (done) {
      this.economy.coins += 15;
      this.bridge.send({ type: 'dialogue', speaker: 'Journal', text: `Quest complete: ${done.title}! +15 coins.` });
      this.bridge.send({ type: 'shop', coins: this.economy.coins, items: this.inventory.list() });
    }
    this.bridge.send({ type: 'quests', quests: this.quests.list() });
  }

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
    if (!this.energy.spend(2)) {
      this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'You are too tired to offer a gift.' });
      return;
    }
    this.bridge.send({ type: 'energy', current: this.energy.current, max: MAX_ENERGY });
    const reaction = reactionFor(name, gift.id);
    this.inventory.remove(gift.id);
    this.friendships.gift(name, gift.id, friendshipPoints(name, gift.id));
    this.gainSkill('social');
    this.advanceQuest('friends');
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

  private elapsedTime = 0;
  private update(dt: number): void {
    if (!this.running) return;
    this.elapsedTime += dt;

    // Time of day (drives lighting + audio + snapshot).
    this.timeSystem.update(dt);
    this.lighting.setTimeOfDay(this.timeSystem.time);
    this.sky.setTimeOfDay(this.timeSystem.time);
    this.clouds.setTimeOfDay(this.timeSystem.time);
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
    const festival = this.festivals.begin(this.world.season, this.world.day);
    if (festival) {
      this.economy.coins += festival.reward;
      this.bridge.send({ type: 'shop', coins: this.economy.coins, items: this.inventory.list() });
      this.bridge.send({ type: 'dialogue', speaker: 'Village', text: `${festival.name}: ${festival.description} (+${festival.reward} coins)` });
    }
    this.bridge.send({ type: 'festival', name: this.festivals.current(this.world.season, this.world.day)?.name ?? null });
    this.mining.update(dt);
    for (const node of this.mining.nodes) {
      const prompt = this.mineInteractables.find((p) => p.id === node.id);
      if (prompt) prompt.label = this.mining.isAvailable(node.id) ? 'Mine the rock face' : 'Rock face (worked out)';
    }
    const camPos = this.camera.camera.position;
    this.weatherSystem.update(dt, camPos);
    this.sceneManager.setFogDensity(this.weatherSystem.fogDensity());

    if (this.player && this.movement) {
      this.syncPlayerVisibility();
      // Energy: exhaustion slows movement; sitting by the fire restores it.
      this.energy.tick(dt, this.movement.isSitting && !this.isMenuMode);
      this.fishing.update(dt);
      this.movement.setSpeedMultiplier(this.energy.exhausted ? 0.5 : 0.85 + this.energy.ratio * 0.15);
      const lookYaw = this.camera.lookYaw;
      const npcBodies = this.npcs.map((npc) => npc.collisionBody);
      this.movement.update(dt, this.player.group.position, lookYaw, npcBodies);
      if (this.movement.justLanded) this.player.triggerLand();
      this.playerState.position = [this.player.group.position.x, this.player.group.position.y, this.player.group.position.z];
      this.playerState.rotation =
        this.camera.cameraMode === 'firstPerson'
          ? lookYaw + Math.PI
          : this.movement.facingYaw;
      if (!this.isMenuMode) {
        this.player.setFacing(this.playerState.rotation);
      }

      // Animation state.
      const speed = this.movement.speed;
      if (this.isMenuMode) {
        this.player.setAnim('sit');
      } else if (this.movement.isSitting) {
        this.player.setAnim('sit');
      } else if (this.movement.isAirborne) {
        this.player.setAnim('jump');
      } else if (speed > 0.1) {
        this.player.setAnim('walk');
      } else {
        this.player.setAnim('idle');
      }
      this.player.update(dt, speed);

      // Interaction proximity.
      this.interactions?.update(this.player.group.position);

      // Camera follow. No collider list: raycasting against the player's own
      // meshes would pull the camera into the character.
      const playerVec = this.player.group.position;
      this.camera.update(playerVec, dt);
      this.lighting.setFollowTarget(this.player.group);
      this.lighting.updateShadow();
    }

    // NPCs wander (or follow their daily schedule).
    const playerBody = this.player
      ? {
          x: this.player.group.position.x,
          z: this.player.group.position.z,
          radius: 0.4,
          top: this.player.group.position.y + PLAYER_HEIGHT,
        }
      : undefined;
    const npcBodies = this.npcs.map((npc) => npc.collisionBody);
    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i]!;
      npc.setWorldTime(this.world.time);
      const blockers = npcBodies.filter((_, index) => index !== i);
      if (playerBody) blockers.push(playerBody);
      npc.update(dt, this.movement ?? undefined, blockers);
    }
    if (this.farm) this.farm.update(this.world.day + this.world.time, this.world.season);

    // Companion cat animation.
    this.cat?.update(dt);

    // Campfire flame/smoke animation.
    this.campfire?.update(dt, this.elapsedTime);

    // Audio responds to time + weather.
    this.audioSystem.update(dt, this.timeSystem.phase, this.weatherSystem.current);

    // Auto-save every 15s (spec §17).
    this.lastSaveTime += dt;
    if (this.lastSaveTime >= 15) {
      this.lastSaveTime = 0;
      void gameStateRepo.save(this.playerState, this.world, this.inventory.serialize(), this.farm?.serialize(), this.friendships.serialize(), this.energy.serialize(), this.economy.serialize(), this.quests.serialize(), [...this.discoveredLandmarks], this.mining.serialize(), this.skills.serialize(), this.festivals.serialize()).catch(() => {});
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
    this.composer?.render() ?? this.renderer.instance.render(this.sceneManager.scene, this.camera.camera);

    if (this.snapshotTimer >= 0.25) {
      this.snapshotTimer = 0;
      this.bridge.send({ type: 'energy', current: this.energy.current, max: MAX_ENERGY });
      this.bridge.send({ type: 'fishing', phase: this.fishing.phase, progress: this.fishing.progress });
      this.bridge.send({ type: 'snapshot', snapshot: this.buildSnapshot() });
    }

    // Emit interaction prompt changes.
    const prompt = this.lastInteraction;
    if (prompt !== this.lastSentPrompt) {
      this.lastSentPrompt = prompt;
      this.bridge.send({ type: 'interaction', prompt });
    }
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
      case 'setQuality':
        this.settings.graphics = cmd.settings;
        this.renderer.applySettings(cmd.settings);
        this.lighting.setShadows(cmd.settings.shadows);
        this.lighting.setShadowMapSize(this.shadowMapSize());
        // Samples, AO and FXAA all live on the composer, so the preset change
        // needs a fresh chain rather than just a renderer flag.
        this.buildComposer();
        break;
      case 'setAudio':
        this.settings.audio = cmd.settings;
        this.audioSystem.setSettings(cmd.settings);
        break;
      case 'setPaused':
        this.manuallyPaused = cmd.paused;
        if (cmd.paused) {
          // The loop stops here, so an armed jump would never integrate and
          // would fire on the next resume. Drop it instead.
          this.movement?.cancelJump();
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
        this.lighting.setTimeOfDay(cmd.time);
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
        this.playerState.position = [cmd.x, cmd.y, cmd.z];
        if (this.player) {
          this.player.group.position.set(cmd.x, this.worldManager.heightAt(cmd.x, cmd.z), cmd.z);
          this.worldManager.update(this.elapsedTime, 0, cmd.x, cmd.z);
          this.camera.snap(this.player.group.position);
        }
        break;
      case 'useItem': {
        const restore = ENERGY_BY_ITEM[cmd.id] ?? 0;
        const text = this.inventory.use(cmd.id);
        this.bridge.send({ type: 'inventory', items: this.inventory.list() });
        if (restore > 0 && text) this.energy.restore(restore);
        this.bridge.send({ type: 'energy', current: this.energy.current, max: MAX_ENERGY });
        if (text) this.bridge.send({ type: 'dialogue', speaker: 'You', text });
        break;
      }
      case 'dropItem':
        if (this.inventory.remove(cmd.id)) {
          this.bridge.send({ type: 'inventory', items: this.inventory.list() });
          this.bridge.send({ type: 'dialogue', speaker: 'You', text: `You leave the ${ITEM_DEFS[cmd.id]?.name ?? 'item'} behind.` });
        }
        break;
      case 'buyItem': {
        if (this.economy.buy(cmd.id, (id) => this.inventory.add(id))) {
          this.bridge.send({ type: 'inventory', items: this.inventory.list() });
          this.bridge.send({ type: 'shop', coins: this.economy.coins, items: this.inventory.list() });
          this.bridge.send({ type: 'dialogue', speaker: 'Shopkeeper', text: 'Purchased. Enjoy your day in the village.' });
        }
        break;
      }
      case 'sellItem': {
        if (this.economy.sell(cmd.id, (id) => this.inventory.remove(id), () => {})) {
          this.bridge.send({ type: 'inventory', items: this.inventory.list() });
          this.bridge.send({ type: 'shop', coins: this.economy.coins, items: this.inventory.list() });
          this.bridge.send({ type: 'dialogue', speaker: 'Shopkeeper', text: 'A fair price. Thank you!' });
        }
        break;
      }
      case 'saveState':
        void gameStateRepo.save(this.playerState, this.world, this.inventory.serialize(), this.farm?.serialize(), this.friendships.serialize(), this.energy.serialize(), this.economy.serialize(), this.quests.serialize(), [...this.discoveredLandmarks], this.mining.serialize(), this.skills.serialize(), this.festivals.serialize()).catch(() => {});
        void settingsRepo.save(this.settings).catch(() => {});
        break;
      case 'claimQuest':
        if (this.quests.claim(cmd.id)) {
          this.economy.coins += 10;
          this.bridge.send({ type: 'shop', coins: this.economy.coins, items: this.inventory.list() });
          this.bridge.send({ type: 'quests', quests: this.quests.list() });
          this.bridge.send({ type: 'dialogue', speaker: 'Journal', text: 'Reward claimed: +10 coins.' });
        }
        break;
      case 'cookItem': {
        const recipe = this.cooking.cook(
          cmd.id,
          (item, n) => this.inventory.count(item) >= n && this.inventory.remove(item, n),
          (item) => this.inventory.add(item),
        );
        if (recipe) {
          this.bridge.send({ type: 'inventory', items: this.inventory.list() });
          this.bridge.send({ type: 'shop', coins: this.economy.coins, items: this.inventory.list() });
          this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'You prepare a warm meal at the campfire.' });
        }
        break;
      }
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
      this.lastInteraction = `[F] ${placement.milestone.label}`;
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
    if (this.running && !this.manuallyPaused) this.loop.start();
  }

  dispose(): void {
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
    for (const npc of this.npcs) npc.dispose();
    this.npcs.length = 0;
    this.weatherSystem.dispose();
    this.audioSystem.dispose();
    this.githubWorld.dispose();
    this.worldManager.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    this.sceneManager.dispose();
    this.lighting.dispose();
    this.sky.dispose();
    this.clouds.dispose();
    this.bridge.onCommand(() => {});
  }
}

export { gameBridge };
export type { GameCommand };
export const GAME_DEFAULT_SETTINGS = DEFAULT_SETTINGS;
