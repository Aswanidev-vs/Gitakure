import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GameLoop } from './GameLoop';
import { GameBridge, gameBridge, type FieldNoteEntry, type GameCommand, type LifeLedgerSnapshot, type WorkOrdersSnapshot } from './GameBridge';
import { resolveGraphics } from './GameConfig';
import { Renderer } from '@/game/rendering/Renderer';
import { ResolutionScaler } from '@/game/rendering/ResolutionScaler';
import { SceneManager } from '@/game/rendering/SceneManager';
import { CameraController } from '@/game/rendering/CameraController';
import { Lighting } from '@/game/rendering/Lighting';
import { PointLightPool } from '@/game/rendering/PointLightPool';
import { SkySystem } from '@/game/rendering/SkySystem';
import { AtmosphereClock } from '@/game/rendering/AtmosphereClock';
import { InteractionLabel } from '@/game/rendering/InteractionLabel';
import { CloudSystem } from '@/game/rendering/CloudSystem';
import { WorldManager } from '@/game/world/WorldManager';
import { BasinSystem, CLIMATES, CULTURES, type BasinInfo } from '@/game/world/BasinSystem';
import { DeltaStore, HOME_CELL, migrateLegacySaves } from '@/game/world/DeltaStore';
import { Player } from '@/game/entities/Player';
import { Campfire } from '@/game/entities/Campfire';
import { NPC, type NPCRole, type NPCScheduleEntry } from '@/game/entities/NPC';
import { MovementSystem, PLAYER_HEIGHT, type CylinderCollider } from '@/game/systems/MovementSystem';
import { InteractionSystem } from '@/game/systems/InteractionSystem';
import { InventorySystem, ITEM_DEFS } from '@/game/systems/InventorySystem';
import { FriendshipSystem } from '@/game/systems/FriendshipSystem';
import { reactionFor, friendshipPoints, pickBestGiftFor } from '@/game/systems/VillagerPreferences';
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
import { db } from '@/database/db';
import { gameStateRepo, settingsRepo } from '@/database/repositories';
import { DEFAULT_SETTINGS, isLegacyBrokenLowGraphics, type GameSettings, type PlayerState, type WorldState } from '@/types';
import { AnimationStateMachine, ONE_SHOT_STATES, type AnimState } from '@/game/animations/AnimationStateMachine';
import { WaterField } from '@/game/physics/WaterField';
import { PlayerStats } from '@/game/gameplay/PlayerStats';
import { GameplayRuntime } from '@/game/gameplay/GameplayRuntime';
import { GameDirector, type ShrineBlessingId } from '@/game/gameplay/GameDirector';
import { PlayerController } from '@/game/gameplay/PlayerController';
import { ASPIRATIONS, AspirationSystem, type MeasureKey } from '@/game/gameplay/AspirationSystem';
import { MelodySystem } from '@/game/gameplay/MelodySystem';
import { SurvivalSystem } from '@/game/gameplay/SurvivalSystem';
import { ThinningSystem } from '@/game/gameplay/ThinningSystem';
import { CombatSystem } from '@/game/gameplay/CombatSystem';
import { CombatAI, type ThreatKind } from '@/game/gameplay/CombatAI';
import { ActionAnimator } from '@/game/gameplay/ActionAnimator';
import { ScenarioDirector } from '@/game/gameplay/ScenarioDirector';
import type { TutorialContext } from '@/game/gameplay/TutorialQuestline';
import type { Season } from '@/types';
import { TutorialMarker } from '@/game/rendering/TutorialMarker';
import { SurgeFx } from '@/game/rendering/SurgeFx';
import { FireflyParticles } from '@/game/rendering/FireflyParticles';
import { CampfireFire } from '@/game/rendering/CampfireFire';
import { KurosawaPass } from '@/game/rendering/KurosawaPass';
import { GuidingWind } from '@/game/immersive/GuidingWind';
import { WeatherDirector } from '@/game/immersive/WeatherDirector';
import { PhotoModeController } from '@/game/immersive/PhotoModeController';
import { AmbientAudioDirector } from '@/game/audio/AmbientAudioDirector';
import { BambooStrike, FoxDen, HaikuSpot, HotSpring, ShrineSetPiece } from '@/game/world/setpieces';
import { WorldMemory } from '@/game/immersive/WorldMemory';
import { PetalRain } from '@/game/rendering/PetalRain';
import { SetPieceMarkers } from '@/game/rendering/SetPieceMarkers';
import { ScreenShake } from '@/game/rendering/ScreenShake';
import { CombatFx } from '@/game/rendering/CombatFx';
import { PROJECTS, WORKERS, WorkOrderSystem, type CompensationInput } from '@/game/gameplay/WorkOrderSystem';
import { BridgeRepairSystem } from '@/game/gameplay/BridgeRepairSystem';
import { ConstructionVisuals } from '@/game/rendering/ConstructionVisuals';
import { ThreatVisuals } from '@/game/rendering/ThreatVisuals';
import type { GameplayContext, WorldClock } from '@/game/gameplay/types';
import { FeedbackSystem, type FeedbackCue } from '@/game/systems/FeedbackSystem';
import { InputContext } from '@/game/input/InputContext';
import { assetLoader } from '@/game/assets/AssetLoader';
import { FishingSystem } from '@/game/gameplay/fishing/FishingSystem';
import { FarmingSystem } from '@/game/gameplay/farming/FarmingSystem';
import { AnimalSystem } from '@/game/gameplay/animals/AnimalSystem';
import { HuntingSystem } from '@/game/gameplay/animals/HuntingSystem';
import { CookingSystem } from '@/game/gameplay/cooking/CookingSystem';
import { recipeById } from '@/game/gameplay/cooking/recipes';
import { FamilySystem } from '@/game/gameplay/family/FamilySystem';
import { STATIC_MAP_MARKERS, type MapMarker } from '@/game/map/mapData';

/** Resting at the campfire wakes at 6 a.m. */
const MORNING_TIME = 0.25;
/** A fresh journey opens in the golden hour (~16:48), not the pale dawn. */
const JOURNEY_START_TIME = 0.72;
/** The menu vista keeps the richest golden-hour sample (~17:24). */
const MENU_TIME = 0.74;

// Fresh-journey postcard composition, relative to the riverside bench: the
// traveller stands on the branch lane south of the bench, turned toward the
// lane between the riverside manor and the creek bridge, with the village,
// sakura and the low golden sun ahead.
const SPAWN_OFFSET_X = -0.9;
const SPAWN_OFFSET_Z = 4.4;
const SPAWN_LOOK_OFFSET_X = 2.6;
const SPAWN_LOOK_OFFSET_Z = -12.5;

// Medium/high bloom: subtle painterly glow on lanterns, shoji, the sun disc and
// sky halo; the threshold sits above sunlit daytime whites so they stay crisp.
const BLOOM_STRENGTH = 0.15;
const BLOOM_RADIUS = 0.4;
const BLOOM_THRESHOLD = 0.96;

// Painterly grade applied in linear HDR before OutputPass (tone-map + sRGB):
// warm highlights, cool/teal shadows, a gentle lift and saturation/contrast
// bumps, plus a soft vignette. One texture fetch; cheap enough for low.
const PainterlyGradeShader = {
  name: 'PainterlyGradeShader',
  uniforms: {
    tDiffuse: { value: null },
    uSaturation: { value: 1.12 },
    uContrast: { value: 1.07 },
    uLift: { value: 0.012 },
    uVignette: { value: 0.24 },
    uShadowTint: { value: new THREE.Vector3(-0.018, 0.004, 0.032) },
    uHighlightTint: { value: new THREE.Vector3(0.045, 0.02, -0.022) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uLift;
    uniform float uVignette;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 c = max(tex.rgb, vec3(0.0));
      // Grade in display-like gamma so saturation/contrast pivots behave like
      // a photo grade, then return to linear HDR for OutputPass to tone-map.
      vec3 g = pow(c, vec3(1.0 / 2.2));
      float luma = dot(g, vec3(0.2126, 0.7152, 0.0722));
      g = mix(vec3(luma), g, uSaturation);
      g = (g - 0.5) * uContrast + 0.5;
      g = g * (1.0 - uLift) + uLift;
      float shadowW = 1.0 - smoothstep(0.04, 0.52, luma);
      float highlightW = smoothstep(0.48, 0.98, luma);
      g += uShadowTint * shadowW;
      g += uHighlightTint * highlightW;
      vec2 q = vUv - 0.5;
      float vig = 1.0 - smoothstep(0.34, 0.9, length(q * vec2(1.06, 1.0))) * uVignette;
      g *= vig;
      gl_FragColor = vec4(pow(max(g, vec3(0.0)), vec3(2.2)), tex.a);
    }
  `,
};

/** Stamina/health restored by eating raw foods and legacy dishes. Cooked
 * recipes route through cooking.eat instead and restore much more. */
const FOOD_RESTORE: Record<string, [number, number]> = {
  orange: [12, 0],
  mushroom: [10, 2],
  tea: [14, 2],
  rice: [8, 0],
  banana: [12, 2],
  milk: [16, 6],
  'dish-floral-tea': [22, 6],
  'dish-mushroom-skewer': [26, 8],
  'dish-fish-soup': [30, 10],
  'dish-citrus-salad': [20, 5],
};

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
  /** The single atmosphere sample every visual consumer reads from. */
  private readonly atmosphere = new AtmosphereClock();
  private ambientWeather: string | null = null;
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
  private lanternLight: THREE.PointLight | null = null;
  private readonly lanternDayColor = new THREE.Color(0xffd6a0);
  private readonly lanternNightColor = new THREE.Color(0xff9a45);
  private wasAirborne = false;
  private playerController: PlayerController | null = null;
  private readonly animations = new AnimationStateMachine();
  private readonly stats = new PlayerStats();
  private readonly director = new GameDirector();
  private readonly inputContext = new InputContext();
  private readonly feedback: FeedbackSystem;
  private kurosawaPass: KurosawaPass | null = null;
  private kurosawaEnabled = false;
  private readonly guidingWind = new GuidingWind();
  private readonly weatherDirector = new WeatherDirector();
  private readonly photoMode = new PhotoModeController();
  private readonly ambientAudioDirector = new AmbientAudioDirector();
  private readonly foxDen = new FoxDen();
  private readonly hotSpring = new HotSpring();
  private readonly bambooStrike = new BambooStrike();
  private readonly haikuSpot = new HaikuSpot();
  private readonly shrineSetPiece = new ShrineSetPiece();
  private readonly worldMemory = new WorldMemory();
  private petalRain: PetalRain | null = null;
  private setPieceMarkers: SetPieceMarkers | null = null;
  private worldMemoryTimer = 0;
  private playRuntime!: GameplayRuntime;
  private readonly waterField: WaterField;
  private playEmitTimer = 0;
  /** True while the player is seated in the canoe rather than walking. */
  private boating = false;
  private isMenuMode = true;
  /** Set by dispose(); an in-flight start()/build must not touch a dead game. */
  private disposed = false;
  private starting = false;
  private resumeTime = JOURNEY_START_TIME;
  private resumeDay = 1;
  /** Tracks the second F press at the campfire, which ends the day. */
  private campfireSat = false;
  /** Two packets a day, so the stall is a source with a real limit. */
  private marketStock = 2;
  /** Loose ore at the quarry face; renews each morning like the market. */
  private oreStock = 3;
  /** Day each villager last granted the daily conversation point. */
  private readonly npcTalkDay = new Map<string, number>();
  /** Day each villager last accepted a gift (gentle rhythm, never spam). */
  private readonly npcGiftDay = new Map<string, number>();
  /** Tracks whether a canoe paddle session was logged today. */
  private paddledDay = 0;
  /** Children currently embodied in the world, keyed by name. */
  private readonly familyFigures = new Map<string, NPC>();
  private familySyncTimer = 0;
  private spouseRelocatedTo: string | null = null;
  /** The spouse's original post, so a fresh start can hand the cottage back. */
  private spouseRelocatedFrom: { name: string; home: THREE.Vector3; schedule: NPCScheduleEntry[] } | null = null;
  private lastKnownDay = 1;
  private composer: EffectComposer | null = null;
  /** Quality/antialias signature the current composer chain was built for. */
  private composerKey = '';
  /** Drives a constant set of real point lights from the nearest lantern/fire sources. */
  private readonly lightPool: PointLightPool;
  private lastSaveTime = 0;
  /** Brief freeze on a heavy hit for tactile feedback. */
  private hitStopTimer = 0;
  /** Infinite basin identity, culture and streamed landmarks. */
  private readonly basinSystem: BasinSystem;
  /** Durable per-basin player edits, with one-time legacy save migration. */
  private readonly deltaStore = new DeltaStore();
  /** Self-chosen life directions and the world's living melody. */
  private readonly aspirations = new AspirationSystem();
  private readonly melody = new MelodySystem(1);
  private melodyTimer = 0;
  /** Soft survival gauges and the seasonal dusk hazard (Calm Mode aware). */
  private readonly survival = new SurvivalSystem();
  private readonly thinning = new ThinningSystem();
  private readonly combat = new CombatSystem();
  private readonly combatAI = new CombatAI();
  private readonly actionAnimator = new ActionAnimator();
  /** Guided tutorial + boss-style Thinning Surge coordinator. */
  private readonly scenarioDirector = new ScenarioDirector();
  private readonly tutorialMarker = new TutorialMarker();
  private readonly surgeFx = new SurgeFx();
  private readonly fireflies = new FireflyParticles();
  private readonly campfireFire = new CampfireFire();
  private readonly screenShake = new ScreenShake();
  private readonly combatFx = new CombatFx();
  private shakeOffset = { x: 0, y: 0 };
  private ambientMusicTimer = 0;
  private lanternFlickerTimer = 0;
  /** Hired labour, staged construction sites and their world persistence. */
  private readonly workOrders = new WorkOrderSystem(80);
  private readonly bridgeRepair = new BridgeRepairSystem();
  private pagodaUnlocked = false;
  private readonly constructionVisuals = new ConstructionVisuals();
  private readonly threatVisuals = new ThreatVisuals();
  private threatSpawnTimer = 0;
  /** Dynamic [F] prompt for the nearest streamed hearth. */
  private hearthPromptId: string | null = null;
  private gatherPromptId: string | null = null;
  private survivalEmitTimer = 0;
  private scenarioEmitTimer = 0;
  private lastScenarioKey = '';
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
    // A save written by the old broken default (labelled low, medium fields)
    // opens on medium instead; a genuine low choice never matches the
    // pattern (see isLegacyBrokenLowGraphics). Loaded saves re-check this in
    // applyLoadedSettings, which is authoritative for Dexie-loaded settings.
    this.settings = isLegacyBrokenLowGraphics(settings.graphics)
      ? { ...settings, graphics: { ...settings.graphics, quality: 'medium' } }
      : settings;

    this.loop = new GameLoop();
    this.renderer = new Renderer(container, resolveGraphics(this.settings.graphics.quality));
    this.renderer.onContextLost = () => { this.playRuntime.toast('Graphics context lost — restoring...', 'warn'); };
    this.renderer.onContextRestored = () => { this.renderer.instance.shadowMap.needsUpdate = true; this.playRuntime.toast('Graphics restored.', 'success'); };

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
    // A constant-size pool of real point lights, retargeted to the nearest
    // authored lantern/fire sources; 29 simultaneous lights cost ~7 ms/frame
    // on an integrated GPU, 4 pooled lights cost almost nothing.
    this.lightPool = new PointLightPool(this.sceneManager.scene);
    this.interactionLabel = new InteractionLabel(this.container, () => this.handleCommand({ type: 'interact' }));
    this.clouds = new CloudSystem(this.sceneManager.scene);
    this.worldManager = new WorldManager(1);
    this.sceneManager.scene.add(this.worldManager.group);
    this.basinSystem = new BasinSystem(1, this.worldManager.terrain);
    this.sceneManager.scene.add(this.basinSystem.group);
    this.sceneManager.scene.add(this.threatVisuals.group);
    this.sceneManager.scene.add(this.constructionVisuals.group);
    this.sceneManager.scene.add(this.tutorialMarker.group);
    this.sceneManager.scene.add(this.surgeFx.group);
    this.sceneManager.scene.add(this.fireflies.group);
    this.campfireFire.setPosition(this.worldManager.campfirePosition.x, this.worldManager.campfirePosition.y, this.worldManager.campfirePosition.z);
    this.sceneManager.scene.add(this.campfireFire.group);

    // Immersive set-piece markers + ambient petals.
    this.petalRain = new PetalRain(160);
    this.petalRain.setIntensity(0.35);
    this.sceneManager.scene.add(this.petalRain.points);
    this.setPieceMarkers = new SetPieceMarkers(
      [this.foxDen, this.hotSpring, this.bambooStrike, this.haikuSpot, this.shrineSetPiece],
      (x, z) => this.worldManager.heightAt(x, z),
    );
    this.sceneManager.scene.add(this.setPieceMarkers.group);
    this.sceneManager.scene.add(this.combatFx.group);
    this.combatAI.bindCombat(this.combat);
    this.waterField = new WaterField(this.worldManager.terrain);
    this.playRuntime = new GameplayRuntime({
      stats: this.stats,
      clock: () => this.clock(),
      director: this.director,
    });
    this.feedback = new FeedbackSystem({
      sound: (cue) => this.playFeedbackSound(cue),
      pose: (cue) => this.playFeedbackPose(cue),
      ripple: (x, z) => this.worldManager.addWaterRipple(x, z, 0.6),
      text: (text, tone) => this.playRuntime.toast(text, tone),
      fx: (cue, x, z) => this.playFeedbackFx(cue, x, z),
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
    this.worldManager.setReducedMotion(settings.reducedMotion);
    const quality = this.settings.graphics.quality;
    // Planar reflection re-renders the whole scene a second time; on integrated
    // GPUs that triples frame time, so only the high preset runs it (256 px).
    // Medium/low keep the shader's live-sky reflection fallback.
    this.worldManager.setWaterReflection(quality === 'high', 256);
    this.camera.setReducedMotion(settings.reducedMotion);

    this.playerState = { position: [0, 0, 0], rotation: 0 };
    this.world = { time: JOURNEY_START_TIME, day: 1, season: 'spring', weather: 'clear' };

    this.loop.onRender(() => this.render(this.dtSeconds()));
    this.loop.onTick((dt) => this.update(dt));

    window.addEventListener('resize', this.onResize);
    window.addEventListener('blur', this.onPageBlur);
    window.addEventListener('focus', this.onPageFocus);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('pagehide', this.onPageSave);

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
      animState: () => this.animations.state,
      swimming: () => this.movement?.isSwimming ?? false,
      moveEnabled: () => this.movement?.isEnabled ?? false,
      menuMode: () => this.isMenuMode,
      loopRunning: () => this.loop.isRunning,
      tickCount: () => this.loop.tickCount,
      fixedTps: () => this.loop.fixedTps,
      scene: this.sceneManager.scene,
      countMeshes: () => { let m=0,i=0,t=0; this.sceneManager.scene.traverse((o:any)=>{ if(o instanceof THREE.Mesh){ m++; if(o instanceof THREE.InstancedMesh) i++; const g=o.geometry; const idx=g.index; t += idx ? idx.count/3 : (g.attributes.position?.count??0)/3; } }); return { meshes:m, instanced:i, tris:Math.round(t) }; },
      worldToScreen: (x:number,y:number,z:number) => { const v=new THREE.Vector3(x,y,z).project(this.camera.camera); const r=this.renderer.domElement.getBoundingClientRect(); return { x:(v.x*0.5+0.5)*r.width, y:(1-(v.y*0.5+0.5))*r.height }; },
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
    return (
      this.settings.graphics.shadowMapSize ??
      resolveGraphics(this.settings.graphics.quality).shadowMapSize
    );
  }

  /**
   * Build the post chain for the current quality preset.
   *
   * Order: scene into a multisampled HDR target -> UnrealBloomPass
   * (medium / high only) -> painterly grade + vignette (all presets, in
   * linear HDR) -> OutputPass (the single tone-map + sRGB conversion) ->
   * FXAA only when the target is not multisampled (samples === 0).
   * DIRECTION.md's no-bloom /
   * no-grade rule is explicitly overridden for the golden-hour painterly look.
   * (Depth of field was tried on high and removed: its depth pre-pass doubled
   * scene submission and the blur smeared the whole village view.)
   */
  private buildComposer(): void {
    if (this.composer) {
      for (const pass of this.composer.passes) pass.dispose();
      this.composer.dispose();
      this.composer = null;
    }
    const quality = this.settings.graphics.quality;
    const antialias = this.settings.graphics.antialias;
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
    if (quality !== 'low') {
      // Subtle HDR bloom: lanterns, shoji and the low sun glow without blowing
      // out daytime whites. Low skips this pass to stay cheap on weak devices.
      const bloom = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2))),
        BLOOM_STRENGTH,
        BLOOM_RADIUS,
        BLOOM_THRESHOLD,
      );
      bloom.nMips = 3;
      composer.addPass(bloom);
    }
    composer.addPass(new ShaderPass(PainterlyGradeShader));
    this.kurosawaPass?.dispose();
    this.kurosawaPass = new KurosawaPass();
    this.kurosawaPass.setEnabled(this.kurosawaEnabled);
    composer.addPass(this.kurosawaPass.pass);
    composer.addPass(new OutputPass());
    if (samples === 0) composer.addPass(new FXAAPass());

    this.composer = composer;
    this.composerKey = `${quality}:${antialias ? 'aa' : 'noaa'}`;
    this.applyComposerSize();
  }

  /** Keep the composer in step with the canvas. */
  private applyComposerSize(): void {
    if (!this.composer) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const ratio = this.renderer.instance.getPixelRatio();
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(width, height);
    this.interactionLabel?.setSize(width, height);
  }

  /**
   * Re-apply persisted settings that were loaded after the renderer, lighting
   * and audio were constructed. The quality preset stays authoritative for the
   * pixel budget (an old save can carry a stale 4K cap); the shadow toggle is
   * the one per-user override.
   */
  private applyLoadedSettings(): void {
    // One-time upgrade for saves carrying the old broken default verbatim
    // (quality low with medium fields); a genuine low preset saved by
    // resolveGraphics (1080p cap, 1024 shadow map, shadows off) never
    // matches, so intentional low choices are preserved.
    const savedGraphics = this.settings.graphics;
    const graphics = {
      ...resolveGraphics(isLegacyBrokenLowGraphics(savedGraphics) ? 'medium' : savedGraphics.quality),
      shadows: savedGraphics.shadows,
    };
    this.settings.graphics = graphics;
    this.renderer.applySettings(graphics);
    this.lighting.setShadows(graphics.shadows);
    this.lighting.setShadowMapSize(this.shadowMapSize());
    this.worldManager.setWaterReflection(graphics.quality === 'high', 256);
    this.audioSystem.setSettings(this.settings.audio);
    this.weatherSystem.setReducedMotion(this.settings.reducedMotion);
    this.worldManager.setReducedMotion(this.settings.reducedMotion);
    this.camera.setReducedMotion(this.settings.reducedMotion);
    this.camera.setFollowDistance(this.settings.camera.followDistance);
    this.camera.setFov(this.settings.camera.fov);
    this.camera.setMode(this.settings.camera.mode);
    this.survival.setCalmMode(this.settings.calmMode);
    this.thinning.setCalmMode(this.settings.calmMode);
    this.combat.setCalmMode(this.settings.calmMode);
    // MSAA samples and bloom/FXAA are baked into the composer chain, so a
    // saved quality (or antialias) that differs from the constructor's must
    // rebuild the chain rather than just resize it.
    const key = `${graphics.quality}:${graphics.antialias ? 'aa' : 'noaa'}`;
    if (key !== this.composerKey) this.buildComposer();
    else this.applyComposerSize();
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
          this.seasonSystem.restore(savedState.world.season, savedState.world.seasonElapsed ?? 0);
          // Same for weather: the tick mirrors the system's own state into
          // world.weather, so the saved weather must land in the system first.
          this.weatherSystem.setWeather(savedState.world.weather);
        }
      } catch {
        // Dexie unavailable — start fresh.
      }
      try {
        await migrateLegacySaves(db);
        await this.deltaStore.load();
        const lit = this.deltaStore
          .editsFor(HOME_CELL)
          .filter((e) => e.kind === 'hearth' && e.data?.lit !== false)
          .map((e) => e.id);
        this.basinSystem.restoreLitHearths(lit);
        const life = this.deltaStore.editsFor(HOME_CELL).find((e) => e.id === 'life-ledger');
        if (life?.data?.aspirations) this.aspirations.load(life.data.aspirations);
        if (life?.data?.melody) this.melody.load(life.data.melody);
        if (life?.data?.survival) this.survival.load(life.data.survival);
        if (life?.data?.thinning) this.thinning.load(life.data.thinning);
        if (life?.data?.workOrders) this.workOrders.load(life.data.workOrders);
        if (life?.data?.scenario) this.scenarioDirector.load(life.data.scenario);
        this.bridgeRepair.loadFromFlag(this.deltaStore.hasFlag(HOME_CELL, 'creek-bridge-repaired'));
        if (this.bridgeRepair.isRepaired()) this.applyBridgeRepairVisuals();
        this.survival.setCalmMode(this.settings.calmMode);
        this.thinning.setCalmMode(this.settings.calmMode);
        this.combat.setCalmMode(this.settings.calmMode);
      } catch {
        // IndexedDB unavailable — wander without persistent deltas.
      }

      await this.buildPhase('Opening the journey', 0.05);
      await this.buildWorld();
      if (this.disposed) return;
      await this.buildPhase('Polishing the light', 0.95);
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
      this.emitLifeLedger();
      this.emitWorkOrders();
      this.emitScenario();
      this.bridge.send({ type: 'ready' });
    } finally {
      this.starting = false;
    }
  }

  /**
   * Begin a new journey on the already-built world. The valley, villagers and
   * stations stay exactly as they are; only journey state resets — pack,
   * relationships, discoveries, vitals, clock, director, gameplay modules
   * (disposed and freshly registered) and any world changes. This replaces
   * the old dispose-and-rebuild-twice flow, so Begin is near-instant.
   * Persists the fresh state before returning; throws leave the caller to
   * restore the backed-up save and rebuild.
   */
  resetJourney(): void {
    if (this.disposed || !this.running) throw new Error('resetJourney requires a running game');

    // Fresh gameplay modules on the same scene/context.
    this.playRuntime.dispose();
    this.director.reset();
    this.playRuntime = new GameplayRuntime({
      stats: this.stats,
      clock: () => this.clock(),
      director: this.director,
    });
    this.pendingGameplay = null;
    // A previous journey's marriage must not outlive it: hand the villager
    // their old post back before the fresh family module speaks again.
    if (this.spouseRelocatedFrom) {
      const npc = this.npcs.find((n) => n.name === this.spouseRelocatedFrom?.name);
      npc?.relocate(this.spouseRelocatedFrom.home, this.spouseRelocatedFrom.schedule);
      this.spouseRelocatedFrom = null;
    }
    this.spouseRelocatedTo = null;

    this.inventory.reset();
    this.friendships.reset();
    this.stats.sleep();
    this.discoveredLandmarks.clear();
    this.npcTalkDay.clear();
    this.marketStock = 2;
    this.oreStock = 3;
    this.campfireSat = false;

    // World changes belong to the old journey: beds are un-sown again.
    this.worldManager.clearPlantedBeds();
    this.interactions?.setEnabled('devan-beds', false);
    this.interactions?.setEnabled('market', true);
    this.interactions?.setEnabled('quarry', true);

    // Clock and seasons back to the first golden hour.
    this.world = { time: JOURNEY_START_TIME, day: 1, season: 'spring', weather: 'clear', seasonElapsed: 0 };
    this.timeSystem.day = 1;
    this.timeSystem.setTime(JOURNEY_START_TIME);
    this.resumeTime = JOURNEY_START_TIME;
    this.resumeDay = 1;
    this.lastKnownDay = 1;
    this.seasonSystem.restore('spring', 0);
    this.weatherSystem.setWeather('clear');

    // The traveller stands on the lane beside the overlook again, facing the village.
    const spawn = this.spawnPoint();
    this.playerState = {
      position: [spawn.x, spawn.y, spawn.z],
      rotation: spawn.facing,
    };
    if (this.boating && this.boat) {
      this.boating = false;
      this.boat.dismount();
      this.interactions?.setLabel('canoe', 'Board the canoe');
    }
    this.movement?.setSitting(false);
    if (this.player) {
      this.player.group.position.set(...this.playerState.position);
      this.player.stand();
      this.player.setAnim('idle');
      this.player.setFacing(spawn.facing);
    }
    // MovementSystem owns frame.rotation; seed its facing too, or the first
    // tick would overwrite the postcard pose with yaw 0 (facing the camera).
    this.movement?.faceToward(spawn.x, spawn.z, spawn.x + Math.sin(spawn.facing), spawn.z + Math.cos(spawn.facing));

    this.registerGameplay();
    this.setMenuMode(false);
    this.applyTimeOfDay(JOURNEY_START_TIME, true);
    this.bridge.send({ type: 'inventory', items: this.inventory.list() });
    this.emitNotes();
    // A fresh journey opens with one quiet line naming the controls; the
    // world prompt already teaches F, this covers moving before the first
    // villager is within reach.
    const coarse = typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(pointer: coarse)').matches;
    this.playRuntime.toast(
      coarse
        ? 'Drag the stick to walk · Use talks to the world'
        : 'WASD to walk · Shift to run · Space to jump · F to interact',
      'info',
    );
    this.bridge.send({ type: 'playState', state: this.playRuntime.state() });
    this.saveNow();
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

  /** Report a named build phase to the menu loader, then yield a frame so the
   * progress UI actually paints between heavy synchronous build chunks. */
  private async buildPhase(phase: string, fraction: number): Promise<void> {
    this.bridge.send({ type: 'buildProgress', phase, fraction });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }

  /**
   * Postcard spawn: on the branch lane a few metres south of the riverside
   * bench, turned toward the lane between the riverside manor and the creek
   * bridge (the golden sun sits ahead-left). Shared by buildWorld and
   * resetJourney so fresh starts always agree.
   */
  private spawnPoint(): { x: number; y: number; z: number; facing: number } {
    const bench = this.worldManager.benchPosition;
    const x = bench.x + SPAWN_OFFSET_X;
    const z = bench.z + SPAWN_OFFSET_Z;
    const facing = Math.atan2(
      bench.x + SPAWN_LOOK_OFFSET_X - x,
      bench.z + SPAWN_LOOK_OFFSET_Z - z,
    );
    return { x, y: this.worldManager.heightAt(x, z), z, facing };
  }

  private async buildWorld(): Promise<void> {
    const scene = this.sceneManager.scene;

    // Build the async vegetation layer (loads GLB prototypes).
    await this.worldManager.build(async (phase) => {
      if (phase === 'plants') await this.buildPhase('Growing the valley plants', 0.15);
      else if (phase === 'props') await this.buildPhase('Scattering stones and shrubs', 0.32);
      else await this.buildPhase('Raising the village', 0.45);
    });
    // The village build authored all lantern/house/shrine point lights: fold
    // them into the 4-light pool immediately so menu mode is already cheap.
    this.lightPool.refresh();

    // Player entity (stylized low-poly humanoid).
    this.player = new Player(undefined, true);
    scene.add(this.player.group);
    // Wire real Mixamo GLTF clips into the animation state machine when ready.
    const player = this.player!;
    player.gltfReady.then((ready) => {
      if (!ready) return;
      const mixer = ready.mixer;
      if (!mixer) return;
      const ok = this.animations.bindMixer(mixer, ready.clips);
      if (ok) { player.clipDriven = true; console.info('[Gitakure] GLTF clip backend active:', ready.clips.length, 'clips'); }
    }).catch(() => { /* keep procedural backend */ });

    // New journeys begin in the golden hour on the lane by the overlook.
    // Saved journeys retain their exact position and time so returning to the
    // game feels like continuing a walk.
    const freshJourney =
      !this.loadedSavedState ||
      Math.hypot(this.playerState.position[0], this.playerState.position[2]) < 0.01;
    if (freshJourney) {
      const spawn = this.spawnPoint();
      this.playerState = {
        position: [spawn.x, spawn.y, spawn.z],
        rotation: spawn.facing,
      };
      // App.vue seeds a brand-new save row with the old 6 a.m. stub; the first
      // journey always opens at golden hour regardless of that seed value.
      this.world.time = JOURNEY_START_TIME;
      this.world.day = 1;
      this.timeSystem.day = 1;
      this.timeSystem.setTime(JOURNEY_START_TIME);
      this.resumeTime = JOURNEY_START_TIME;
      this.resumeDay = 1;
    } else {
      this.playerState.position[1] = this.worldManager.heightAt(this.playerState.position[0], this.playerState.position[2]);
    }
    this.player.group.position.set(...this.playerState.position);
    this.player.setFacing(this.playerState.rotation);
    this.syncPlayerVisibility();
    this.worldManager.update(0, 0, this.playerState.position[0], this.playerState.position[2]);
    await this.buildPhase('Waking the traveller', 0.55);
    if (this.disposed) return;

    // Movement system (WASD + collision + terrain/bridge-aware).
    this.movement = new MovementSystem(this.worldManager.terrain);
    this.movement.enable();
    // Seed the controller's facing with the spawn/saved pose so the first tick
    // keeps the traveller turned toward the village instead of snapping to +Z.
    this.movement.faceToward(
      this.playerState.position[0],
      this.playerState.position[2],
      this.playerState.position[0] + Math.sin(this.playerState.rotation),
      this.playerState.position[2] + Math.cos(this.playerState.rotation),
    );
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
    this.lightPool.refresh();

    // Interaction system: sit by the campfire / bench.
    this.interactions = new InteractionSystem(this.player, this.movement);
    this.interactions.setPromptListener((prompt) => {
      // The menu vista is a backdrop, not a playable scene: never project a
      // gameplay prompt over it.
      if (this.isMenuMode) {
        this.interactionLabel.set(null);
        return;
      }
      this.interactionLabel.set(prompt, this.interactions?.active?.position);
    });
    // Physical community board: hire workers and watch structures rise nearby.
    this.interactions.add({
      id: 'work-board',
      label: 'Work Order board',
      position: this.worldManager.campfirePosition.clone().add(new THREE.Vector3(3.2, 0.6, 2.6)),
      radius: 3.4,
      priority: 1,
      onInteract: () => this.emitWorkOrders(),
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
      radius: 2.2,
      sit: true,
      onInteract: () => {
        this.markDiscovered('campfire');
        // The first press sits; the second one, when the player is ready, rests.
        if (!this.campfireSat) {
          this.campfireSat = true;
          return;
        }
        this.campfireSat = false;
        this.restAtCampfire();
      },
    });

    this.note('house', 'The riverside cottage', 'A warm door and a quiet room to rest in.');
    this.interactions.add({
      id: 'house',
      label: 'Rest in the cottage',
      // At the cottage door (the old anchor sat 15 m from the building).
      position: new THREE.Vector3(28.5, this.worldManager.heightAt(28.5, -13) + 0.5, -13),
      radius: 2.5,
      onInteract: () => {
        this.markDiscovered('house');
        // A real rest: the quiet room gives back what the day took.
        this.stats.restore(40);
        this.stats.heal(20);
        this.audioSystem.playWaterChime();
        this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'You rest a while on the warm tatami. The quiet gives something back.' });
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
      'The blossoms hush the village noise. You stay a while, and your breath slows.',
      undefined,
      () => { this.stats.restore(15); });
    addLandmark('sakura-grove', 'Walk through the blossoms', 16, -32, 2.6,
      'A soft pink canopy arches over the path.');
    addLandmark('torii', 'Offer a prayer at the shrine', -1, -38, 2.8,
      'You bow beneath the old gate. The quiet restores you.',
      undefined,
      () => { this.stats.restore(25); this.stats.heal(10); this.audioSystem.playBell(); });
    addLandmark('bridge', 'Float a glowing lantern from the bridge', 18, -2, 2.6,
      'You set a warm lotus lantern adrift upon the stream.',
      undefined,
      () => {
        this.worldManager.spawnRiverLantern(18, -2);
        this.audioSystem.playLantern();
        this.audioSystem.playWaterChime();
        const favor = this.reportAction('lantern', {}, false);
        if (favor.success) this.playRuntime.toast(favor.text, 'success');
      });
    // Community project: rebuild the creek bridge. A broken span becomes a
    // shortcut and a new path to the pagoda once the village's wood and stone
    // are gathered.
    this.note('creek-bridge', 'The creek bridge', 'A broken span over the creek. The village has wood and stone enough to mend it.');
    this.interactions.add({
      id: 'creek-bridge',
      label: 'Repair the creek bridge',
      position: new THREE.Vector3(18, this.worldManager.heightAt(18, -2) + 0.5, -2),
      radius: 3.0,
      priority: 2,
      onInteract: () => this.repairCreekBridge(),
    });

    // Immersive set pieces (overhaul).
    const addSetPiece = (id: string, label: string, x: number, z: number, radius: number, note: string, onInteract: () => void) => {
      this.note(id, label, note);
      this.interactions!.add({
        id,
        label,
        position: new THREE.Vector3(x, this.worldManager.heightAt(x, z) + 0.5, z),
        radius,
        priority: 2,
        onInteract,
      });
    };
    addSetPiece('fox-den', 'Approach the fox den', FoxDen.DEN_X, FoxDen.DEN_Z, 3.0,
      'Fox tracks lead behind the waterfall. Something small watches from the dark.',
      () => {
        const res = this.foxDen.interact({ playerX: this.player!.group.position.x, playerZ: this.player!.group.position.z, time: this.elapsedTime, hasItem: (id)=> (this.inventory?.count(id) ?? 0) > 0, consumeItem: (id,n=1)=> this.inventory?.remove(id,n) ?? false, grantReward: (id,n=1)=>{ this.inventory?.add(id,n); this.bridge.send({ type:'inventory', items: this.inventory!.list() }); } });
        this.bridge.send({ type:'dialogue', speaker: res.ok ? 'You' : 'Fox Den', text: res.message });
        if (res.ok) { this.worldMemory.record('kindness', 'Fed the fox behind the falls.', this.elapsedTime, FoxDen.DEN_X, FoxDen.DEN_Z); this.aspirations.record('giftsGiven'); }
      });
    addSetPiece('hot-spring', 'Soak in the hot spring', HotSpring.X, HotSpring.Z, 2.8,
      'A warm spring steams gently. Rest here to ease your bones.',
      () => {
        const wasSoaking = this.hotSpring.isSoaking();
        this.hotSpring.setSoaking(!wasSoaking);
        if (!wasSoaking) {
          const res = this.hotSpring.interact({ playerX: this.player!.group.position.x, playerZ: this.player!.group.position.z, time: this.elapsedTime });
          this.bridge.send({ type:'dialogue', speaker:'You', text: res.message });
          this.worldMemory.record('rest', 'Rested in the warm spring.', this.elapsedTime, HotSpring.X, HotSpring.Z);
        } else {
          this.bridge.send({ type:'dialogue', speaker:'You', text: 'You step out, warmed through.' });
        }
      });
    addSetPiece('bamboo-strike', 'Practice bamboo strike', BambooStrike.X, BambooStrike.Z, 2.8,
      'A bamboo training post. Strike in rhythm to learn its timing.',
      () => {
        const res = this.bambooStrike.interact({ playerX: this.player!.group.position.x, playerZ: this.player!.group.position.z, time: this.elapsedTime, grantReward: (id,n=1)=>{ this.inventory?.add(id,n); this.bridge.send({ type:'inventory', items: this.inventory!.list() }); } });
        this.bridge.send({ type:'dialogue', speaker:'Bamboo Post', text: res.message });
        if (res.ok && this.bambooStrike.phase === 'completed') this.worldMemory.record('discovery', 'Mastered the bamboo strike rhythm.', this.elapsedTime, BambooStrike.X, BambooStrike.Z);
      });
    addSetPiece('haiku-spot', 'Compose a haiku', HaikuSpot.X, HaikuSpot.Z, 2.6,
      'A quiet vista. Words come easily here.',
      () => {
        const res = this.haikuSpot.interact({ playerX: this.player!.group.position.x, playerZ: this.player!.group.position.z, time: this.elapsedTime, grantReward: (id,n=1)=>{ this.inventory?.add(id,n); this.bridge.send({ type:'inventory', items: this.inventory!.list() }); } });
        this.bridge.send({ type:'dialogue', speaker:'Haiku', text: res.message });
        if (res.ok) this.worldMemory.record('discovery', 'Composed a haiku at the quiet vista.', this.elapsedTime, HaikuSpot.X, HaikuSpot.Z);
      });
    addSetPiece('hillside-shrine', 'Pray at the hillside shrine', ShrineSetPiece.X, ShrineSetPiece.Z, 2.8,
      'A small shrine where a brass bell waits for a prayer.',
      () => {
        const res = this.shrineSetPiece.interact({ playerX: this.player!.group.position.x, playerZ: this.player!.group.position.z, time: this.elapsedTime, grantReward: (id,n=1)=>{ this.inventory?.add(id,n); this.bridge.send({ type:'inventory', items: this.inventory!.list() }); } });
        this.bridge.send({ type:'dialogue', speaker:'Shrine', text: res.message });
        this.audioSystem.playBell();
        this.worldMemory.record('offering', 'Rang the bell at the hillside shrine.', this.elapsedTime, ShrineSetPiece.X, ShrineSetPiece.Z);
      });

    const southBridgeX = this.worldManager.terrain.riverCenterAt(28);
    addLandmark('south-bridge', 'Float a river Deepam', southBridgeX, 28, 2.8,
      'A glowing paper lantern drifts softly toward the southern bend.',
      undefined,
      () => {
        this.worldManager.spawnRiverLantern(southBridgeX, 28);
        this.audioSystem.playLantern();
        this.audioSystem.playWaterChime();
        const favor = this.reportAction('lantern', {}, false);
        if (favor.success) this.playRuntime.toast(favor.text, 'success');
      });

    // Kavu-Jinja Shrine Bell & Omikuji Fortune Ritual
    const ringShrineBell = (id: string, x: number, z: number) => {
      addLandmark(id, 'Ring the Suzu bell & pray', x, z, 2.8,
        'The brass bell echoes across the valley. Peace settles over your shoulders.',
        undefined,
        () => {
          this.audioSystem.playBell();
          this.worldManager.emitFx('sparkle', x, this.worldManager.heightAt(x, z) + 1.5, z, 1.3);
          this.director.recordActivity('bellRung');
          const order: ShrineBlessingId[] = ['light-step', 'calm-waters', 'sunlit-earth', 'artisan-hands'];
          const pick = order[(this.world.day + id.length) % order.length]!;
          const blessing = this.director.setBlessing(pick);
          this.applyBlessingToStats();
          this.bridge.send({
            type: 'dialogue',
            speaker: 'Shrine',
            text: `Omikuji — ${blessing.title}: ${blessing.description}`,
          });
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
    this.note('market', 'The market stall', 'A small stall selling paddy seed. Its packets renew each morning.');
    this.interactions.add({
      id: 'market',
      label: 'Buy a packet of paddy seed',
      // On the open square south of the village centre: the old anchor sat
      // inside a building's collider, so the stall could never be reached.
      position: new THREE.Vector3(18, this.worldManager.heightAt(18, -6) + 0.5, -6),
      radius: 2.4,
      onInteract: () => {
        this.markDiscovered('market');
        if (this.marketStock <= 0) {
          this.bridge.send({ type: 'dialogue', speaker: 'Merchant', text: 'That is the last packet for today. Come back in the morning.' });
          return;
        }
        this.marketStock--;
        // Paddy seed is the farming item `seed_rice`; the older `seed` item
        // ("Sakura Seeds") stays in old saves but is no longer sold here.
        this.inventory.add('seed_rice');
        this.bridge.send({ type: 'inventory', items: this.inventory.list() });
        const result = this.reportAction('gather', { item: 'seed_rice' });
        this.feedback.play('gather', { x: 18, z: -6 });
        if (this.marketStock <= 0) this.interactions?.setEnabled('market', false);
        if (!result.success) this.bridge.send({ type: 'dialogue', speaker: 'Merchant', text: result.text });
      },
    });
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
    // The quarry face: loose ore, a few lumps a day, renewed each morning.
    this.note('quarry', 'The village quarry', 'Glittering ore in the cut stone. Villagers trade small gifts for it.');
    this.interactions.add({
      id: 'quarry',
      label: 'Chip ore from the quarry',
      position: new THREE.Vector3(24, this.worldManager.heightAt(24, 10) + 0.5, 10),
      radius: 2.4,
      onInteract: () => {
        this.markDiscovered('quarry');
        if (this.oreStock <= 0) {
          this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'The loose ore is picked clean for today. Rain will loosen more by morning.' });
          return;
        }
        this.oreStock--;
        collect('ore', 'You chip a glittering lump of ore from the quarry face.');
        if (this.oreStock <= 0) this.interactions?.setEnabled('quarry', false);
      },
    });
    addLandmark('mushrooms', 'Gather forest mushrooms', 3, -5, 2,
      'A cluster of earthy mushrooms hides in the moss.', 'mushroom');
    // The seeded beds Devan's request plants. Registered now so its anchor sits
    // beside the field; enabled only once the beds actually exist.
    this.interactions.add({
      id: 'devan-beds',
      label: 'Look at the new beds',
      position: new THREE.Vector3(-10, this.worldManager.heightAt(-10, -14) + 0.5, -14),
      radius: 2.4,
      enabled: false,
      onInteract: () => {
        const result = this.reportAction('inspect');
        this.feedback.play('talk', { x: -10, z: -14 });
        this.bridge.send({ type: 'dialogue', speaker: 'You', text: result.text });
      },
    });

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
          if (!this.player) return;
          if (def.name === 'Devan' && this.director.currentGoal?.id === 'devan-seed') {
            const goal = this.director.currentGoal;
            const at = { x: npc.group.position.x, z: npc.group.position.z };
            if (goal.progress >= goal.target && this.inventory.count('seed_rice') >= 2) {
              this.inventory.remove('seed_rice', 2);
              this.bridge.send({ type: 'inventory', items: this.inventory.list() });
              const result = this.reportAction('deliver', { villagerId: 'Devan', item: 'seed_rice' }, false);
              this.feedback.play('deliver', at);
              this.bridge.send({ type: 'dialogue', speaker: 'Devan', text: result.text });
            } else {
              const result = this.reportAction('talk', { villagerId: 'Devan' }, false);
              this.feedback.play('talk', at);
              this.bridge.send({ type: 'dialogue', speaker: 'Devan', text: result.text });
            }
            return;
          }
          // A real conversation, once a day, counts — the panel talk in
          // FamilySystem is the deeper version of the same moment.
          if (this.npcTalkDay.get(def.name) !== this.world.day) {
            this.npcTalkDay.set(def.name, this.world.day);
            this.friendships.gift(def.name, 'tea', 1);
            this.director.recordActivity('talked');
          }
          const dialogue = npc.talkTo(this.player.group.position, {
            timeOfDay: this.world.time,
            weather: this.weatherSystem.current,
            friendship: this.friendships.pointsWith(def.name),
          });
          this.player.playAction('wave', 1.1);
          this.bridge.send({ type: 'dialogue', speaker: def.name, text: dialogue });
        },
      });
    }

    // F (and legacy E) interacts.
    window.addEventListener('keydown', this.onInteractKey);
    window.addEventListener('keydown', this.onSurveyKeyDown);
    window.addEventListener('keyup', this.onSurveyKeyUp);
    window.addEventListener('keydown', this.onGiftKey);
    window.addEventListener('keydown', this.onCombatKey);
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
        this.audioSystem.playPurr();
        const catPos = this.cat?.group.position;
        if (catPos) this.worldManager.emitFx('heart', catPos.x, catPos.y + 0.5, catPos.z, 0.85);
        if (this.inventory.has('fish') && this.inventory.remove('fish', 1)) {
          this.reportAction('deliver', { villagerId: 'Cat', item: 'fish' }, false);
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
    this.lanternLight = null;
    this.lantern.traverse((o) => {
      if (o instanceof THREE.PointLight) this.lanternLight = o;
    });
    scene.add(this.lantern);

    // Floating River Lantern ritual (Tōrō Nagashi / Deepam fusion).
    const launchZ = benchPos.z + 2.4;
    const riverEdgeX = this.worldManager.terrain.riverCenterAt(launchZ) + this.worldManager.terrain.opts.riverHalfWidth + 0.9;
    this.note('river-lantern', 'Floating river lanterns', 'A quiet riverside spot where you can release a glowing paper lantern onto the current.');
    this.interactions.add({
      id: 'river-lantern',
      label: 'Set a river lantern adrift',
      position: new THREE.Vector3(riverEdgeX, this.worldManager.heightAt(riverEdgeX, launchZ) + 0.4, launchZ),
      radius: 2.5,
      onInteract: () => {
        this.markDiscovered('river-lantern');
        const cx = this.worldManager.terrain.riverCenterAt(launchZ);
        this.worldManager.spawnRiverLantern(cx, launchZ);
        this.worldManager.addWaterRipple(cx, launchZ, 1.0);
        this.worldManager.emitFx('ember', cx, -0.25, launchZ, 1.15);
        this.player?.playAction('harvest', 0.85);
        this.audioSystem.playLantern();
        this.audioSystem.playWaterChime();
        this.director.recordActivity('lanterns');
        const favor = this.reportAction('lantern', {}, false);
        const dusk = this.world.time >= 0.68 || this.world.time < 0.25;
        this.playRuntime.toast(
          favor.success
            ? favor.text
            : dusk
              ? 'Your paper lantern catches the dusk current, glowing amber across the dark water.'
              : 'You set a paper lantern gently adrift. It will glow warmly when dusk arrives.',
          'success',
        );
      },
    });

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

    await this.buildPhase('Inviting the villagers', 0.72);
    if (this.disposed) return;

    this.registerGameplay();
    await this.buildPhase('Preparing the valley', 0.88);
    if (this.disposed) return;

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
      director: this.director,
      feedback: this.feedback,
      heightAt: (x, z) => this.worldManager.heightAt(x, z),
      ripple: (x, z, strength = 1) => this.worldManager.addWaterRipple(x, z, strength),
      addInteractable: (item) => this.interactions?.add(item),
      removeInteractable: (id) => this.interactions?.remove(id),
      setAnim: (state, duration) => this.setAnimState(state, duration),
      reportAction: (action, payload) => this.reportAction(action, payload),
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

  private playFeedbackFx(cue: FeedbackCue, x: number, z: number): void {
    const y = this.worldManager.heightAt(x, z) + 0.5;
    if (cue === 'till') {
      this.worldManager.emitFx('soil', x, y, z, 1);
      this.director.recordActivity('harvested');
    } else if (cue === 'water' || cue === 'splash') {
      this.worldManager.emitFx('splash', x, y, z, 1);
      if (cue === 'water') this.director.recordActivity('harvested');
    } else if (cue === 'catch' || cue === 'gather' || cue === 'deliver') {
      this.worldManager.emitFx('sparkle', x, y + 0.4, z, 1);
      if (cue === 'catch') this.director.recordActivity('fished');
    } else if (cue === 'pet' || cue === 'feed') {
      this.worldManager.emitFx('heart', x, y + 0.5, z, 0.9);
    } else if (cue === 'talk') {
      this.worldManager.emitFx('petal', x, y + 0.9, z, 0.5);
    }
  }

  private playFeedbackSound(cue: FeedbackCue): void {
    if (cue === 'gather' || cue === 'pet' || cue === 'feed') this.audioSystem.playPickup();
    else if (cue === 'talk' || cue === 'water') this.audioSystem.playWaterChime();
    else if (cue === 'deliver' || cue === 'catch') this.audioSystem.playDeliver();
    else if (cue === 'bite') this.audioSystem.playPluck();
    else if (cue === 'splash') this.audioSystem.playSplash();
    else if (cue === 'till') this.audioSystem.playThud();
    else this.audioSystem.playBell();
  }

  /** Seconds until the reaction expression relaxes back to neutral. */
  private expressionLeft = 0;

  private playFeedbackPose(cue: FeedbackCue): void {
    // Activity cues (bite/catch/splash/till/water/pet/feed) arrive with their
    // own poses already set by the module; only social cues pose here.
    if (cue === 'bite' || cue === 'catch' || cue === 'splash' || cue === 'till' || cue === 'water' || cue === 'pet' || cue === 'feed') {
      return;
    }
    if (cue === 'gather') this.player?.playAction('harvest');
    else if (cue === 'rest') this.setAnimState('idle');
    else this.player?.playAction('wave');
    // The face answers too: a brief reaction, then back to neutral. (This API
    // had no production callers before the feedback seam existed.)
    const expr = cue === 'deliver' ? 'happy' : cue === 'rest' ? 'neutral' : 'smile';
    this.player?.setExpression(expr);
    this.expressionLeft = cue === 'rest' ? 0 : 1.6;
  }

  /** Record a verb in the director, apply any durable world change it caused,
   * and publish the new goal state. Modules never write UI state directly. */
  private reportAction(action: string, payload: Record<string, unknown> = {}, announce = true) {
    const result = this.director.reportAction(action, payload);
    this.recordLifeVerb(action, payload);
    this.director.syncDay(this.timeSystem.day, this.world.season);
    if (result.changed.includes('world')) this.applyWorldChanges();
    if (announce && result.text) this.playRuntime.toast(result.text, result.success ? 'success' : 'warn');
    this.bridge.send({ type: 'playState', state: this.playRuntime.state() });
    this.emitLifeLedger();
    return result;
  }

  private emitLifeLedger(): void {
    const ledger: LifeLedgerSnapshot = {
      aspirations: this.aspirations.snapshot(),
      catalog: ASPIRATIONS.map((a) => ({ id: a.id, title: a.title, hint: a.hint })),
      dayLine: this.melody.dayLine(),
      basin: this.basinSnapshot(),
      unlocks: [...this.aspirations.unlocks],
      daySummary: this.playRuntime.state().daySummary ?? null,
    };
    this.bridge.send({ type: 'lifeLedger', ledger });
  }

  /** Soft gauges and seasonal Thinning, with gentle non-punitive intervention. */
  private updateSurvival(dt: number): void {
    const px = this.player?.group.position.x ?? 0;
    const pz = this.player?.group.position.z ?? 0;
    this.syncHearthInteractable(px, pz);
    this.syncGatherInteractable(px, pz);
    const nearHearth =
      Math.hypot(px - this.worldManager.campfirePosition.x, pz - this.worldManager.campfirePosition.z) < 9 ||
      this.basinSystem.isNearHearth(px, pz, 9);
    const state = this.animations.state;
    this.survival.update(dt, {
      weather: this.world.weather,
      season: this.world.season as import('@/types').Season,
      timeOfDay: this.world.time,
      running: state === 'run',
      swimming: this.movement?.isSwimming ?? false,
      resting: state === 'sit',
      nearHearth,
    });
    const intervention = this.survival.state().intervention;
    if (intervention) {
      if (intervention === 'meal') this.survival.eatMeal('simple');
      else this.survival.restAtHearth();
      this.playRuntime.toast(
        intervention === 'meal'
          ? 'A warm bowl from a neighbour steadies you.'
          : 'A lit hearth quietly takes you in.',
        'info',
      );
    }
    this.lanternFlickerTimer += dt;
    if (this.lanternFlickerTimer >= 2.5 && nearHearth) {
      this.lanternFlickerTimer = 0;
      this.audioSystem.playLanternFlicker();
    }
    const litHearths = this.basinSystem.litHearthCount() + (nearHearth ? 1 : 0);
    this.thinning.update(
      this.world.time,
      this.world.season as import('@/types').Season,
      this.world.weather,
      litHearths,
    );
    this.survivalEmitTimer += dt;
    if (this.survivalEmitTimer >= 0.4) {
      this.survivalEmitTimer = 0;
      this.bridge.send({
        type: 'survival',
        state: this.survival.state(),
        threatCount: this.combatAI.activeCount,
        intensity: this.thinning.intensity,
        calmMode: this.settings.calmMode,
      });
    }
  }

  /** Register a real [F] prompt when the player stands beside a woken hearth. */
  private syncHearthInteractable(px: number, pz: number): void {
    if (!this.interactions) return;
    const nearest = this.basinSystem.nearestHearth(px, pz, 3.6);
    if (!nearest) {
      if (this.hearthPromptId) {
        this.interactions.remove(this.hearthPromptId);
        this.hearthPromptId = null;
      }
      return;
    }
    const id = `basin-hearth:${nearest.key}`;
    if (this.hearthPromptId !== id) {
      if (this.hearthPromptId) this.interactions.remove(this.hearthPromptId);
      this.interactions.add({
        id,
        label: nearest.lit ? 'Rest & travel at hearth' : 'Wake this hearth',
        position: new THREE.Vector3(nearest.x, nearest.y + 0.8, nearest.z),
        radius: 3.6,
        priority: 2,
        onInteract: () => this.useHearth(nearest!.key, nearest!.x, nearest!.z),
      });
      this.hearthPromptId = id;
    } else {
      this.interactions.setPosition(id, new THREE.Vector3(nearest.x, nearest.y + 0.8, nearest.z));
      this.interactions.setLabel(id, nearest.lit ? 'Rest & travel at hearth' : 'Wake this hearth');
    }
  }

  /** Waking a hearth lights it, restores the soft gauges and records a delta. */
  private useHearth(key: string, x: number, z: number): void {
    const firstWake = !this.basinSystem.isHearthLit(key);
    this.basinSystem.setHearthLit(key, true);
    this.deltaStore.record(this.basinSystem.currentBasin.key, {
      id: `hearth:${key}`,
      kind: 'hearth',
      x,
      z,
      data: { lit: true },
    });
    this.survival.restAtHearth();
    this.thinning.relight();
    this.timeSystem.setTime(MORNING_TIME);
    this.world.time = MORNING_TIME;
    this.applyTimeOfDay(MORNING_TIME, true);
    if (firstWake) this.aspirations.record('hearthsWoken');
    this.recordLifeVerb('rest', {});
    this.playRuntime.toast(
      firstWake ? 'A hearth wakes. Its light joins the valley.' : 'You rest by the hearth until morning.',
      'success',
    );
    this.emitLifeLedger();
  }

  /** Register a [F] gather prompt when the player stands beside a tree. */
  private syncGatherInteractable(px: number, pz: number): void {
    if (!this.interactions) return;
    // Find the nearest wilderness trunk within reach.
    let nearest: { x: number; z: number } | null = null;
    let best = 2.6;
    const allTrunks = [
      ...this.worldManager.wilderness.trunks,
      ...this.worldManager.village.trunks,
      ...this.worldManager.props.trunks,
      ...this.worldManager.vegetation.trunks,
    ];
    for (const t of allTrunks) {
      const d = Math.hypot(px - t.x, pz - t.z);
      if (d < best) {
        best = d;
        nearest = { x: t.x, z: t.z };
      }
    }
    if (!nearest) {
      if (this.gatherPromptId) {
        this.interactions.remove(this.gatherPromptId);
        this.gatherPromptId = null;
      }
      return;
    }
    const id = 'gather-wood';
    if (this.gatherPromptId !== id) {
      if (this.gatherPromptId) this.interactions.remove(this.gatherPromptId);
      this.interactions.add({
        id,
        label: 'Gather wood',
        position: new THREE.Vector3(nearest.x, this.worldManager.heightAt(nearest.x, nearest.z) + 0.8, nearest.z),
        radius: 2.6,
        priority: 0,
        onInteract: () => this.gatherWood(nearest!.x, nearest!.z),
      });
      this.gatherPromptId = id;
    } else {
      this.interactions.setPosition(id, new THREE.Vector3(nearest.x, this.worldManager.heightAt(nearest.x, nearest.z) + 0.8, nearest.z));
    }
  }

  private gatherWood(x: number, z: number): void {
    this.inventory.add('wood', 1);
    this.director.recordActivity('harvested');
    this.worldManager.emitFx('soil', x, this.worldManager.heightAt(x, z) + 0.6, z, 0.8);
    this.playRuntime.toast('You gather a sturdy log.', 'success');
    this.bridge.send({ type: 'inventory', items: this.inventory.list() });
  }

  /** Bounded mercy-first threats: ≤6 AI, ≤6 pooled visual meshes, no loot or XP. */
  private updateDusk(dt: number): void {
    this.actionAnimator.update(dt);
    this.combat.update(dt);
    const px = this.player?.group.position.x ?? 0;
    const pz = this.player?.group.position.z ?? 0;
    const list = this.combatAI.list;
    for (let i = list.length - 1; i >= 0; i--) {
      const threat = list[i]!;
      if (threat.state !== 'calmed') continue;
      threat.calmTimer += dt;
      if (threat.calmTimer > 6) {
        list.splice(i, 1);
        this.thinning.clearThreats(1);
      }
    }
    this.threatSpawnTimer += dt;
    if (this.threatSpawnTimer >= 6 && this.thinning.threatBudget > this.combatAI.activeCount) {
      this.threatSpawnTimer = 0;
      const descriptor = this.thinning.spawnPulse();
      if (descriptor) {
        const angle = this.elapsedTime * 2.399963;
        const x = px + Math.cos(angle) * 10;
        const z = pz + Math.sin(angle) * 10;
        const kind: ThreatKind =
          descriptor.kind === 'shade' ? 'hollow' : this.world.weather === 'heavyRain' ? 'rooter' : 'drifter';
        this.combatAI.spawn(kind, descriptor.id, x, z);
        this.audioSystem.playThreatGrowl(kind === 'hollow' ? 'hollow' : kind === 'rooter' ? 'rooter' : 'drifter');
        this.combatFx.spawnTelegraph(x, z, 3.2, 0.9, 0xc83e2b);
        this.playRuntime.toast(
          kind === 'hollow'
            ? 'A dusk-shade gathers — Z calms and relights it.'
            : 'A wary traveller stirs — parry opens a peaceful way.',
          'warn',
        );
      }
    }
    this.combatAI.update(dt, {
      playerX: px,
      playerZ: pz,
      calmMode: this.settings.calmMode,
      invulnerable: this.combat.invulnerable,
      parrying: this.combat.parryWindow > 0,
      onPlayerHit: (_threat, damage) => this.onThreatHit(damage),
    });
    this.combatFx.update(dt, this.elapsedTime);
    // sync() animates both threat silhouettes and pooled FX (pulse, parry, dodge).
    this.threatVisuals.sync(list, (x, z) => this.worldManager.heightAt(x, z), this.elapsedTime);
  }

  /** Non-punitive hit response: softens Poise and Vitality, never kills. */
  private onThreatHit(damage: number): void {
    const amount = Math.max(0, Math.min(12, damage));
    this.survival.applyPoise(-amount * 2.2);
    this.stats.health = Math.max(1, this.stats.health - amount);
    this.worldManager.emitFx('dust', this.playerState.position[0], this.playerState.position[1] + 0.6, this.playerState.position[2], 0.9);
    this.combatFx.spawnHitSpark(this.playerState.position[0], this.playerState.position[1] + 0.8, this.playerState.position[2], 0xc83e2b);
    this.screenShake.punch(0.55);
    this.audioSystem.playHitSound(true);
    this.hitStopTimer = Math.max(this.hitStopTimer, 0.08);
    this.bridge.send({ type: 'hit', amount, x: this.playerState.position[0], z: this.playerState.position[2] });
    if (this.stats.health <= 1) {
      // A passing neighbour's lamp guides the player home; no death screen.
      this.stats.sleep();
      this.survival.restAtHearth();
      this.playRuntime.toast('A kind lamp sees you safely back to the hearth.', 'info');
    } else {
      this.playRuntime.toast('You step back, unharmed but unsettled.', 'warn');
    }
  }

  private emitScenario(): void {
    this.bridge.send({ type: 'scenario', snapshot: this.scenarioDirector.snapshot() });
  }

  /** Drive the guided tutorial and boss-style Thinning Surge, plus their visuals. */
  private updateScenario(dt: number): void {
    const px = this.player?.group.position.x ?? 0;
    const pz = this.player?.group.position.z ?? 0;
    const tutorialActive = this.scenarioDirector.tutorial.active;
    const surgeActive = this.scenarioDirector.surge.state === 'active';
    const surgePossible = this.world.day >= 2 && this.world.time >= 0.68 && this.world.time <= 0.9;
    // Skip the per-frame scenario work entirely when nothing can change.
    if (!tutorialActive && !surgeActive && !surgePossible) {
      this.tutorialMarker.clear();
      return;
    }
    const tutorialCtx: TutorialContext = {
      playerX: px,
      playerZ: pz,
      talkedToday: this.npcTalkDay.size + this.director.state().dayLog.talked,
      gatheredReed: this.inventory.count('reed') + this.inventory.count('wood') + this.inventory.count('bamboo') + this.director.state().dayLog.harvested + this.director.state().dayLog.fished,
      cookedMeal: this.director.state().dayLog.cooked,
      hearthWoken: this.basinSystem.litHearthCount() + 1,
      rested: this.campfireSat ? 1 : 0,
    };
    const nearHearth = Math.hypot(px - this.worldManager.campfirePosition.x, pz - this.worldManager.campfirePosition.z) < 9 || this.basinSystem.isNearHearth(px, pz, 9);
    const surgeCtxFactory = () => ({
      timeOfDay: this.world.time,
      season: this.world.season as Season,
      day: this.world.day,
      intensity: this.thinning.intensity,
      litHearths: this.basinSystem.litHearthCount() + (nearHearth ? 1 : 0),
      playerX: px,
      playerZ: pz,
      threatsSpawned: (threats: Array<{ kind: 'hollow' | 'rooter' | 'drifter'; id: string; x: number; z: number }>) => {
        for (const t of threats) this.combatAI.spawn(t.kind, t.id, t.x, t.z);
        this.playRuntime.toast('The Thinning surges — wake the lanterns!', 'warn');
        this.surgeFx.start(px, pz, (x, z) => this.worldManager.heightAt(x, z));
      },
      onVictory: () => {
        this.surgeFx.stop();
        this.audioSystem.playVictoryFanfare();
        this.playRuntime.toast('The valley holds. The night yields.', 'success');
        this.aspirations.record('lanternsRelit', 3);
        this.stats.sleep();
        this.emitLifeLedger();
      },
      onDefeat: () => {
        this.surgeFx.stop();
        this.audioSystem.playDefeatTone();
        this.playRuntime.toast('A kind lamp sees you safely back to the hearth.', 'info');
        this.stats.sleep();
      },
      onTick: (_s: number, _p: number) => {},
    });
    this.scenarioDirector.update(dt, {
      tutorialCtx,
      surgeCtx: surgeCtxFactory,
      day: this.world.day,
      timeOfDay: this.world.time,
      season: this.world.season,
      intensity: this.thinning.intensity,
    });

    // First combat encounter: a rooter stirs near the village once the player
    // has reached the overlook, teaching strikes, parry and Spirit Pulse early.
    if (this.scenarioDirector.tutorial.currentStep === 'greet-villager' && this.combatAI.activeCount === 0 && this.world.time >= 0.3) {
      const rx = px + 8;
      const rz = pz + 4;
      this.combatAI.spawn('rooter', 'tutorial-rooter', rx, rz);
      this.playRuntime.toast('A rooter stirs near the paddy. R strike · X parry · Z Spirit Pulse.', 'warn');
    }

    const snap = this.scenarioDirector.snapshot();
    if (snap.kind === 'tutorial' && snap.active) {
      const step = this.scenarioDirector.tutorial.currentStep;
      if (step === 'walk-overlook') this.tutorialMarker.setTarget(12, this.worldManager.heightAt(12, -14) + 0.5, -14, snap.title);
      else if (step === 'greet-villager') this.tutorialMarker.setTarget(this.worldManager.campfirePosition.x, this.worldManager.campfirePosition.y + 1, this.worldManager.campfirePosition.z, snap.title);
      else if (step === 'gather-reed') {
        const rx = this.worldManager.terrain.riverCenterAt(0);
        this.tutorialMarker.setTarget(rx, this.worldManager.heightAt(rx, 0) + 0.5, 0, snap.title);
      } else if (step === 'cook-meal') this.tutorialMarker.setTarget(this.worldManager.campfirePosition.x, this.worldManager.campfirePosition.y + 1, this.worldManager.campfirePosition.z, snap.title);
      else {
        const h = this.basinSystem.nearestHearth(px, pz, 200) ?? this.basinSystem.hearths[0];
        if (h) this.tutorialMarker.setTarget(h.x, h.y + 1, h.z, snap.title);
        else this.tutorialMarker.clear();
      }
    } else {
      this.tutorialMarker.clear();
    }
    if (this.tutorialMarker.group.visible) this.tutorialMarker.update(this.elapsedTime);
    if (surgeActive || this.surgeFx.group.children.some((c) => c.visible)) {
      this.surgeFx.update(dt, this.elapsedTime, px, pz, (x, z) => this.worldManager.heightAt(x, z), surgeActive);
    }
    this.scenarioEmitTimer += dt;
    const key = `${snap.kind}|${snap.title}|${snap.progress.toFixed(3)}|${snap.secondsLeft}|${snap.active}`;
    if (this.scenarioEmitTimer >= 0.5 || key !== this.lastScenarioKey) {
      this.scenarioEmitTimer = 0;
      this.lastScenarioKey = key;
      this.bridge.send({ type: 'scenario', snapshot: snap });
    }
  }

  private emitWorkOrders(): void {
    const snapshot: WorkOrdersSnapshot = {
      orders: this.workOrders.activeOrders,
      workers: [...WORKERS],
      completed: this.workOrders.completedOrders,
      shells: this.workOrders.shells,
      available: [...this.workOrders.availableProjects()],
    };
    this.bridge.send({ type: 'workOrders', snapshot });
  }

  /** Advance hired labour, persist completed structures and stage their visuals. */
  private updateEconomy(dt: number): void {
    const completed = this.workOrders.update(dt, { shells: this.workOrders.shells });
    for (const project of completed) {
      const cell = this.basinSystem.currentBasin.key;
      this.deltaStore.record(cell, {
        id: `project:${project.id}`,
        kind: 'structure',
        x: project.x,
        z: project.z,
        data: { projectId: project.projectId, flags: project.flags },
      });
      this.aspirations.record('structuresBuilt');
      this.worldManager.emitFx('sparkle', project.x, this.worldManager.heightAt(project.x, project.z) + 1.5, project.z, 1.3);
      this.playRuntime.toast(`${PROJECTS[project.projectId]?.name ?? project.projectId} wakes. The valley remembers.`, 'success');
      this.emitLifeLedger();
    }
    if (completed.length > 0) this.emitWorkOrders();
    this.constructionVisuals.sync(this.workOrders.activeOrders, (x, z) => this.worldManager.heightAt(x, z), this.elapsedTime);
  }

  /** Feed real verbs into the Gentle Melody and self-chosen Aspirations. */
  private recordLifeVerb(action: string, payload: Record<string, unknown>): void {
    const culture = this.basinSystem.currentBasin.culture;
    if (action === 'lantern') this.thinning.relight();
    else if (action === 'rest') this.survival.restAtHearth();
    else if (action === 'cook' || action === 'share') this.survival.eatMeal('good');
    const notes = this.melody.recordVerb(action, culture);
    for (const note of notes.slice(0, 2)) this.audioSystem.playMelodyNote(note.hz, note.gain * 1.8);
    let measure: MeasureKey | null = null;
    if (action === 'lantern') measure = 'lanternsRelit';
    else if (action === 'cook' || action === 'share') measure = 'sharedMeals';
    else if (action === 'gift') measure = 'giftsGiven';
    else if (action === 'paddle') measure = 'basinsVisited';
    else if (action === 'rest') measure = 'hearthsWoken';
    else if (action === 'gather' && payload.item === 'seed_rice') measure = 'structuresBuilt';
    if (!measure) return;
    const gained = this.aspirations.record(measure);
    if (gained.length > 0) {
      this.playRuntime.toast(`A quiet milestone: ${gained.join(', ')}`, 'success');
      this.audioSystem.playWaterChime();
    }
  }

  /** Re-apply saved consequences after the world exists. Idempotent. */
  private applyWorldChanges(): void {
    for (const change of this.director.state().worldChanges) {
      if (change.kind !== 'plantBed' || !change.at) continue;
      this.worldManager.plantSeedBed(change.id, change.at.x, change.at.z);
      this.interactions?.setEnabled('devan-beds', true);
    }
  }

  private applyBlessingToStats(): void {
    const b = this.director.activeBlessing?.id;
    this.stats.drainMultiplier = b === 'light-step' ? 0.8 : 1;
    this.stats.regenMultiplier = b === 'calm-waters' ? 1.2 : 1;
    this.stats.restoreMultiplier = b === 'sunlit-earth' ? 1.25 : 1;
  }

  private applyBridgeRepairVisuals(): void {
    // Make the rebuilt span visible: a warm plank walkway + a stone lantern
    // at the north end. Idempotent.
    this.pagodaUnlocked = true;
    const scene = this.sceneManager.scene;
    if (scene.getObjectByName('creek-bridge-repaired')) return;
    const walkway = new THREE.Group();
    walkway.name = 'creek-bridge-repaired';
    const plankGeo = new THREE.BoxGeometry(0.9, 0.08, 0.35);
    const plankMat = new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: 0.85 });
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(plankGeo, plankMat);
      p.position.set(18 - 2.6 + i * 1.05, this.worldManager.heightAt(18, -2) + 0.46, -2 + (i % 2 === 0 ? 0.15 : -0.15));
      p.rotation.y = (i % 2 === 0 ? 0.05 : -0.05);
      walkway.add(p);
    }
    const lantern = createStoneLantern({ withLight: true });
    lantern.name = 'creek-bridge-lantern';
    lantern.position.set(18, this.worldManager.heightAt(18, -4) + 0.1, -4);
    lantern.scale.setScalar(0.7);
    walkway.add(lantern);
    scene.add(walkway);
    this.interactions?.setEnabled('creek-bridge', false);
    // Reveal a new interactable on the north bank.
    if (!this.pagodaUnlocked) {
      this.interactions?.add({
        id: 'pagoda-overlook',
        label: 'Look out from the pagoda overlook',
        position: new THREE.Vector3(0, this.worldManager.heightAt(0, -72) + 1.2, -72),
        radius: 3.0,
        onInteract: () => {
          this.stats.restore(10);
          this.audioSystem.playWaterChime();
          this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'The valley opens below. The river remembers every lantern you set upon it.' });
        },
      });
      this.pagodaUnlocked = true;
    }
    // Hiroshi can now cross to the north bank each afternoon.
    const hiroshi = this.npcs.find((n) => n.name === 'Hiroshi');
    if (hiroshi) {
      hiroshi.relocate(
        new THREE.Vector3(2, this.worldManager.heightAt(2, -22), -22),
        [
          { start: 0, x: 6, z: 3 },
          { start: 0.3, x: 2, z: -22 },
          { start: 0.7, x: 6, z: 3 },
        ],
      );
    }
  }

  private repairCreekBridge(): void {
    if (this.bridgeRepair.isRepaired()) {
      this.playRuntime.toast('The creek bridge is whole — the pagoda path is open.', 'info');
      return;
    }
    const wood = this.inventory.count('wood');
    const stone = this.inventory.count('stone');
    const result = this.bridgeRepair.repair(wood, stone);
    if (!result.success) {
      this.bridge.send({ type: 'dialogue', speaker: 'You', text: result.message });
      return;
    }
    if (result.consumed) {
      this.inventory.remove('wood', result.consumed.wood);
      this.inventory.remove('stone', result.consumed.stone);
      this.bridge.send({ type: 'inventory', items: this.inventory.list() });
    }
    this.deltaStore.setFlag(HOME_CELL, 'creek-bridge-repaired', true);
    this.deltaStore.record(HOME_CELL, {
      id: 'creek-bridge-repaired',
      kind: 'bridge',
      x: 18,
      z: -2,
      data: { unlocked: result.unlocked },
    });
    void this.deltaStore.flush().catch(() => {});
    this.applyBridgeRepairVisuals();
    this.worldManager.emitFx('soil', 18, this.worldManager.heightAt(18, -2) + 0.6, -2, 1.2);
    this.audioSystem.playThud();
    this.audioSystem.playBell();
    this.playRuntime.toast('The creek bridge is whole again.', 'success');
    this.bridge.send({ type: 'dialogue', speaker: 'Hiroshi', text: 'You mended the old span. I can finally walk to the pagoda at dusk.' });
  }

  private onSurveyKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'KeyC' && !e.repeat) this.camera.setSurvey(true);
  };
  private onSurveyKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'KeyC') this.camera.setSurvey(false);
  };

  /** Resting always passes the day; the director only decides whether it
   * advances the current intention. */
  private restAtCampfire(): void {
    const summary = this.director.buildPersonalSummary();
    this.world.day = this.timeSystem.day + 1;
    this.timeSystem.day = this.world.day;
    this.timeSystem.setTime(MORNING_TIME);
    this.world.time = MORNING_TIME;
    this.stats.sleep();
    this.applyTimeOfDay(MORNING_TIME, true);
    this.director.syncDay(this.world.day, this.world.season);
    this.director.resetDayLog();
    this.applyBlessingToStats();
    const result = this.reportAction('rest');
    this.feedback.play('rest');
    this.worldManager.emitFx('ember', this.worldManager.campfirePosition.x, this.worldManager.campfirePosition.y + 0.8, this.worldManager.campfirePosition.z, 1.2);
    this.playRuntime.toast(
      result.success ? `${result.text} ${summary}` : summary,
      'success',
    );
  }

  /**
   * Family outcomes become world-facing: a spouse's days re-centre on the
   * cottage (the same villager figure, re-homed — never a duplicate), and
   * children appear as small figures living in the yard. Polled at 1 Hz
   * because the family module owns the truth; this only mirrors it.
   */
  private syncFamilyFigures(announce = true): void {
    const slice = this.playRuntime.state().modules.family as
      | { spouse?: unknown; children?: Array<{ name?: unknown }> }
      | undefined;
    const cottageDoor = { x: 27.5, z: -11 };
    const spouseName = typeof slice?.spouse === 'string' ? slice.spouse : null;
    if (spouseName && this.spouseRelocatedTo !== spouseName) {
      const npc = this.npcs.find((n) => n.name === spouseName);
      if (npc) {
        const home = new THREE.Vector3(cottageDoor.x, this.worldManager.heightAt(cottageDoor.x, cottageDoor.z), cottageDoor.z);
        const previous = npc.relocate(home, [
          { start: 0, x: cottageDoor.x, z: cottageDoor.z },
          { start: 0.35, x: 8, z: 2 },
          { start: 0.75, x: cottageDoor.x, z: cottageDoor.z },
        ]);
        this.spouseRelocatedFrom = { name: spouseName, ...previous };
        this.spouseRelocatedTo = spouseName;
        if (announce) this.playRuntime.toast(`${spouseName} has moved their things into the cottage.`, 'success');
      }
    }

    const childNames = new Set<string>();
    for (const child of slice?.children ?? []) {
      if (typeof child?.name === 'string' && child.name) childNames.add(child.name);
    }
    for (const name of childNames) {
      if (this.familyFigures.has(name)) continue;
      const yard = { x: 26, z: -9 };
      const figure = new NPC(
        {
          name, role: 'child', wanderRadius: 5, seed: name.length * 977 + 13,
          schedule: [
            { start: 0, x: yard.x, z: yard.z },
            { start: 0.4, x: 8, z: 0 },
            { start: 0.75, x: yard.x, z: yard.z },
          ],
        },
        new THREE.Vector3(yard.x, this.worldManager.heightAt(yard.x, yard.z), yard.z),
      );
      this.sceneManager.scene.add(figure.group);
      this.npcs.push(figure);
      this.familyFigures.set(name, figure);
      this.note(`child-${name}`, `${name} of the house`, `A small voice in the cottage yard, yours to watch grow.`);
      this.markDiscovered(`child-${name}`);
      this.interactions?.add({
        id: `child-${name}`,
        label: `Talk to ${name}`,
        position: figure.group.position,
        radius: 2.2,
        onInteract: () => {
          if (!this.player) return;
          const dialogue = figure.talkTo(this.player.group.position, {
            timeOfDay: this.world.time,
            weather: this.weatherSystem.current,
            friendship: this.friendships.pointsWith(name),
          });
          this.player.playAction('wave', 1.1);
          this.bridge.send({ type: 'dialogue', speaker: name, text: dialogue });
        },
      });
      if (announce) this.playRuntime.toast(`${name} has come to live in the cottage yard.`, 'success');
    }
    for (const [name, figure] of [...this.familyFigures]) {
      if (childNames.has(name)) continue;
      this.familyFigures.delete(name);
      this.interactions?.remove(`child-${name}`);
      const index = this.npcs.indexOf(figure);
      if (index !== -1) this.npcs.splice(index, 1);
      figure.dispose();
    }
  }

  private rainRippleTimer = 0;
  /** Stride distance accumulated toward the next footstep sound. */
  private stepAccum = 0;
  private wetGroundMats: Array<{ mat: THREE.MeshStandardMaterial; dry: number; wet: number }> | null = null;

  /**
   * Weather you can see on the ground, not just in the fog counter: rain
   * stipples the river with ripples near the player, and the land itself
   * darkens into a wet sheen (roughness eased, so colour systems elsewhere
   * are untouched).
   */
  private updateRainGround(dt: number): void {
    const weather = this.weatherSystem.current;
    const raining = weather === 'lightRain' || weather === 'heavyRain';
    if (!this.wetGroundMats) {
      this.wetGroundMats = [
        { mat: this.worldManager.terrain.mesh.material as THREE.MeshStandardMaterial, dry: 0.95, wet: 0.55 },
        { mat: this.worldManager.wilderness.groundMaterial, dry: 0.98, wet: 0.6 },
      ];
    }
    const k = Math.min(1, dt * 0.8);
    for (const g of this.wetGroundMats) {
      const target = raining ? g.wet : g.dry;
      g.mat.roughness += (target - g.mat.roughness) * k;
    }
    if (!raining || this.isMenuMode || !this.player) return;
    this.rainRippleTimer -= dt;
    if (this.rainRippleTimer > 0) return;
    this.rainRippleTimer = weather === 'heavyRain' ? 0.07 : 0.16;
    const rz = this.player.group.position.z + (Math.random() * 28 - 14);
    const rx = this.worldManager.terrain.riverCenterAt(rz) + (Math.random() * 8 - 4);
    this.worldManager.addWaterRipple(rx, rz, 0.45);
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
      this.playRuntime.load(this.pendingGameplay as Parameters<GameplayRuntime['load']>[0]);
      this.pendingGameplay = null;
    }
    this.director.syncDay(this.world.day, this.world.season);
    this.applyBlessingToStats();
    this.applyWorldChanges();
    // Silent at boot: a loaded marriage is not news, and a dialogue here
    // would cover the menu before the player has even begun.
    this.syncFamilyFigures(false);
    this.bridge.send({ type: 'playState', state: this.playRuntime.state() });
  }

  private toggleBoat(): void {
    if (!this.boat || !this.player || !this.movement) return;
    if (!this.boating) {
      this.boating = true;
      this.boat.board();
      this.movement.setSitting(true);
      this.movement.setSteeringWhileSitting(true);
      this.player.setAnimState('sit');
      // Seat the avatar on the same tick: if the frame is paused or skipped the
      // swimmer must never be left treading water under a boarded canoe.
      this.player.group.position.copy(this.boat.seatPosition());
      this.interactions?.setLabel('canoe', 'Step ashore');
      this.worldManager.addWaterRipple(this.boat.group.position.x, this.boat.group.position.z, 0.9);
      this.worldManager.emitFx('splash', this.boat.group.position.x, this.boat.group.position.y + 0.1, this.boat.group.position.z, 0.8);
      this.audioSystem.playSplash();
      this.audioSystem.playPaddle();
      this.playRuntime.toast('You settle into the canoe. Use WASD to paddle, or press F to step ashore.');
      return;
    }
    this.boating = false;
    this.boat.dismount();
    this.movement.setSteeringWhileSitting(false);
    this.movement.setSitting(false);
    const z = this.boat.group.position.z;
    const centerX = this.worldManager.terrain.riverCenterAt(z);
    const bankOffset = this.worldManager.terrain.opts.riverHalfWidth + 1.5;
    const side = this.boat.group.position.x < centerX ? -1 : 1;
    const x = centerX + side * bankOffset;
    const y = this.worldManager.heightAt(x, z);
    this.player.group.position.set(x, y, z);
    this.player.setAnim('idle');
    this.camera.setSpeedBoost(0);
    this.worldManager.emitFx('dust', x, y + 0.1, z, 0.7);
    this.interactions?.setLabel('canoe', 'Board the canoe');
    this.playRuntime.toast('You step out onto the warm bank.');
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
      this.interactionLabel?.set(null);
      // Leaving the world while afloat must release the canoe, or the menu
      // avatar is pulled back to the boat and the seat state survives.
      if (this.boating) {
        this.boating = false;
        this.movement?.setSteeringWhileSitting(false);
        this.boat?.dismount();
        this.interactions?.setLabel('canoe', 'Board the canoe');
      }
      if (this.player) {
        this.player.group.position.set(benchPos.x, benchPos.y + 0.03, benchPos.z);
        this.player.setFacing(Math.PI + 0.5);
        this.player.setAnimState('sit');
      }
      // Golden hour: the sun sits just above the horizon behind the village.
      this.timeSystem.day = this.resumeDay;
      this.timeSystem.setTime(MENU_TIME);
      this.applyTimeOfDay(MENU_TIME, true);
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
      this.movement?.setInputSuppressed(this.inputContext.locked || this.manuallyPaused);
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
    // F is the primary interact key; E is kept as a legacy alias. A focused
    // panel, dialogue or modal gets first refusal on the key.
    if (this.inputContext.locked || this.playRuntime.focus) return;
    if ((e.code === 'KeyF' || e.code === 'KeyE') && !e.repeat) {
      this.interactions?.interact();
    }
  };

  /** Protective action kit: R strike, RMB heavy, Q dash, C dodge, X parry, Z Spirit Pulse. */
  private onCombatKey = (e: KeyboardEvent): void => {
    if (!this.running || this.isMenuMode || e.repeat || this.inputContext.locked || this.playRuntime.focus) return;
    const px = this.player?.group.position.x ?? 0;
    const pz = this.player?.group.position.z ?? 0;
    let action: 'light' | 'heavy' | 'dodge' | 'parry' | 'dash' | 'spiritPulse' | null = null;
    if (e.code === 'KeyR') action = 'light';
    else if (e.code === 'KeyQ') action = 'dash';
    else if (e.code === 'KeyC') action = 'dodge';
    else if (e.code === 'KeyX') action = 'parry';
    else if (e.code === 'KeyZ') action = 'spiritPulse';
    if (!action) return;
    e.preventDefault();
    const pose = this.actionAnimator.trigger(action);
    if (!pose) return;
    this.setAnimState(pose.state, pose.duration);
    const yaw = this.playerState.rotation;
    const facingX = Math.sin(yaw);
    const facingZ = Math.cos(yaw);
    const groundY = this.worldManager.heightAt(px, pz) + 1;
    if (action === 'light') {
      const outcome = this.combat.light(px, pz, this.combatAI.list, facingX, facingZ);
      if (outcome.success) {
        this.worldManager.emitFx('sparkle', px + facingX * 1.4, groundY, pz + facingZ * 1.4, 0.8);
        this.combatFx.spawnHitSpark(px + facingX * 1.4, groundY, pz + facingZ * 1.4);
        this.audioSystem.playPickup();
        this.audioSystem.playHitSound(false);
        if (outcome.hitStop) this.hitStopTimer = Math.max(this.hitStopTimer, outcome.hitStop);
        if (outcome.mercyOpen) {
          this.playRuntime.toast('A mercy opening — step back or use Spirit Pulse.', 'info');
          this.audioSystem.playMercyChime();
        }
      }
    } else if (action === 'dash') {
      this.combat.dash();
      this.threatVisuals.dodgeAfterimage(px, pz, groundY);
    } else if (action === 'dodge') {
      const outcome = this.combat.dodge();
      if (outcome.success) {
        this.survival.applyPoise(-2);
        this.threatVisuals.dodgeAfterimage(px, pz, groundY);
      }
    } else if (action === 'parry') {
      const outcome = this.combat.parry();
      if (outcome.success) {
        this.audioSystem.playWaterChime();
        this.threatVisuals.parryFlash(px + facingX, pz + facingZ, groundY);
      }
    } else {
      const outcome = this.combat.spiritPulse(px, pz, 6, this.combatAI.list);
      if (outcome.success) {
        this.thinning.relight();
        this.audioSystem.playBell();
        this.audioSystem.playMercyChime();
        this.combatFx.spawnTelegraph(px, pz, 6, 0.6, 0xd9a441);
        this.threatVisuals.spiritPulse(px, pz, 6, groundY);
        this.worldManager.emitFx('sparkle', px, groundY + 0.2, pz, 1.4);
        const calmed = outcome.affectedIds?.length ?? 0;
        if (calmed > 0) this.playRuntime.toast('Warm light settles over the fray.', 'success');
      }
    }
  };

  private onGiftKey = (e: KeyboardEvent): void => {
    if (e.code !== 'KeyG' || e.repeat) return;
    if (this.inputContext.locked || this.playRuntime.focus) return;
    const active = this.interactions?.active;
    if (!active?.id.startsWith('npc-')) {
      this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'Get closer to a villager to offer a gift.' });
      return;
    }
    const name = active.id.slice(4);
    if (this.npcGiftDay.get(name) === this.world.day) {
      this.bridge.send({
        type: 'dialogue',
        speaker: name,
        text: 'You have already been so kind today. Come share a word again tomorrow.',
      });
      return;
    }
    const giftIds = this.inventory.list().filter((it) => FriendshipSystem.isGift(it.id)).map((it) => it.id);
    const chosenId = pickBestGiftFor(name, giftIds);
    const gift = chosenId ? this.inventory.list().find((it) => it.id === chosenId) : undefined;
    if (!gift) {
      this.bridge.send({ type: 'dialogue', speaker: 'You', text: 'You have nothing to give right now.' });
      return;
    }
    const reaction = reactionFor(name, gift.id);
    const bonus = this.director.activeBlessing?.id === 'artisan-hands' && reaction !== 'disliked' ? 1 : 0;
    const pts = friendshipPoints(name, gift.id) + bonus;
    this.inventory.remove(gift.id);
    this.friendships.gift(name, gift.id, pts);
    this.npcGiftDay.set(name, this.world.day);
    this.director.recordActivity('gifted');
    const npc = this.npcs.find((n) => n.name === name);
    if (npc) {
      npc.setExpression(reaction === 'loved' ? 'happy' : reaction === 'disliked' ? 'side' : 'smile', 3.2);
      const nx = npc.group.position.x;
      const ny = npc.group.position.y + 1.5;
      const nz = npc.group.position.z;
      this.worldManager.emitFx(reaction === 'loved' ? 'heart' : reaction === 'liked' ? 'petal' : 'sparkle', nx, ny, nz, reaction === 'loved' ? 1.25 : 0.75);
    }
    const favor = this.reportAction('deliver', { villagerId: name, item: gift.id }, false);
    if (favor.success) this.playRuntime.toast(favor.text, 'success');
    this.player?.playAction('wave', 1.1);
    this.player?.setExpression(reaction === 'disliked' ? 'neutral' : 'happy');
    this.expressionLeft = 2.0;
    this.audioSystem.playDeliver();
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
    if (this.dragDistance >= 6) return;
    if (this.dragButton === 0) {
      this.interactions?.interact();
    } else if (this.dragButton === 2 && this.running && !this.isMenuMode) {
      const pose = this.actionAnimator.trigger('heavy');
      if (pose) {
        this.setAnimState(pose.state, pose.duration);
        const px = this.player?.group.position.x ?? 0;
        const pz = this.player?.group.position.z ?? 0;
        const yaw = this.playerState.rotation;
        const outcome = this.combat.heavy(px, pz, this.combatAI.list, Math.sin(yaw), Math.cos(yaw));
        if (outcome.success) {
          this.worldManager.emitFx('sparkle', px, this.worldManager.heightAt(px, pz) + 1, pz, 1.1);
          this.combatFx.spawnHitSpark(px, this.worldManager.heightAt(px, pz) + 1, pz, 0xffaa44);
          this.audioSystem.playThud();
          this.audioSystem.playHitSound(true);
          if (outcome.hitStop) this.hitStopTimer = Math.max(this.hitStopTimer, outcome.hitStop);
        }
      }
    }
  };

  private onContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  private updateStoneLantern(sunStrength: number): void {
    const light = this.lanternLight;
    if (!light) return;
    const night = 1 - Math.max(0, Math.min(1, sunStrength));
    // Subtle warm glow by day, rich golden light at dusk and night.
    light.intensity = 1.2 + night * 4.6;
    light.color.copy(this.lanternDayColor).lerp(this.lanternNightColor, night);
  }

  /** Push a time-of-day change to lights, sky and clouds, throttled. One
   * atmosphere sample feeds them all (and the water), so they cannot drift. */
  private applyTimeOfDay(time: number, force = false): void {
    const weather = this.weatherSystem.current;
    if (!force && Math.abs(time - this.ambientTime) < 0.0005 && weather === this.ambientWeather) return;
    this.ambientTime = time;
    this.ambientWeather = weather;
    const at = this.atmosphere.update(time, weather);
    this.lighting.applyAtmosphere(at);
    this.sky.applyAtmosphere(at);
    this.clouds.applyAtmosphere(at);
    this.worldManager.vegetation.setDaylight(at.sunStrength);
    this.worldManager.terrain.setAtmosphere(at.sunStrength);
    this.worldManager.setWaterMood(this.sky.horizonColor, this.sky.sunColor, this.sky.sunDirection);
    this.updateStoneLantern(at.sunStrength);
  }

  private elapsedTime = 0;
  private update(dt: number): void {
    if (!this.running) return;
    this.kurosawaPass?.update(dt);
    if (this.photoMode.frozen) return;
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      return;
    }
    if (!document.hidden) this.elapsedTime += dt;
    if (this.expressionLeft > 0) {
      this.expressionLeft -= dt;
      if (this.expressionLeft <= 0) this.player?.setExpression('neutral');
    }

    // Time of day (drives lighting + audio + snapshot). The sun moves ~1/600
    // of a day per second, so rebuilding the sky every fixed tick is wasted
    // work; a 0.05% step is invisible.
    if (!this.isMenuMode) this.timeSystem.update(dt);
    this.applyTimeOfDay(this.timeSystem.time);
    this.world.time = this.timeSystem.time;
    this.world.day = this.timeSystem.day;
    this.world.weather = this.weatherSystem.current;
    if (this.world.day !== this.lastKnownDay) {
      this.lastKnownDay = this.world.day;
      this.marketStock = 2;
      this.interactions?.setEnabled('market', true);
      this.oreStock = 3;
      this.interactions?.setEnabled('quarry', true);
      this.campfireSat = false;
    }
    this.director.syncDay(this.world.day, this.world.season);

    // World ambience (water shader, grass sway, instanced props, seasonal drift,
    // atmosphere-driven fireflies/pollen and daylight wildlife).
    if (this.player) {
      const px = this.player.group.position.x;
      const pz = this.player.group.position.z;
      const spCtx = {
        playerX: px,
        playerZ: pz,
        time: this.elapsedTime,
        hasItem: (id: string) => (this.inventory?.count(id) ?? 0) > 0,
        consumeItem: (id: string, n = 1) => this.inventory?.remove(id, n) ?? false,
        grantReward: (id: string, n = 1) => {
          this.inventory?.add(id, n);
        },
      };
      this.guidingWind.update(dt, px, pz);
      const windVec = this.guidingWind.getWindVector();
      this.worldManager.setGuidingWind(windVec.x, windVec.z);
      this.weatherDirector.update(dt);
      this.ambientAudioDirector.update(dt, {
        timeOfDay: this.timeSystem.time,
        weatherId: this.weatherSystem.current,
        inCombat: false,
      });
      this.audioSystem.setAmbientGains(this.ambientAudioDirector.getEffectiveGains());
      this.foxDen.update(dt, spCtx);
      this.hotSpring.update(dt, spCtx);
      this.bambooStrike.update(dt, spCtx);
      this.haikuSpot.update(dt, spCtx);
      this.shrineSetPiece.update(dt, spCtx);

      // Guide the wind toward the most relevant nearby objective.
      if (!this.bridgeRepair.isRepaired()) {
        this.guidingWind.setTarget(18, -2);
      } else {
        const pieces = [this.foxDen, this.hotSpring, this.bambooStrike, this.haikuSpot, this.shrineSetPiece];
        const next = pieces.find((p) => p.phase !== 'completed');
        if (next) this.guidingWind.setTarget((next as any).X ?? (next as any).DEN_X ?? 0, (next as any).Z ?? (next as any).DEN_Z ?? 0);
        else this.guidingWind.clearTarget();
      }
      this.petalRain?.setWind(windVec.x, windVec.z);
      const petalIntensity = this.weatherSystem.current === 'lightRain' ? 0.15 : this.weatherSystem.current === 'heavyRain' ? 0.05 : 0.45;
      this.petalRain?.setIntensity(petalIntensity);
      this.petalRain?.update(dt, this.elapsedTime, px, pz);
      this.setPieceMarkers?.update(this.elapsedTime, px, pz);

      this.worldMemoryTimer -= dt;
      if (this.worldMemoryTimer <= 0) {
        this.worldMemoryTimer = 45;
        const line = this.worldMemory.ambientLine(this.elapsedTime);
        if (line && Math.random() < 0.35) this.playRuntime.toast(line, 'info');
      }

      // Hot spring buff: gentle stamina regen while active.
      if (this.hotSpring.buffActive) {
        this.stats.restore(dt * 2.5 * this.hotSpring.getBuffMultiplier());
      }
      if (this.hotSpring.isSoaking()) {
        // Stay at the spring to soak; stepping away cancels.
        const d = Math.hypot(px - HotSpring.X, pz - HotSpring.Z);
        if (d > 3.2) {
          this.hotSpring.setSoaking(false);
          this.playRuntime.toast('You leave the warm water.', 'info');
        } else {
          this.stats.restore(dt * 4);
          this.stats.heal(dt * 0.5);
        }
      }

      const raining = this.weatherSystem.current === 'lightRain' || this.weatherSystem.current === 'heavyRain';
      this.worldManager.update(
        this.elapsedTime,
        dt,
        this.player.group.position.x,
        this.player.group.position.z,
        this.atmosphere.sample.sunStrength,
        raining,
      );
      const entered = this.basinSystem.update(this.player.group.position.x, this.player.group.position.z);
      if (entered && this.running) {
        const culture = CULTURES[entered.culture];
        this.playRuntime.toast(`${entered.name} · ${culture.name}, ${culture.epithet}`, 'info');
        this.aspirations.record('basinsVisited');
        this.emitLifeLedger();
      }
      this.melodyTimer += dt;
      if (this.melodyTimer >= 7) {
        this.melodyTimer = 0;
        const raining = this.weatherSystem.current === 'lightRain' || this.weatherSystem.current === 'heavyRain';
        const phrase = this.melody.ambientPhrase(
          {
            river: raining ? 0.9 : 0.45,
            breeze: this.weatherSystem.current === 'mist' ? 0.25 : 0.6,
            culture: this.basinSystem.currentBasin.culture,
            litHearths: this.basinSystem.hearths.filter((h) => h.lit).length,
          },
          this.world.time,
        );
        const note = phrase[phrase.length - 1];
        if (note) this.audioSystem.playMelodyNote(note.hz, 0.55);
      }
      this.movement?.setDynamicCylinders(this.worldManager.wilderness.trunks);
    }

    // Season + weather.
    this.seasonSystem.update(dt);
    this.world.season = this.seasonSystem.season;
    this.world.seasonElapsed = this.seasonSystem.elapsedSeconds;
    const camPos = this.camera.camera.position;
    this.weatherSystem.update(dt, camPos);
    this.sceneManager.setFogDensity(this.weatherSystem.fogDensity());
    this.updateRainGround(dt);
    this.shakeOffset = this.screenShake.update(dt);
    const px = this.player?.group.position.x ?? 0;
    const pz = this.player?.group.position.z ?? 0;
    this.fireflies.update(dt, px, pz);
    this.campfireFire.update(dt);
    this.fireflies.group.visible = this.world.time >= 0.65 || this.world.time < 0.25;
    this.ambientMusicTimer += dt;
    if (this.ambientMusicTimer >= 5) {
      this.ambientMusicTimer = 0;
      this.audioSystem.playAmbientMusic(this.thinning.intensity * 0.3 + 0.25);
    }
    this.updateSurvival(dt);
    this.updateDusk(dt);
    this.updateEconomy(dt);
    this.updateScenario(dt);
    // Campfire crackle fades in as the player comes within earshot.
    if (this.player) {
      const d = this.player.group.position.distanceTo(this.worldManager.campfirePosition);
      this.audioSystem.setCampfireLevel(Math.max(0, 1 - d / 14));
      const pp = this.player.group.position;
      // Nearest water centreline wins: the village creek counts beside the
      // main river, so paddling banks and the bridge pool both sound wet.
      const riverX = this.worldManager.terrain.riverCenterAt(pp.z);
      const creekX = this.worldManager.terrain.creekCenterAt(pp.z);
      const nearestWaterX = Math.abs(pp.x - creekX) < Math.abs(pp.x - riverX) ? creekX : riverX;
      this.audioSystem.setListenerContext(pp.x, pp.z, nearestWaterX);
    }

    // Read villager blockers once per tick; both the player and the NPC pass
    // below use the same list.
    const npcBodies = this.npcs.map((npc) => npc.collisionBody);

    if (this.player && this.movement && this.playerController) {
      this.syncPlayerVisibility();
      if (this.boating && this.boat) {
        // The canoe owns the avatar while afloat: the rig just rides along.
        this.player.group.position.copy(this.boat.seatPosition());
        this.player.setFacing(this.boat.headingYaw);
        this.player.setAnimState('sit');
        this.player.update(dt, 0);
        this.playerController.followOnly(dt);
        this.stats.update(dt, { running: false, swimming: false, sitting: true });
        this.wasAirborne = false;
      } else {
        const frame = this.playerController.update(dt, {
          menuMode: this.isMenuMode,
          blockers: npcBodies,
        });
        // Light breathy lift when a jump launches (walking/standing only).
        if (!this.isMenuMode && frame.airborne && !this.wasAirborne) {
          this.audioSystem.playJump();
          const jp = this.player.group.position;
          this.worldManager.emitFx(frame.swimming ? 'splash' : 'dust', jp.x, jp.y + 0.05, jp.z, 0.65);
        }
        this.wasAirborne = frame.airborne;
        if (this.isMenuMode) {
          this.player.setAnimState('sit');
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
        // Footsteps by stride, not by timer: distance walked picks the cadence,
        // the ground underfoot picks the voice. Landing gets its own thud + puff.
        if (!this.isMenuMode && !this.movement.isSitting) {
          if (this.movement.justLanded) {
            this.audioSystem.playThud();
            const lp = this.player.group.position;
            this.worldManager.emitFx(frame.swimming ? 'splash' : 'dust', lp.x, lp.y + 0.06, lp.z, 1);
            if (frame.swimming) this.worldManager.addWaterRipple(lp.x, lp.z, 0.8);
          }
          if (frame.speed > 0.4 && !frame.airborne) {
            this.stepAccum += frame.speed * dt;
            const stride = frame.swimming ? 1.3 : frame.speed > 4.2 ? 2.6 : 1.9;
            if (this.stepAccum >= stride) {
              this.stepAccum = 0;
              const p = this.player.group.position;
              const surface = frame.swimming
                ? 'water'
                : this.worldManager.terrain.roadWeightAt(p.x, p.z) < 0.85 ? 'path' : 'grass';
              this.audioSystem.playFootstep(surface);
              if (surface === 'water') {
                this.worldManager.addWaterRipple(p.x, p.z, 0.45);
                this.worldManager.emitFx('splash', p.x, p.y + 0.12, p.z, 0.55);
              } else if (frame.speed > 4.0) {
                this.worldManager.emitFx('dust', p.x, p.y + 0.04, p.z, 0.6);
              }
            }
          }
        }
        // Subtle speed-driven FOV breathing within 45–50°.
        this.camera.setSpeedBoost(this.isMenuMode ? 0 : Math.max(0, (frame.speed - 3.0) / 3.0));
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

    // Mirror family milestones into the world (spouse re-homes, children
    // appear) — checked once a second, changed only on actual transitions.
    if (!this.isMenuMode) {
      this.familySyncTimer += dt;
      if (this.familySyncTimer >= 1) {
        this.familySyncTimer = 0;
        this.syncFamilyFigures();
      }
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
    const blockers = this.npcBlockers;
    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i]!;
      npc.setWorldTime(this.world.time);
      blockers.length = 0;
      for (let j = 0; j < npcBodies.length; j++) if (j !== i) blockers.push(npcBodies[j]!);
      if (playerBody) blockers.push(playerBody);
      npc.update(dt, this.movement ?? undefined, blockers, this.player?.group.position);
    }

    // Companion cat: follows the player over the same terrain sampler.
    this.cat?.update(dt, this.player?.group.position, (x, z) => this.worldManager.heightAt(x, z));
    if (this.cat) this.interactions?.setPosition('cat', this.cat.group.position);

    // The canoe responds to live WASD/stick/gamepad paddling, bounded cleanly inside the river.
    if (this.boat) {
      let throttle = 0;
      let steer = 0;
      if (this.boating && this.movement) {
        const inp = this.movement.getRawInput();
        throttle = -inp.z; // W (-1) paddles forward
        steer = -inp.x;    // A/D turns left/right around heading
        this.camera.setSpeedBoost(Math.min(1, Math.abs(this.boat.currentSpeed) / 3.8) * 0.65);
      }
      const boatX = this.boat.group.position.x;
      const boatZ = this.boat.group.position.z;
      const woke = this.boat.update(
        dt,
        this.elapsedTime,
        this.waterField.surfaceY(boatX, boatZ),
        throttle,
        steer,
        {
          riverCenterAt: (z) => this.worldManager.terrain.riverCenterAt(z),
          halfWidth: this.worldManager.terrain.opts.riverHalfWidth,
          minZ: -68,
          maxZ: 68,
        },
      );
      if (woke) {
        this.worldManager.addWaterRipple(this.boat.group.position.x, this.boat.group.position.z, 0.72);
        this.worldManager.emitFx('splash', this.boat.group.position.x, this.boat.group.position.y + 0.08, this.boat.group.position.z, 0.6);
        this.audioSystem.playPaddle();
        if (this.paddledDay !== this.world.day) {
          this.paddledDay = this.world.day;
          this.director.recordActivity('paddled');
        }
      }
      // Keep the disembark anchor on the hull: it used to freeze at the
      // boarding point, trapping the player once the canoe drifted away.
      this.interactions?.setPosition('canoe', this.boat.group.position);
    }

    // Campfire flame/smoke animation.
    this.campfire?.update(dt, this.elapsedTime);
    // Retarget the pooled point lights to the lanterns/fires nearest the camera.
    this.lightPool.update(dt, this.camera.camera.position);

    // Audio responds to time, weather and season (seasonal pentatonic motif).
    this.audioSystem.update(dt, this.timeSystem.phase, this.weatherSystem.current, this.world.season);

    // Auto-save every 15s (spec §17) while playing. In the menu the avatar is
    // seated on the bench, so saving there would overwrite the journey.
    if (!this.isMenuMode) {
      this.lastSaveTime += dt;
      if (this.lastSaveTime >= 15) {
        this.lastSaveTime = 0;
        this.saveNow();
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
      mapMarkers: this.buildMapMarkers(),
      time: this.world.time,
      day: this.world.day,
      season: this.world.season,
      weather: this.world.weather,
      cameraMode: this.camera.cameraMode,
      fps: this.fps,
      drawCalls: this.renderer.instance.info.render.calls,
      basin: this.basinSnapshot(),
    };
  }

  private basinSnapshot(): { key: string; name: string; culture: string; epithet: string; climate: string } {
    const info: BasinInfo = this.basinSystem.currentBasin;
    const culture = CULTURES[info.culture];
    return {
      key: info.key,
      name: info.name,
      culture: culture.name,
      epithet: culture.epithet,
      climate: CLIMATES[info.climate],
    };
  }

  private buildMapMarkers(): MapMarker[] {
    const markers: MapMarker[] = STATIC_MAP_MARKERS.map((marker) => ({ ...marker }));
    const player = this.player?.group.position ?? { x: this.playerState.position[0], z: this.playerState.position[2] };
    markers.push({
      id: 'player',
      kind: 'player',
      label: 'You are here',
      x: player.x,
      z: player.z,
      rotation: this.playerState.rotation,
    });
    for (const npc of this.npcs) {
      markers.push({
        id: `npc-${npc.name}`,
        kind: 'npc',
        label: npc.name,
        x: npc.group.position.x,
        z: npc.group.position.z,
      });
    }
    if (this.cat) {
      markers.push({
        id: 'cat',
        kind: 'cat',
        label: 'Cat',
        x: this.cat.group.position.x,
        z: this.cat.group.position.z,
      });
    }
    if (this.boat) {
      markers.push({
        id: 'canoe',
        kind: 'boat',
        label: 'Backwater canoe',
        x: this.boat.group.position.x,
        z: this.boat.group.position.z,
        rotation: this.boat.headingYaw,
      });
    }
    return markers;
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
    const cam = this.camera.camera;
    const ox = cam.position.x;
    const oy = cam.position.y;
    cam.position.x += this.shakeOffset.x;
    cam.position.y += this.shakeOffset.y;
    if (this.composer) this.composer.render();
    else this.renderer.instance.render(this.sceneManager.scene, cam);
    cam.position.x = ox;
    cam.position.y = oy;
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
      case 'setFov':
        this.camera.setFov(cmd.fov);
        this.settings.camera.fov = cmd.fov;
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
        // MSAA samples and FXAA live on the composer, so the preset change
        // needs a fresh chain rather than just a renderer flag.
        this.buildComposer();
        this.worldManager.setWaterReflection(preset.quality === 'high', 256);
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
        if (!this.inputContext.locked && !this.playRuntime.focus) this.movement?.requestJump();
        break;
      case 'interact':
        if (!this.inputContext.locked && !this.playRuntime.focus) this.interactions?.interact();
        break;
      case 'setInputContext':
        if (cmd.active) this.inputContext.push(cmd.owner);
        else this.inputContext.pop(cmd.owner);
        // The DOM layer owns focus here; the movement listener must stand
        // down too, not just the bridge commands that check `locked`.
        this.movement?.setInputSuppressed(this.inputContext.locked || this.manuallyPaused);
        break;
      case 'playAction': {
        const payload = cmd.payload as { id?: unknown; x?: unknown; z?: unknown } | undefined;
        if (cmd.action === 'kurosawa.toggle') {
          this.kurosawaEnabled = !this.kurosawaEnabled;
          this.kurosawaPass?.setEnabled(this.kurosawaEnabled);
          this.playRuntime.toast(this.kurosawaEnabled ? 'Kurosawa mode on' : 'Kurosawa mode off', 'info');
          break;
        }
        if (cmd.action === 'photo.toggle') {
          const active = this.photoMode.toggle();
          this.playRuntime.toast(active ? 'Photo mode (time frozen)' : 'Photo mode closed', 'info');
          break;
        }
        if (cmd.action === 'photo.filter') {
          const filter = this.photoMode.cycleFilter();
          this.kurosawaEnabled = filter === 'kurosawa';
          this.kurosawaPass?.setEnabled(this.kurosawaEnabled);
          this.playRuntime.toast(`Filter: ${filter}`, 'info');
          break;
        }
        if (cmd.action === 'wind.target') {
          if (typeof payload?.x === 'number' && typeof payload?.z === 'number') {
            this.guidingWind.setTarget(payload.x, payload.z);
          } else {
            this.guidingWind.clearTarget();
          }
          break;
        }
        if (cmd.action === 'setpiece.interact' && typeof payload?.id === 'string' && this.player) {
          const spCtx = {
            playerX: this.player.group.position.x,
            playerZ: this.player.group.position.z,
            time: this.elapsedTime,
            hasItem: (id: string) => (this.inventory?.count(id) ?? 0) > 0,
            consumeItem: (id: string, n = 1) => this.inventory?.remove(id, n) ?? false,
            grantReward: (id: string, n = 1) => {
              this.inventory?.add(id, n);
            },
          };
          const map: Record<string, { interact: (c: typeof spCtx) => { ok: boolean; message: string } }> = {
            'fox-den': this.foxDen,
            'hot-spring': this.hotSpring,
            'bamboo-strike': this.bambooStrike,
            'haiku-spot': this.haikuSpot,
            'hillside-shrine': this.shrineSetPiece,
          };
          const target = map[payload.id];
          if (target) {
            const res = target.interact(spCtx);
            this.playRuntime.toast(res.message, res.ok ? 'info' : 'warn');
          }
          break;
        }
        if (cmd.action === 'life.choose' && typeof payload?.id === 'string' && this.aspirations.choose(payload.id)) {
          this.emitLifeLedger();
          break;
        }
        if (cmd.action === 'life.release' && typeof payload?.id === 'string' && this.aspirations.release(payload.id)) {
          this.emitLifeLedger();
          break;
        }
        if (cmd.action === 'work.open') {
          this.emitWorkOrders();
          break;
        }
        if (cmd.action === 'work.place') {
          const p = cmd.payload as { projectId?: string; workerId?: string; compensation?: string } | undefined;
          const yaw = this.playerState.rotation;
          const x = this.playerState.position[0] + Math.sin(yaw) * 5;
          const z = this.playerState.position[2] + Math.cos(yaw) * 5;
          const order = this.workOrders.place(
            p?.projectId ?? '',
            x,
            z,
            p?.workerId ?? '',
            (p?.compensation ?? 'shells') as CompensationInput,
            { shells: this.workOrders.shells },
          );
          if (order) {
            this.deltaStore.record(this.basinSystem.currentBasin.key, {
              id: `order:${order.id}`,
              kind: 'structure',
              x,
              z,
              data: { projectId: order.projectId, workerId: order.workerId },
            });
            this.worldManager.emitFx('soil', x, this.worldManager.heightAt(x, z) + 0.2, z, 0.9);
            this.playRuntime.toast('A worker sets out to wake a new structure.', 'success');
          } else {
            this.playRuntime.toast('That order cannot be placed here just now.', 'warn');
          }
          this.emitWorkOrders();
          break;
        }
        if (cmd.action === 'scenario.skip') {
          this.scenarioDirector.skipTutorial();
          this.tutorialMarker.clear();
          this.emitScenario();
          break;
        }
        if (cmd.action === 'work.cancel') {
          const refund = this.workOrders.cancel(String(payload?.id ?? ''), { shells: this.workOrders.shells });
          this.playRuntime.toast(refund > 0 ? `Order withdrawn — ${Math.round(refund)} shells returned.` : 'Order withdrawn.', 'info');
          this.emitWorkOrders();
          break;
        }
        if (this.playRuntime.handleAction(cmd.action, cmd.payload)) {
          if (cmd.action === 'cooking.cook') {
            this.director.recordActivity('cooked');
            this.worldManager.emitFx('ember', this.worldManager.campfirePosition.x, this.worldManager.campfirePosition.y + 1.4, this.worldManager.campfirePosition.z, 0.9);
          } else if (cmd.action === 'cooking.share') {
            this.director.recordActivity('shared');
          } else if (cmd.action === 'farming.harvest') {
            this.director.recordActivity('harvested');
          }
          this.bridge.send({ type: 'playState', state: this.playRuntime.state() });
        }
        break;
      }
      case 'setPaused':
        this.manuallyPaused = cmd.paused;
        this.movement?.setInputSuppressed(cmd.paused || this.inputContext.locked);
        if (cmd.paused) {
          // The loop stops here, so an armed jump would never integrate and
          // would fire on the next resume. Drop it instead.
          this.movement?.cancelJump();
          this.movement?.setVirtualInput(0, 0, false);
          this.loop.stop();
        } else if (this.running && !this.suspendedByPage) this.loop.start();
        break;
      case 'setCalmMode':
        this.settings.calmMode = cmd.value;
        this.survival.setCalmMode(cmd.value);
        this.thinning.setCalmMode(cmd.value);
        this.combat.setCalmMode(cmd.value);
        if (cmd.value) this.playRuntime.toast('Calm Mode: the valley keeps its quiet.', 'success');
        break;
      case 'setReducedMotion':
        this.settings.reducedMotion = cmd.value;
        this.campfire?.setReducedMotion(cmd.value);
        this.weatherSystem.setReducedMotion(cmd.value);
        this.worldManager.setReducedMotion(cmd.value);
        this.camera.setReducedMotion(cmd.value);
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
        // Route through the system (not just world.weather): the tick mirrors
        // system state back every frame, so a world-only write was a no-op.
        this.weatherSystem.setWeather(cmd.weather as WorldState['weather']);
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
        // A cooked dish is eaten, not just described: route it through the
        // hearth's eat command so Use restores stamina/health like the panel.
        if (recipeById(cmd.id)) {
          this.playRuntime.handleAction('cooking.eat', cmd.id);
          this.bridge.send({ type: 'playState', state: this.playRuntime.state() });
        } else if (cmd.id === 'book' || cmd.id === 'scroll') {
          // Reading is not consuming: the diary and scroll stay in the pack.
          if (this.inventory.has(cmd.id)) {
            this.bridge.send({
              type: 'dialogue', speaker: 'You',
              text: cmd.id === 'book'
                ? 'Your diary: "Day one. The valley is quieter than I remembered, and kinder."'
                : 'The scroll hums an old folk melody about a river that remembers every traveller.',
            });
          }
        } else {
          const text = this.inventory.use(cmd.id);
          if (text) {
            // Eating does what the flavour text says: food restores you.
            const fx = FOOD_RESTORE[cmd.id];
            if (fx) {
              this.stats.restore(fx[0]);
              this.stats.heal(fx[1]);
            }
            this.bridge.send({ type: 'dialogue', speaker: 'You', text });
          }
        }
        this.bridge.send({ type: 'inventory', items: this.inventory.list() });
        break;
      }
      case 'dropItem':
        if (this.inventory.remove(cmd.id)) {
          this.bridge.send({ type: 'inventory', items: this.inventory.list() });
          this.bridge.send({ type: 'dialogue', speaker: 'You', text: `You leave the ${ITEM_DEFS[cmd.id]?.name ?? 'item'} behind.` });
        }
        break;
      case 'saveState':
        this.saveNow();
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
    this.githubWorld.spawnNext(villageCenter);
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

  /** Persist the current journey. Used by the 15 s autosave, the explicit
   * save command, and unload/hide so closing the tab loses nothing. */
  private saveNow(): void {
    if (this.isMenuMode || this.disposed) return;
    void gameStateRepo
      .save(
        this.playerState,
        this.world,
        this.inventory.serialize(),
        this.friendships.serialize(),
        [...this.discoveredLandmarks],
        this.playRuntime.serialize(),
      )
      .catch(() => {});
    this.deltaStore.setData(HOME_CELL, 'life-ledger', 'note', {
      aspirations: this.aspirations.serialize(),
      melody: this.melody.serialize(),
      survival: this.survival.serialize(),
      thinning: this.thinning.serialize(),
      workOrders: this.workOrders.serialize(),
      scenario: this.scenarioDirector.serialize(),
    });
    void this.deltaStore.flush().catch(() => {});
  }

  private onPageSave = (): void => {
    this.saveNow();
  };

  private suspendForPage(): void {
    if (!this.running || this.suspendedByPage) return;
    this.suspendedByPage = true;
    this.saveNow();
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
    window.removeEventListener('pagehide', this.onPageSave);
    window.removeEventListener('keydown', this.onInteractKey);
    window.removeEventListener('keydown', this.onSurveyKeyDown);
    window.removeEventListener('keyup', this.onSurveyKeyUp);
    window.removeEventListener('keydown', this.onGiftKey);
    window.removeEventListener('keydown', this.onCombatKey);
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
    void this.deltaStore.flush().catch(() => {});
    this.basinSystem.dispose();
    this.threatVisuals.dispose();
    this.constructionVisuals.dispose();
    this.screenShake.reset();
    this.combatFx.dispose();
    this.fireflies.dispose();
    this.campfireFire.dispose();
    this.petalRain?.dispose();
    this.setPieceMarkers?.dispose();
    this.tutorialMarker.dispose();
    this.surgeFx.dispose();
    this.combatAI.dispose();
    this.animations.dispose();
    this.inputContext.clear();
    this.context = null;
    this.boat?.dispose();
    this.boat = null;
    for (const npc of this.npcs) npc.dispose();
    this.npcs.length = 0;
    this.familyFigures.clear();
    this.weatherSystem.dispose();
    this.audioSystem.dispose();
    this.githubWorld.dispose();
    this.worldManager.dispose();
    this.lightPool.dispose();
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
