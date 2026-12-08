# Gitakure durable knowledge

## Discovered durable knowledge

- The authored village is the stable home region; keep outer exploration deterministic by seeding 32m wilderness chunks from world coordinates and reusing `TerrainSystem.heightAt`/`groundColorAt` for seam-free placement.
- Shared map surfaces should consume serializable `GameSnapshot.mapMarkers` and the pure `worldToMap()` projection; keep DOM overlays independent of Three.js scene objects and update them at the existing 4Hz UI cadence.
