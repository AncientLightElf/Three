import * as THREE from 'three';
import { Assets, foliageMaterial } from './core/assets';
import { Input } from './core/input';
import { Pipeline } from './core/pipeline';
import { changeQuality, guardLoad, isTouch, loadSurvived, pickQuality } from './core/quality';
import { DynamicResolution } from './core/resolution';
import { Character } from './player/character';
import { OrbitCamera } from './player/camera';
import { EMOTES, Persona, type Emote } from './player/persona';
import { Player } from './player/player';
import { Voice } from './player/voice';
import { G, installGlobals } from './shaders/globals';
import { Hud } from './ui/hud';
import { backdrop } from './world/backdrop';
import { Cave } from './world/cave';
import { Colliders } from './world/colliders';
import { Effects } from './world/effects';
import { Grass } from './world/grass';
import { Litter } from './world/litter';
import { Heightfield } from './world/heightfield';
import { Landmarks } from './world/landmarks';
import { LampPool } from './world/lights';
import { Qingyun, raisePeak } from './world/qingyun';
import { Forest } from './world/scatter';
import { DayCycle } from './world/sky';
import { stones } from './world/stones';
import { loadSurfaces } from './world/surfaces';
import { Terrain } from './world/terrain';
import { Water } from './world/water';
import { Ambience } from './world/ambience';
import { Soundscape } from './core/audio';
import { isInstalled, isIOS, keepOffline } from './core/ios';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const canvas = $<HTMLCanvasElement>('#view'), intro = $('#intro'), status = $('#status'), bar = $('#bar i'), enter = $<HTMLButtonElement>('#enter');
const params = new URLSearchParams(location.search);
const only = isIOS ? 'ios' : /Android/.test(navigator.userAgent) ? 'android' : '';
if (isInstalled || navigator.userAgent.includes('ImmortalRealmApp')) $('#downloads').remove();
else {
  if (only) document.querySelectorAll(`#downloads [data-os]:not([data-os=${only}])`).forEach((a) => a.remove());
  document.querySelector<HTMLElement>('#ios')?.addEventListener('click', () => $<HTMLDialogElement>('#ios-help').showModal());
}

async function boot() {
  intro.classList.add('loading');
  const lowered = guardLoad(), q = pickQuality(), graphics = $<HTMLSelectElement>('#graphics select');
  graphics.value = q.tier;
  graphics.onchange = () => changeQuality(graphics.value);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  const assets = new Assets(q.anisotropy, (f) => (bar.style.width = `${f * 100}%`));

  try {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(56, 1, 0.22, 9000);
    scene.fog = new THREE.Fog(0xffffff, 1, 2); // only switches USE_FOG on; the shading lives in globals.ts
    const hf = await Heightfield.load(assets.terrainBase);
    installGlobals(hf);
    const pipe = new Pipeline(renderer, q);
    const [surf, atlas, cliff] = await Promise.all([loadSurfaces(assets.textureBase, assets.image, q.tier === 'low' ? 512 : 1024, q.anisotropy), assets.foliageAtlas(), assets.cliff(), assets.loadMaterials()]), leaf = foliageMaterial(atlas, q.msaa > 0);
    const colliders = new Colliders(hf), marks = new Landmarks(scene, hf, assets, colliders, leaf), plan = await raisePeak(hf, marks);
    const terrain = new Terrain(hf, surf, q.lod, cliff, q.cliffDetail);
    scene.add(terrain.group);
    backdrop(scene, hf, surf);
    const [elf, inosuke] = await Promise.all([Character.load(assets, 'elf'), Character.load(assets, 'inosuke'), marks.build()]);
    status.textContent = 'Menumbuhkan hutan…';
    await new Promise((r) => setTimeout(r));
    const cave = new Cave(scene, hf, surf, assets, colliders), forest = new Forest(scene, hf, q, marks.blocked);
    await forest.build(assets, atlas, leaf, colliders, renderer);
    if (params.has('showcase')) await (await import('./world/showcase')).showcase(scene, hf, assets, surf, leaf, colliders, q.lod);
    const updateStones = await stones(scene, hf, assets, surf, leaf, colliders, marks, q);
    const grass = new Grass(scene, hf, surf, atlas, q), litter = new Litter(scene, hf, q.litter), day = new DayCycle(renderer, scene, hf.layout, q.shadowRadius, q.shadowSize), water = new Water(scene, hf, pipe, q.ssr);
    const peak = await Qingyun.build(scene, plan, assets, surf, leaf, colliders, marks, water, pipe, q);
    const fx = new Effects(scene, hf, pipe, marks, q.tier !== 'low'), lamps = new LampPool(scene, [...marks.lamps, ...cave.lamps], q.tier === 'low' ? 2 : 4);
    new Ambience(scene, hf, q.tier !== 'low');
    const sound = new Soundscape(hf);
    let voice: Voice | undefined;
    // lights must reach both passes
    scene.traverse((o) => { if (o instanceof THREE.Light) o.layers.enableAll(); });

    const input = new Input(canvas), player = new Player(colliders, hf.half - 18), orbit = new OrbitCamera(camera, colliders), hud = new Hud(hf);
    const persona = new Persona(elf, player, await Voice.load(assets.voiceBase, sound).then((v) => (voice = v)), sound, scene, peak.sage);
    const heroes = [elf, inosuke];
    let hero = params.get('char') === 'inosuke' ? 1 : 0, rate = 1, armed = true, warned = 0;
    const show = () => { heroes.forEach((h, i) => (i === hero ? scene.add(h.root) : scene.remove(h.root))); document.body.classList.toggle('no-staff', !persona.active); };
    show();
    day.hours = Number(params.get('t') ?? 9.2);
    const fast = () => (rate = rate === 1 ? 40 : 1);
    input.onFast = hud.onFast = fast;
    input.onAct = (a) => { if (hud.menuOpen) return; if (a === 'hit') persona.attack(); else if (a === 'form') persona.form(); else if (a === 'chat') persona.chat(day.hours); else if (a in EMOTES) persona.express(a as Emote); };
    hud.onZone = (n) => persona.enter(n);
    input.onMap = () => hud.toggleMap();
    input.onMute = () => hud.say(sound.toggle() ? 'Suara mati' : 'Suara hidup');
    const spawn = hf.layout.spawn, start = () => { player.place(spawn[0], spawn[1], hf.layout.spawnYaw + Math.PI); orbit.yaw = hf.layout.spawnYaw; orbit.snap(player.eye); };
    start();

    const teleport = (i: number) => hud.flash(() => {
      const [name, x, y, z] = hf.layout.portals[i];
      player.place(x, z + 4.6, 0, Math.max(y + 0.4, hf.height(x, z + 4.6))); orbit.yaw = Math.PI; orbit.pitch = -0.1; orbit.snap(player.eye);
      armed = false; hud.say(name); input.enabled = true; input.lock();
    });
    const checkPortals = () => {
      const i = hf.layout.portals.findIndex(([, x, y, z]) => Math.abs(player.p.x - x) < 2 && Math.abs(player.p.z - z) < 0.9 && Math.abs(player.p.y - y) < 3);
      if (i < 0) { if (!hf.layout.portals.some(([, x, , z]) => Math.hypot(player.p.x - x, player.p.z - z) < 3)) armed = true; return; }
      if (!armed || hud.menuOpen) return;
      armed = false; input.enabled = false; document.exitPointerLock?.();
      persona.portal();
      hud.openPortal(i, (to) => void teleport(to), () => { input.enabled = true; input.lock(); });
    };

    const resize = () => { pipe.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
    addEventListener('resize', resize);
    resize();

    let time = 0;
    const step = (dt: number) => {
      time += dt;
      G.uTime.value = time;
      input.update();
      if (input.takeSwap()) { hero = 1 - hero; show(); }
      player.update(dt, input, orbit.yaw);
      persona.update(dt, Math.hypot(input.move.x, input.move.y) > 0.1, orbit.yaw, day.hours);
      player.apply(heroes[hero]);
      heroes[hero].update(dt, player.motion);
      if (input.enabled) checkPortals();
      if (player.atBorder && time > warned) { warned = time + 12; hud.say('Jalan ini berlanjut ke wilayah benua berikutnya'); if (persona.active) persona.border(); }
      if (!free) orbit.update(dt, input, player.eye, player.motion.speed);
    };
    const world = (dt: number) => {
      const c = camera.position;
      camera.updateMatrixWorld();
      G.uPlayer.value.copy(player.p);
      day.update(dt, _f.copy(player.p).addScaledVector(camera.getWorldDirection(_g).setY(0), q.shadowRadius * 0.45), rate);
      day.dome.position.copy(c);
      terrain.update(c); forest.update(camera); grass.update(c); litter.update(c); updateStones(c); marks.update(time, c, q.lod); peak.update(time, camera); fx.update(time, dt); lamps.update(dt, time, free ? c : player.p);
      water.update(camera, scene.environment, scene.environmentIntensity);
      scene.environmentIntensity *= 1 + 1.2 * peak.presence; // open sky on every side
      sound.update(dt, player.p, orbit.yaw, day.hours, time, player.motion);
      pipe.exposure = day.exposure * (1 + 0.55 * caveK(c)) * (1 + 0.12 * peak.presence);
      hud.update(player.p.x, player.p.z, player.yaw, orbit.yaw, day.label, day.hours, rate > 1);
    };
    const caveK = (p: THREE.Vector3) => { const k = G.uCave.value; return 1 - THREE.MathUtils.smoothstep(Math.hypot(p.x - k.x, p.y - k.y, p.z - k.z), k.w * 0.5, k.w); };

    let free = false, last = 0, acc = 0, frames = 0;
    const resolution = isTouch ? new DynamicResolution(Math.min(1, 0.75 / q.pixelRatio), 32, 50) : new DynamicResolution(0.55, 42, 57);
    const adapt = (fps: number) => { if (resolution.update(fps)) { pipe.scale = resolution.scale; resize(); } };
    const debug = $('#debug'); debug.hidden = !params.has('debug');
    const frame = (now: number) => {
      const real = (now - last) / 1000, dt = Math.min(0.1, real); last = now;
      for (let left = dt; left > 1e-5; left -= 1 / 30) step(Math.min(left, 1 / 30));
      world(dt);
      renderer.info.autoReset = false; renderer.info.reset();
      pipe.render(scene, camera);
      acc += Math.min(1, real); frames++;
      if (acc > 0.5) { if (!params.has('fixed')) adapt(frames / acc); if (!debug.hidden) debug.textContent = `${(frames / acc).toFixed(0)} fps  ${q.tier}  ${canvas.width}x${canvas.height}\n${(renderer.info.render.triangles / 1e6).toFixed(2)}M tri  ${renderer.info.render.calls} draw\n${player.p.x.toFixed(1)} ${player.p.y.toFixed(1)} ${player.p.z.toFixed(1)}\n${forest.count} pohon`; acc = frames = 0; }
    };
    /** Look at every place once behind the loading screen, so that shaders, textures and meshes are ready before the player gets there. */
    const warmUp = async () => {
      status.textContent = 'Menyiapkan pemandangan…';
      const [x, z] = hf.layout.spawn, stops = [[x, hf.height(x, z), z], ...hf.layout.portals.map(([, px, py, pz]) => [px, py, pz])];
      free = true; pipe.setSize(64, 36);
      const fov = camera.fov; camera.fov = 110; camera.updateProjectionMatrix(); // two views see all around
      for (const [sx, sy, sz] of stops) for (let i = 0; i < 2; i++) {
        camera.position.set(sx, sy + 2.2, sz); camera.rotation.set(0, i * Math.PI, 0, 'YXZ');
        world(0); pipe.render(scene, camera);
        await new Promise((r) => setTimeout(r));
      }
      free = false; camera.fov = fov; start(); step(1 / 60); resize(); world(0); pipe.render(scene, camera);
    };
    if (!params.has('test') || params.has('warm')) await warmUp();
    if (params.has('test')) {
      // deterministic hooks for the automated checks in tools/check
      Object.assign(window, { game: { player, persona, elf, orbit, camera, day, input, hf, scene, renderer, hud, colliders, forest, teleport, step, setFree: (v: boolean) => (free = v), render: (dt = 0.016) => { world(dt); renderer.info.reset(); pipe.render(scene, camera); }, stats: () => ({ tri: renderer.info.render.triangles, calls: renderer.info.render.calls, programs: renderer.info.programs?.length }) } });
      intro.classList.add('hidden'); document.body.classList.add('playing'); input.enabled = true;
      renderer.info.autoReset = false;
      document.title = 'ready';
      return;
    }
    last = performance.now();
    renderer.setAnimationLoop(frame);
    setTimeout(loadSurvived, 20000);

    intro.classList.remove('loading');
    status.textContent = isTouch ? 'Geser sisi kiri untuk berjalan, sisi kanan untuk melihat.' : 'Klik untuk mengunci mouse. Esc untuk melepas.';
    if (lowered) status.textContent = 'Grafis diturunkan ke Ringan karena perangkat kehabisan memori. ' + status.textContent;
    enter.hidden = false; enter.focus();
    void keepOffline().catch(() => undefined);
    enter.onclick = () => { intro.classList.add('hidden'); document.body.classList.add('playing'); input.enabled = true; canvas.focus(); input.lock(); sound.start(); void voice?.start().then(() => persona.greet(day.hours)); };
  } catch (e) {
    console.error(e);
    const list = assets.missing.map((m) => `public/assets/${m.replace(/^.*assets\//, '')}`);
    status.textContent = list.length ? `Aset tidak ditemukan: ${[...new Set(list)].join(', ')}. Lihat README bagian Aset.` : `Gagal memuat: ${(e as Error).message}`;
  }
}
const _f = new THREE.Vector3(), _g = new THREE.Vector3();
void boot();
