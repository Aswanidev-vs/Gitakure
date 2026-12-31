export type PhotoFilterId = 'none' | 'kurosawa' | 'warm' | 'cool' | 'vintage' | 'dream';

export const PHOTO_FILTERS: readonly PhotoFilterId[] = [
  'none',
  'kurosawa',
  'warm',
  'cool',
  'vintage',
  'dream',
] as const;

export interface CameraOrbitState {
  yaw: number;
  pitch: number;
  distance: number;
}

export interface PhotoModeState {
  active: boolean;
  frozen: boolean;
  filterId: PhotoFilterId;
  dofEnabled: boolean;
  focusDistance: number;
  aperture: number;
  uiHidden: boolean;
  cameraOrbit: CameraOrbitState;
  timeOfDayOverride: number | null;
}

export interface PhotoModePreferences {
  filterId: PhotoFilterId;
  dofEnabled: boolean;
  focusDistance: number;
  aperture: number;
  cameraOrbit: CameraOrbitState;
  timeOfDayOverride: number | null;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export class PhotoModeController {
  active = false;
  frozen = false;
  filterId: PhotoFilterId = 'none';
  dofEnabled = false;
  focusDistance = 10;
  aperture = 5.6;
  uiHidden = false;
  cameraOrbit: CameraOrbitState = { yaw: 0, pitch: 0, distance: 8 };
  timeOfDayOverride: number | null = null;

  constructor(initial?: Partial<PhotoModeState> | null) {
    if (initial && typeof initial === 'object') {
      if (typeof initial.active === 'boolean') this.active = initial.active;
      if (typeof initial.frozen === 'boolean') this.frozen = initial.frozen;
      if (typeof initial.uiHidden === 'boolean') this.uiHidden = initial.uiHidden;
      if (typeof initial.filterId === 'string') this.setFilter(initial.filterId);
      if (typeof initial.dofEnabled === 'boolean') this.dofEnabled = initial.dofEnabled;
      if (isFiniteNumber(initial.focusDistance)) this.focusDistance = clamp(initial.focusDistance, 1, 60);
      if (isFiniteNumber(initial.aperture)) this.aperture = clamp(initial.aperture, 0.5, 16);
      if (initial.cameraOrbit && typeof initial.cameraOrbit === 'object') {
        this.setOrbit(initial.cameraOrbit as Partial<CameraOrbitState>);
      }
      if (initial.timeOfDayOverride === null) {
        this.timeOfDayOverride = null;
      } else if (isFiniteNumber(initial.timeOfDayOverride)) {
        this.timeOfDayOverride = clamp(initial.timeOfDayOverride, 0, 1);
      }
    }
  }

  enter(): void {
    this.active = true;
    this.frozen = true;
    this.uiHidden = false;
  }

  exit(): void {
    this.active = false;
    this.frozen = false;
    this.uiHidden = false;
  }

  toggle(): boolean {
    if (this.active) this.exit();
    else this.enter();
    return this.active;
  }

  setFilter(id: unknown): void {
    if (typeof id !== 'string') return;
    if ((PHOTO_FILTERS as readonly string[]).includes(id)) {
      this.filterId = id as PhotoFilterId;
    }
  }

  cycleFilter(): PhotoFilterId {
    const idx = PHOTO_FILTERS.indexOf(this.filterId);
    const next = PHOTO_FILTERS[(idx + 1) % PHOTO_FILTERS.length] as PhotoFilterId;
    this.filterId = next;
    return next;
  }

  setDof(partial: unknown): void {
    if (!partial || typeof partial !== 'object') return;
    const d = partial as Record<string, unknown>;

    if (typeof d.dofEnabled === 'boolean') this.dofEnabled = d.dofEnabled;
    if (typeof d.enabled === 'boolean') this.dofEnabled = d.enabled;

    const focusCandidate = d.focusDistance ?? d.focus;
    if (isFiniteNumber(focusCandidate)) {
      this.focusDistance = clamp(focusCandidate, 1, 60);
    }

    const apertureCandidate = d.aperture ?? d.fStop ?? d.fstop ?? d.f_stop;
    if (isFiniteNumber(apertureCandidate)) {
      this.aperture = clamp(apertureCandidate, 0.5, 16);
    }
  }

  setOrbit(partial: unknown): void {
    if (!partial || typeof partial !== 'object') return;
    const d = partial as Record<string, unknown>;

    if (isFiniteNumber(d.yaw)) this.cameraOrbit.yaw = d.yaw;
    if (isFiniteNumber(d.pitch)) this.cameraOrbit.pitch = clamp(d.pitch, -1.2, 1.2);
    const distCandidate = d.distance ?? d.zoom;
    if (isFiniteNumber(distCandidate)) {
      this.cameraOrbit.distance = clamp(distCandidate, 2, 30);
    }
  }

  setTimeOverride(t: unknown): void {
    if (t === null) {
      this.timeOfDayOverride = null;
      return;
    }
    if (isFiniteNumber(t)) {
      this.timeOfDayOverride = clamp(t, 0, 1);
    }
  }

  snapshot(): PhotoModeState {
    return {
      active: this.active,
      frozen: this.frozen,
      filterId: this.filterId,
      dofEnabled: this.dofEnabled,
      focusDistance: this.focusDistance,
      aperture: this.aperture,
      uiHidden: this.uiHidden,
      cameraOrbit: {
        yaw: this.cameraOrbit.yaw,
        pitch: this.cameraOrbit.pitch,
        distance: this.cameraOrbit.distance,
      },
      timeOfDayOverride: this.timeOfDayOverride,
    };
  }

  serialize(): PhotoModePreferences {
    return {
      filterId: this.filterId,
      dofEnabled: this.dofEnabled,
      focusDistance: this.focusDistance,
      aperture: this.aperture,
      cameraOrbit: {
        yaw: this.cameraOrbit.yaw,
        pitch: this.cameraOrbit.pitch,
        distance: this.cameraOrbit.distance,
      },
      timeOfDayOverride: this.timeOfDayOverride,
    };
  }

  load(saved: unknown): void {
    if (!saved || typeof saved !== 'object') return;
    const d = saved as Record<string, unknown>;

    // Filter
    const filterCandidate = d.filterId ?? d.filter ?? d.filterID;
    if (typeof filterCandidate === 'string') this.setFilter(filterCandidate);

    // DOF: support nested `dof` object or flat fields.
    const nestedDof =
      d.dof && typeof d.dof === 'object' ? (d.dof as Record<string, unknown>) : null;
    if (nestedDof) {
      this.setDof({
        dofEnabled: nestedDof.dofEnabled ?? nestedDof.enabled,
        focusDistance: nestedDof.focusDistance ?? nestedDof.focus,
        aperture: nestedDof.aperture ?? nestedDof.fStop ?? nestedDof.fstop,
      });
    }
    this.setDof(d);

    // Orbit: support nested `cameraOrbit` or `orbit`.
    const nestedOrbit =
      (d.cameraOrbit && typeof d.cameraOrbit === 'object'
        ? d.cameraOrbit
        : d.orbit && typeof d.orbit === 'object'
          ? d.orbit
          : null) as Record<string, unknown> | null;
    if (nestedOrbit) this.setOrbit(nestedOrbit);

    // Time override
    const timeCandidate = d.timeOfDayOverride ?? d.timeOverride ?? d.timeOfDay;
    if (timeCandidate === null) {
      this.timeOfDayOverride = null;
    } else if (isFiniteNumber(timeCandidate)) {
      this.setTimeOverride(timeCandidate);
    }
  }
}

export default PhotoModeController;