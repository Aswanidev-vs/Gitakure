import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CombatFx } from '@/game/rendering/CombatFx';

describe('CombatFx', () => {
  it('creates group', () => {
    const fx = new CombatFx();
    expect(fx.group).toBeInstanceOf(THREE.Group);
    expect(fx.group.children.length).toBe(12);
    fx.dispose();
  });

  it('spawns hit spark and updates', () => {
    const fx = new CombatFx();
    expect(fx.spawnHitSpark(0, 0, 0)).toBe(true);
    expect(fx.activeSparks).toBe(1);
    fx.update(0.1, 0.1);
    fx.update(0.4, 0.5);
    expect(fx.activeSparks).toBe(0);
    fx.dispose();
  });

  it('pools hit sparks at 12', () => {
    const fx = new CombatFx();
    for (let i = 0; i < 12; i++) expect(fx.spawnHitSpark(i, 0, 0)).toBe(true);
    expect(fx.spawnHitSpark(0, 0, 0)).toBe(false);
    fx.dispose();
  });

  it('spawns telegraph and expands', () => {
    const fx = new CombatFx();
    expect(fx.spawnTelegraph(0, 0, 2, 0.5)).toBe(true);
    expect(fx.activeTelegraphs).toBe(1);
    fx.update(0.25, 0.25);
    fx.update(0.5, 0.75);
    expect(fx.activeTelegraphs).toBe(0);
    fx.dispose();
  });

  it('pools telegraphs at 6', () => {
    const fx = new CombatFx();
    for (let i = 0; i < 6; i++) expect(fx.spawnTelegraph(i, 0, 1, 0.5)).toBe(true);
    expect(fx.spawnTelegraph(0, 0, 1, 0.5)).toBe(false);
    fx.dispose();
  });

  it('spawns stagger flash', () => {
    const fx = new CombatFx();
    expect(fx.spawnStaggerFlash(0, 0, 0)).toBe(true);
    expect(fx.activeFlashes).toBe(1);
    fx.update(0.25, 0.25);
    expect(fx.activeFlashes).toBe(0);
    fx.dispose();
  });

  it('dispose clears group', () => {
    const fx = new CombatFx();
    fx.spawnHitSpark(0, 0, 0);
    fx.dispose();
    expect(fx.group.children.length).toBe(0);
  });
});
