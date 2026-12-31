import * as THREE from 'three';
import { Account, isApp, type State } from './core/account';
import { Assets, foliageMaterial } from './core/assets';
import { Input, type Act } from './core/input';
import { Pipeline } from './core/pipeline';
import { changeQuality, guardLoad, isTouch, loadSurvived, pickQuality } from './core/quality';
import { DynamicResolution } from './core/resolution';
import { Character } from './player/character';
import { OrbitCamera } from './player/camera';
import { Player } from './player/player';
import { Voice } from './player/voice';
import { Spells, type RGB } from './fx/spells';
import { Inventory, loot, ITEMS, MATERIALS, type Item } from './game/inventory';
import { haul, LASTING, PACE, Workshop } from './game/craft';
import { Journey, PETS, QUESTS, RIDES, type Deed } from './game/journey';
import { Actor } from './heroes/actor';
import { elf } from './heroes/elf';
import { Guests } from './heroes/guest';
import { inosuke } from './heroes/inosuke';
import { phoenix } from './heroes/phoenix';
import { Stage, type Kit } from './heroes/kit';
import { Party } from './net/party';
import { PartyPanel } from './ui/party';
import { accountForm } from './ui/account';
import { Menu } from './ui/menu';
import { Bag } from './ui/bag';
import { Craft } from './ui/craft';
import { image } from './ui/icons';
import { Hotbar } from './ui/hotbar';
import { CHANGE, Lobby } from './ui/lobby';
import { Blossoms } from './world/blossoms';
import { G, installGlobals } from './shaders/globals';
import { Hud } from './ui/hud';
import { backdrop } from './world/backdrop';
import { Cave } from './world/cave';
import { Colliders, type Round } from './world/colliders';
import { Effects } from './world/effects';
import { Grass } from './world/grass';
import { Litter } from './world/litter';
import { Heightfield } from './world/heightfield';
import { Landmarks } from './world/landmarks';
import { LampPool } from './world/lights';
import { Qingyun, raisePeak } from './world/qingyun';
import { Forest } from './world/scatter';
import { DayCycle } from './world/sky';
import { Companions } from './world/companions';
import { Studio } from './world/studio';
import { stones } from './world/stones';
import { loadSurfaces } from './world/surfaces';
import { Terrain } from './world/terrain';
import { Water } from './world/water';
import { Ambience } from './world/ambience';
import { Soundscape } from './core/audio';
import { isInstalled, isIOS, keepOffline } from './core/ios';

const KITS: Kit[] = [elf, inosuke, phoenix], place = (id?: string) => KITS.findIndex((k) => k.id === id);
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const canvas = $<HTMLCanvasElement>('#view'), intro = $('#intro'), status = $('#status'), bar = $('#bar i'), enter = $<HTMLButtonElement>('#enter');
const params = new URLSearchParams(location.search);
const only = isIOS ? 'ios' : /Android/.test(navigator.userAgent) ? 'android' : '';
if (isInstalled || isApp) { $('#download-open').remove(); $('#get').remove(); }
else {
  if (only) document.querySelectorAll(`#downloads [data-os]:not([data-os=${only}])`).forEach((a) => a.remove());
  document.querySelector<HTMLElement>('#ios')?.addEventListener('click', () => $<HTMLDialogElement>('#ios-help').showModal());
}

document.querySelector<HTMLElement>('#download-open')?.addEventListener('click', () => $<HTMLDialogElement>('#get').showModal());
$('#licences').onclick = () => $<HTMLDialogElement>('#credits').showModal();

async function boot() {
  intro.classList.add('loading');
  const lowered = guardLoad(), q = pickQuality();
  document.querySelectorAll<HTMLInputElement>('[name=quality]').forEach((r) => { r.checked = r.value === q.tier; r.onchange = () => changeQuality(r.value); });
  const account = new Account(), opened = account.open();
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
    const [heroes] = await Promise.all([Promise.all(KITS.map((k) => Character.load(assets, k.id))), marks.build()]);
    status.textContent = 'Growing the forest…';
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
    // lights must reach both passes
    scene.traverse((o) => { if (o instanceof THREE.Light) o.layers.enableAll(); });

    const input = new Input(canvas), player = new Player(colliders, hf.half - 18), orbit = new OrbitCamera(camera, colliders), hud = new Hud(hf);
    const floor = (x: number, z: number) => hf.height(x, z);
    const spells = new Spells(scene, pipe, q.tier !== 'low'), blossoms = new Blossoms(scene, hf, marks.blocked), items = new Inventory(), journey = new Journey(), menu = new Menu(journey, items), shop = new Workshop(items, journey), craft = new Craft(shop, items), friends = new Companions(scene, assets, floor), bag = new Bag(items), hotbar = new Hotbar(items), lobby = new Lobby(KITS, account), studio = await Studio.build(assets, KITS), stage = new Stage(spells, sound, (k) => orbit.shake(k));
    const voices = await Promise.all(KITS.map((k) => (k.talk ? Voice.load(assets.heroBase(k.id), sound) : undefined)));
    const actors = KITS.map((k, i) => new Actor(k, heroes[i], player, stage, scene, peak.sage, voices[i]));
    /** `picked`: only looked at in the lobby */
    let hero = Math.max(0, place(params.get('char') ?? '')), picked = hero, rate = 1, armed = true, warned = 0;
    const offer = () => lobby.draw(picked, place(account.hero), journey.stats);
    const show = (greet = false) => { picked = hero; studio.show(hero, greet); offer(); heroes.forEach((h, i) => (i === hero ? scene.add(h.root) : scene.remove(h.root))); const { kit } = actors[hero]; input.skills(kit.arts); input.menu([...kit.emotes.map((e, i): [string, Act] => [e.label, i]), ...(kit.talk ? [['Talk', 'chat'] as [string, Act]] : [])]); };
    show();
    day.hours = Number(params.get('t') ?? 9.2);
    const fast = () => (rate = rate === 1 ? 40 : 1);
    input.onFast = hud.onFast = fast;
    input.onAct = (a) => { const me = actors[hero]; if (a === 'hit') { me.attack(); did('strike'); } else if (typeof a === 'string' && a.startsWith('art')) { if (me.art(Number(a.slice(3)))) did('art'); } else if (a === 'chat') me.chat(day.hours); else if (typeof a === 'number') me.express(a); };
    hud.onZone = (n) => { actors[hero].enter(n); did(`visit ${n}`); };
    let riding: '' | 'ground' | 'air' = '', wet = false, pet = true, rode = 0, beat = 0;
    const mount = (how: 'ground' | 'air') => {
      riding = riding === how ? '' : how; rode = 0; sound.chime(!!riding); input.press('t-mount', riding === 'ground'); input.press('t-fly', riding === 'air');
      spells.mark('bloom', player.p.clone().setY(player.p.y + 0.1), { size: 1.8, life: 0.7, color: [0.4, 1, 0.8] });
    };
    /** the mount under the hero; on the ground the water mount takes over where it gets deep */
    const ride = () => { const { x, y, z } = player.p, top = hf.water(x, z); wet = top > y && top - hf.height(x, z) > (wet ? 0.9 : 1.35); return riding && journey.ride(riding === 'air' ? 'air' : wet ? 'water' : 'land'); };
    input.onMount = () => mount('ground'); input.onFly = () => mount('air');
    input.onPet = () => { pet = !pet; input.press('t-pet', pet); hud.say(`${PETS[journey.pet].name} is ${pet ? 'with you' : 'resting'}`); };
    const owner = { p: player.p, yaw: 0, speed: 0, ride: '' as string, pet: '' as string };
    /** hoofbeats on land, a bow wave in the water */
    const trot = (dt: number) => {
      if (riding !== 'ground' || (beat += player.travel * dt) < 2.4) return;
      beat = 0; stage.yaw = player.yaw; stage.feet.copy(player.p);
      if (wet) { stage.mark('ripple', [0, player.depth + 0.03, 0.4], { size: 2.6, life: 1.5, color: [0.28, 0.36, 0.38] }); stage.burst('drop', [0, player.depth, 0.9], { n: 9, size: 0.04, life: 0.6, color: [0.8, 0.9, 0.95], speed: 2.8, up: 1.1, gravity: -9, spread: 0.5 }); }
      else if (player.p.y - hf.height(player.p.x, player.p.z) < 0.5) { sound.knock(0, 0.22); stage.burst('dust', [0, 0.1, -0.5], { n: 3, size: 0.35, life: 0.7, color: [0.62, 0.57, 0.46], speed: 1.2, up: 0.4 }); }
    };
    input.press('t-pet', true);
    /** strikes bring wood, stone and ore; a tree or rock gives five times and then rests */
    const spent = new Map<Round, { n: number; back: number }>();
    let blow = 0;
    for (const a of actors) a.onStrike = () => { blow = 0.24; };
    const harvest = () => {
      const o = colliders.within(player.p, player.yaw, owner.ride ? 2.6 : 1.5); if (!o?.of) return;
      const s = spent.get(o) ?? { n: 0, back: 0 }, tree = o.of === 'tree', color: RGB = tree ? [0.62, 0.42, 0.24] : [1, 0.8, 0.5]; spent.set(o, s);
      if (time < s.back) { hud.gain('spent', '', 'Nothing left here for now', 0); return; }
      if (++s.n >= 5) { s.n = 0; s.back = time + 150; }
      const d = Math.max(0.3, Math.hypot(o.x - player.p.x, o.z - player.p.z) - o.r); stage.yaw = Math.atan2(o.x - player.p.x, o.z - player.p.z); stage.feet.copy(player.p);
      sound.knock(0, tree ? 0.7 : 1); stage.burst(tree ? 'petal' : 'spark', [0, 1.1, d], { n: 12, size: tree ? 0.05 : 0.03, life: tree ? 1 : 0.5, color, speed: tree ? 2.4 : 5, up: 1, gravity: tree ? -4 : -9 }); stage.burst('dust', [0, 0.9, d], { n: 4, size: 0.4, life: 0.8, color: [0.6, 0.55, 0.46], speed: 0.8, up: 0.4 });
      for (const [m, n] of haul(o.of, shop.tiers, Math.random)) { items.add(m, n); hud.gain(m, image(m, 'size-7'), MATERIALS[m].name, n); }
      journey.learn(shop.exp(1)); did('harvest');
    };
    craft.onMade = (r) => { sound.knock(0, 0.8); sound.chime(); did('craft'); if (r.gear) refresh(); };
    input.onCraft = () => craft.toggle(); $('#craft-open').onclick = () => { if (input.enabled) craft.toggle(); };
    const did = (deed: Deed, n?: number) => { for (const q of journey.did(deed, n)) { sound.chime(); hud.say(`Quest complete: ${q.name}`); } };
    const refresh = () => {
      const { stats } = journey;
      hud.player(account.name, stats, journey.progress, QUESTS.filter((q) => journey.ready(q)).length); bag.show({ equip: [...(account.profile?.equip ?? []), ...shop.worn], stats }); menu.draw(); craft.draw(); actors.forEach((a) => a.shine(SHINE[shop.tiers.sword])); offer(); studio.pet = journey.pet;
    };
    journey.onChange = refresh; refresh();
    journey.onLevel = (lv) => { hud.say(`Level ${lv}`); spells.mark('pillar', player.p.clone(), { size: 5, life: 1.6, color: [1, 0.8, 0.35] }); };
    menu.onClaim = (q) => { if (q.item) items.add(...q.item); sound.chime(); };
    menu.onBuy = () => sound.chime();
    menu.onGuide = (n) => hud.guideTo(n);
    menu.places = () => { const all = Object.values(hud.places); return [all.filter(Boolean).length, all.length]; };
    input.onMenu = (v) => menu.toggle(v);
    for (const v of ['quest', 'shop', 'info'] as const) $(`#${v}-open`).onclick = () => { if (input.enabled) menu.toggle(v); };
    hud.dots = blossoms.spots;
    const pause = (open: boolean) => { input.enabled = !open; if (open) document.exitPointerLock?.(); else input.lock(); };
    const party = new Party({
      ask: (r) => account.meet(r), ice: () => account.ice, facing: () => orbit.yaw, sound,
      pose: () => ({ x: player.p.x, y: player.p.y, z: player.p.z, yaw: player.yaw, speed: player.travel, vy: player.motion.vy, grounded: player.motion.grounded, swimming: player.motion.swimming, hero: KITS[hero].id, move: heroes[hero].move ?? '', moveTime: heroes[hero].moveTime, ride: owner.ride, pet: owner.pet }),
    }), guests = new Guests(scene, assets, KITS, spells, floor), company = new PartyPanel(party, account, () => player.p);
    company.onGo = ({ pose }) => { if (pose) void hud.flash(() => { player.place(pose.x + 1.6, pose.z + 1.6, pose.yaw, pose.y + 0.3); orbit.yaw = pose.yaw + Math.PI; orbit.snap(player.eye); }); };
    party.onNotice = (text) => hud.say(text);
    hud.onMap = menu.onToggle = craft.onToggle = bag.onToggle = company.onToggle = pause;
    input.onParty = () => company.toggle();
    input.onVoice = () => void company.toggleVoice();
    input.onMap = () => hud.toggleMap();
    input.onBag = hotbar.onBag = () => bag.toggle();
    bag.onChange = () => { hotbar.draw(); menu.draw(); craft.draw(); };
    hotbar.onPick = (i) => { if (bag.open) bag.pick(i); else if (input.enabled) bag.use(i); };
    /** one account, one hero */
    const bind = (i: number) => { hero = i; account.choose(KITS[i].id); show(true); void account.save(snapshot()); };
    lobby.onPick = (i) => { picked = i; studio.show(i, true); offer(); };
    lobby.onChange = () => { if (picked !== hero && journey.pay(CHANGE)) { sound.chime(); bind(picked); } };
    const settings = $<HTMLDialogElement>('#settings'), sounds = $('#sound');
    $('#settings-open').onclick = () => { settings.showModal(); if (!lobby.open) pause(true); };
    settings.onclose = () => { if (!lobby.open) pause(false); };
    sounds.onclick = () => { const off = sound.toggle(); sounds.textContent = off ? 'Off' : 'On'; sounds.setAttribute('aria-pressed', String(!off)); };
    let grip: number | undefined; // drag the hero around
    for (const e of [canvas, bag.stage]) { e.addEventListener('pointerdown', (p) => { if (lobby.open || bag.open) { grip = p.clientX; e.setPointerCapture(p.pointerId); } }); e.addEventListener('pointermove', (p) => { if (grip !== undefined) { studio.turn += (p.clientX - grip) * 0.012; grip = p.clientX; } }); for (const n of ['pointerup', 'pointercancel']) e.addEventListener(n, () => (grip = undefined)); }
    input.onMute = () => { sounds.click(); hud.say(sound.muted ? 'Sound off' : 'Sound on'); };
    const spawn = hf.layout.spawn, start = () => { player.place(spawn[0], spawn[1], hf.layout.spawnYaw + Math.PI); orbit.yaw = hf.layout.spawnYaw; orbit.snap(player.eye); };
    start();

    const buffs: { item: Item; name: string; left: number; haste: number; spring: number }[] = [];
    const buff = (item: Item, name: string, left: number, haste: number, spring: number) => { const old = buffs.findIndex((b) => b.name === name); if (old >= 0) buffs.splice(old, 1); buffs.push({ item, name, left: left * (1 + LASTING * shop.tiers.ring), haste, spring }); };
    const use: Record<Item, () => void> = {
      blossom: () => buff('blossom', 'Swift', 20, 1.3, 1), pill: () => buff('pill', 'Swift', 45, 1.6, 1), feather: () => buff('feather', 'Feather', 60, 1, Math.SQRT2),
      firework: () => { stage.yaw = orbit.yaw + Math.PI; fireworks(stage); did('firework'); }, scroll: () => void hud.flash(() => { start(); armed = true; hud.say('Sky Lake'); }),
    };
    bag.onUse = (i) => { stage.yaw = player.yaw; stage.feet.copy(player.p); sound.chime(); const color = tint(ITEMS[i].color); stage.mark('pillar', [0, 0, 0], { size: 4, life: 1, color }); stage.mark('bloom', [0, 0, 0], { size: 1.8, life: 1.2, color }); use[i](); };
    const carry = (dt: number) => {
      for (let i = buffs.length - 1; i >= 0; i--) {
        const b = buffs[i];
        if ((b.left -= dt) <= 0) { buffs.splice(i, 1); sound.chime(false); }
        else if (Math.random() < dt * 9) stage.burst('glow', [0, 0.5, 0], { n: 1, size: 0.05, life: 1, color: tint(ITEMS[b.item].color), speed: 0.3, up: 2, spread: 0.45, gravity: 0.5 });
      }
      player.haste = buffs.reduce((k, b) => k * b.haste, 1 + PACE * shop.tiers.boots); player.spring = buffs.reduce((k, b) => k * b.spring, 1); hud.buffs(buffs);
      const got = blossoms.gather(time, player.p, pet ? PETS[journey.pet].reach : undefined);
      if (!got) return;
      const item = loot(Math.random()); items.add(item); journey.learn(shop.exp(5)); sound.chime(); hud.say(`+1 ${ITEMS[item].name}`); did('gather');
      spells.burst('petal', got.clone().setY(got.y + 0.5), { n: 14, size: 0.06, life: 1.5, color: PINK, speed: 1.8, up: 1.2, gravity: -0.8 }); spells.mark('flash', got.clone().setY(got.y + 0.55), { size: 0.8, life: 0.4, color: PINK });
    };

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
      actors[hero].portal();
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
      owner.ride = ride(); player.mount = owner.ride ? RIDES[owner.ride as keyof typeof RIDES] : undefined;
      player.update(dt, input, orbit.yaw);
      if (riding && (rode += player.travel * dt) > 10) { did('ride', rode); rode = 0; }
      for (const a of actors) a.update(dt, Math.hypot(input.move.x, input.move.y) > 0.1, orbit.yaw, day.hours);
      carry(dt); if (blow > 0 && (blow -= dt) <= 0) harvest();
      spells.update(dt);
      player.apply(heroes[hero]);
      owner.yaw = player.yaw; owner.speed = player.travel; owner.pet = pet ? journey.pet : ''; friends.update(dt, owner);
      friends.carry(heroes[hero], owner); trot(dt);
      const saddle = owner.ride ? Math.max(0, heroes[hero].root.position.y - player.p.y) : 0, ease = 1 - Math.exp(-dt * 6);
      player.saddle += (saddle - player.saddle) * ease; orbit.extra += ((owner.ride ? 1.6 : 0) - orbit.extra) * ease;
      heroes[hero].update(dt, player.motion);
      guests.update(dt, party.mates, player.p); hud.mates = [...guests.all.values()];
      if (input.enabled) checkPortals();
      if (player.atBorder && time > warned) { warned = time + 12; hud.say('This road leads on to the next region of the continent'); actors[hero].border(); }
      if (input.held) actors[hero].hold();
      const shot = player.mount ? undefined : actors[hero].shot(), rad = Math.PI / 180; orbit.film = shot && { yaw: player.yaw + shot[1] * rad, dist: shot[2], pitch: -shot[3] * rad };
      if (!free) orbit.update(dt, input, player.eye, player.travel);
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
      company.label(guests, camera);
      hud.update(player.p.x, player.p.z, player.yaw, orbit.yaw, day.label, day.hours, rate > 1);
    };
    /** the world, or the stage behind the lobby and the bag */
    const draw = (dt: number) => {
      const spot = lobby.open ? undefined : bag.open && bag.stage.getBoundingClientRect();
      if (spot === false) { world(dt); pipe.render(scene, camera); return; }
      studio.update(dt, innerWidth, innerHeight, spot); pipe.exposure = 1; pipe.render(studio.scene, studio.camera);
    };
    const caveK = (p: THREE.Vector3) => { const k = G.uCave.value; return 1 - THREE.MathUtils.smoothstep(Math.hypot(p.x - k.x, p.y - k.y, p.z - k.z), k.w * 0.5, k.w); };

    const rateText = document.createElement('span'); rateText.id = 'fps'; rateText.className = 'pointer-events-none fixed right-(--r) bottom-[calc(var(--lift)+2px)] text-xs tabular-nums drop-shadow-[0_1px_2px_rgb(0_0_0/.9)] idle:invisible'; document.body.append(rateText);
    let entered = false, free = false, last = 0, acc = 0, frames = 0;
    const resolution = isTouch ? new DynamicResolution(Math.min(1, 0.75 / q.pixelRatio), 32, 50) : new DynamicResolution(0.55, 42, 57);
    const adapt = (fps: number) => { if (resolution.update(fps)) { pipe.scale = resolution.scale; resize(); } };
    const debug = $('#debug'); debug.hidden = !params.has('debug');
    const frame = (now: number) => {
      const real = (now - last) / 1000, dt = Math.min(0.1, real); last = now;
      if (entered) for (let left = dt; left > 1e-5; left -= 1 / 30) step(Math.min(left, 1 / 30));
      if (entered) company.seek();
      if (input.enabled) account.tick(dt, snapshot);
      renderer.info.autoReset = false; renderer.info.reset();
      draw(dt);
      acc += Math.min(1, real); frames++;
      if (acc > 0.5) { rateText.textContent = `FPS ${Math.round(frames / acc)}`; if (!params.has('fixed')) adapt(frames / acc); if (!debug.hidden) debug.textContent = `${(frames / acc).toFixed(0)} fps  ${q.tier}  ${canvas.width}x${canvas.height}\n${(renderer.info.render.triangles / 1e6).toFixed(2)}M tri  ${renderer.info.render.calls} draw\n${player.p.x.toFixed(1)} ${player.p.y.toFixed(1)} ${player.p.z.toFixed(1)}\n${forest.count} trees`; acc = frames = 0; }
    };
    /** Look at every place once behind the loading screen, so that shaders, textures and meshes are ready before the player gets there. */
    const warmUp = async () => {
      status.textContent = 'Preparing the scenery…';
      const [x, z] = hf.layout.spawn, stops = [[x, hf.height(x, z), z], ...hf.layout.portals.map(([, px, py, pz]) => [px, py, pz])];
      free = true; pipe.setSize(64, 36);
      const fov = camera.fov; camera.fov = 110; camera.updateProjectionMatrix(); // two views see all around
      for (const [sx, sy, sz] of stops) for (let i = 0; i < 2; i++) {
        camera.position.set(sx, sy + 2.2, sz); camera.rotation.set(0, i * Math.PI, 0, 'YXZ');
        world(0); pipe.render(scene, camera);
        await new Promise((r) => setTimeout(r));
      }
      for (const spot of [undefined, new DOMRect(0, 0, 64, 36)]) for (const i of KITS.keys()) { studio.show(i); studio.update(0, 64, 36, spot); pipe.render(studio.scene, studio.camera); await new Promise((r) => setTimeout(r)); }
      studio.show(hero); free = false; camera.fov = fov; start(); step(1 / 60); resize(); world(0); pipe.render(scene, camera);
    };
    spells.prime(); friends.update(0, { ...owner, ride: journey.ride('land'), pet: journey.pet }); await Promise.all([assets.model(`companions/${journey.ride('land')}`), assets.model(`companions/${journey.pet}`)]);
    if (!params.has('test') || params.has('warm')) await warmUp();
    const snapshot = (): State => ({ x: player.p.x, y: player.p.y, z: player.p.z, yaw: player.yaw, hero: KITS[hero].id, items: items.all, journey: journey.all, maps: hud.places });
    /** continue where the account left off */
    const restore = (move: boolean) => {
      const { profile: was, unsent } = account, at = was ? was.at : unsent, { own } = account, h = place(account.hero ?? own?.hero), edge = hf.half - 20;
      if (own) { items.restore(own.items); journey.restore(own.journey); }
      journey.account(was?.stats);
      was?.unlocked.forEach((n) => hud.unlocked.add(n)); 
      if (move && h >= 0) { hero = h; show(); } else offer();
      if (move && at && Math.abs(at.x) < edge && Math.abs(at.z) < edge) { player.place(at.x, at.z, at.yaw, at.y + 0.1); orbit.yaw = at.yaw + Math.PI; orbit.snap(player.eye); }
    };
    const home = () => { void account.save(snapshot()); input.enabled = false; document.exitPointerLock?.(); lobby.show(true); };
    hud.onHome = home;
    const describe = accountForm(account, () => { void account.save(snapshot()); items.restore(); journey.restore(); hud.unlocked.clear(); start(); party.leave(); account.signOut(); });
    status.textContent = 'Opening your account…';
    await Promise.race([opened, new Promise((r) => setTimeout(r, 12000))]);
    restore(true); describe(); company.draw();
    account.onChange = () => { restore(!document.body.classList.contains('playing')); describe(); if (account.name === undefined) party.leave(); company.draw(); };
    addEventListener('visibilitychange', () => { if (document.hidden && document.body.classList.contains('playing')) void account.save(snapshot()); });
    lobby.onStart = () => {
      const own = place(account.hero);
      if (own >= 0 && picked !== own) { lobby.ask(picked, own); return; }
      if (own < 0) bind(picked);
      lobby.show(false); input.enabled = true; canvas.focus(); input.lock(); sound.start();
      const voice = voices[hero]; if (voice && !voice.ready) void voice.start().then(() => actors[hero].greet(day.hours));
      entered = true;
    };
    if (params.has('test')) {
      // deterministic hooks for the automated checks in tools/check
      Object.assign(window, { game: { bind, shop, craft, journey, menu, mount, friends, studio, pipe, lobby, hotbar, home, party, guests, company, player, account, snapshot, actors, heroes, elf: heroes[0], items, bag, buffs, blossoms, spells, orbit, camera, day, input, hf, scene, renderer, hud, colliders, forest, teleport, step, setFree: (v: boolean) => (free = v), render: (dt = 0.016) => { renderer.info.reset(); draw(dt); }, stats: () => ({ tri: renderer.info.render.triangles, calls: renderer.info.render.calls, programs: renderer.info.programs?.length }) } });
      intro.classList.add('away'); lobby.show(false); input.enabled = true;
      renderer.info.autoReset = false;
      document.title = 'ready';
      return;
    }
    last = performance.now();
    renderer.setAnimationLoop(frame);
    setTimeout(loadSurvived, 20000);

    intro.classList.remove('loading');
    const hint = $('#hint');
    hint.textContent = isTouch ? 'Drag on the left to walk, on the right to look around.' : 'Click to capture the mouse, Esc to release it.';
    if (lowered) hint.textContent = `Graphics were set to Low because the device ran out of memory. ${hint.textContent}`;
    intro.classList.add('away'); lobby.show(true); enter.hidden = false; enter.focus();
    void keepOffline().catch(() => undefined);
  } catch (e) {
    console.error(e);
    const list = assets.missing.map((m) => `public/assets/${m.replace(/^.*assets\//, '')}`);
    status.textContent = list.length ? `Assets not found: ${[...new Set(list)].join(', ')}. See the README.` : `Could not load: ${(e as Error).message}`;
  }
}
/** light of a sword by tier; without a metal one the hero's own */
const SHINE: (RGB | undefined)[] = [undefined, undefined, [0.6, 0.72, 0.9], [0.95, 0.97, 1], [1, 0.72, 0.2], [0.25, 0.95, 1]];
const PINK = [1, 0.45, 0.68] as const;
const tint = (hex: string) => new THREE.Color(hex).toArray() as [number, number, number];
/** three phoenix bursts in the sky ahead */
const fireworks = (s: Stage) => ([[-13, 17, 44, 0], [12, 20, 47, 0.6], [0, 24, 45, 1.25]] as const).forEach(([x, y, z, wait], i) => {
  const color = ([[1, 0.42, 0.1], [1, 0.75, 0.3], [0.3, 1, 0.7]] as const)[i];
  s.burst('spark', [0, 1.5, 0.5], { n: 10, size: 0.05, life: 0.8, color, speed: 0.6, push: [x * 1.8, y * 1.8, z * 1.8], drag: 1, delay: wait });
  s.mark('flash', [x, y, z], { size: 13, life: 0.9, color, delay: wait + 0.8 });
  s.burst('spark', [x, y, z], { n: 70, size: 0.13, life: 2.2, color, speed: 15, up: 1, gravity: -4, drag: 1.4, delay: wait + 0.8 });
  s.burst('glow', [x, y, z], { n: 40, size: 0.4, life: 2.8, color, speed: 9, up: 1, gravity: -2, drag: 1.2, delay: wait + 0.85 });
});
const _f = new THREE.Vector3(), _g = new THREE.Vector3();
void boot();
