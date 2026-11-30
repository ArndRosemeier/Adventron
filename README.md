# Adventron

A fantasy roleplaying game in the browser (TypeScript, three.js) set in a small, bounded land whose people live their own lives in it. The player is one adventurer among them and is treated like any other.

Design: [docs/design/adventron-plan.md](docs/design/adventron-plan.md) · Build order: [docs/design/implementation-plan.md](docs/design/implementation-plan.md)

Rules for contributors (human or AI): [CLAUDE.md](CLAUDE.md).

Adventron is built on the land, rules and monsters of [MasterWorld](https://github.com/ArndRosemeier/MasterWorld), with none of its people: they are built anew.

## Play it

In the browser: https://arndrosemeier.github.io/Adventron/ (built from `main` on every push; a WebGPU or WebGL 2 browser on a desktop).

Phase 0: the land and a goblin camp a short walk from where you start. Nobody else lives there yet.

## Run it

```sh
git clone --recurse-submodules https://github.com/ArndRosemeier/Adventron
cd Adventron
npm install
npm run packs      # the Actors packs (hero, foes, animals) into public/packs
npm run dev        # http://localhost:5200
```

## Controls

WASD moves the hero; A and D turn (and strafe while the right mouse button is held), Q and E strafe, R autoruns, Shift walks, Space jumps. Hold the right mouse button to look around, the left one to orbit the camera. Tab picks a foe, 1 to 0 use the action bar, G searches. F flies a free camera. Ctrl+Shift+F12 opens the debug menu. Escape opens the settings.

The version (bottom right) goes up by 0.001 with every commit on main; "What's new" lists each version's change.

URL parameters: `seed=` (world seed), `gl` (force WebGL 2), `hud` (frame time and shader line), `fly`, `pos=x,z`, `hour=`, `weather=`, `title=0` (straight into the land).

## License

MIT.
