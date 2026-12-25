// The phone. Modelled in code (no external model), lit like a product shot, rendered on a transparent canvas.
// It always stays at the origin: its place on the page comes from a shifted view, so its perspective never changes.
import {
  AdditiveBlending, BoxGeometry, CanvasTexture, CapsuleGeometry, CircleGeometry, Color, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Group,
  LinearFilter, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, NeutralToneMapping, PerspectiveCamera, PlaneGeometry,
  PMREMGenerator, PointLight, RingGeometry, Scene, ShaderMaterial, ShadowMaterial, Shape, ShapeGeometry, Texture, TorusGeometry,
  Vector2, Vector3, Vector4, VideoTexture, VSMShadowMap, WebGLRenderer,
} from 'three';

const W = 7.2, H = 15, D = .84, R = 1.18;           // body, in centimetres
const SW = 6.78, SH = 14.58, SR = .98;              // screen
const VIDEO = (SW * 16 / 9) / SH;                   // share of the screen height taken by a 9:16 video
const FOV = 24, DIST = 52;

const rounded = (w, h, r) => {
  const s = new Shape(), x = -w / 2, y = -h / 2, k = r * .45; // k under .5523 r: continuous, squircle-like corners
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.bezierCurveTo(x + w - k, y, x + w, y + k, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.bezierCurveTo(x + w, y + h - k, x + w - k, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.bezierCurveTo(x + k, y + h, x, y + h - k, x, y + h - r);
  s.lineTo(x, y + r); s.bezierCurveTo(x, y + k, x + k, y, x + r, y);
  return s;
};
const slab = (w, h, r, d, b) => {
  const g = new ExtrudeGeometry(rounded(w - 2 * b, h - 2 * b, r - b), { depth: d - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 6, curveSegments: 20 });
  g.translate(0, 0, -(d - 2 * b) / 2); return g;
};
const face = (w, h, r) => { // flat rounded face with 0..1 texture coordinates
  const g = new ShapeGeometry(rounded(w, h, r), 20), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + .5, p.getY(i) / h + .5);
  return g;
};

/* A small photo studio, only seen in the reflections */
function studio(renderer) {
  const s = new Scene(), p = new PMREMGenerator(renderer);
  s.add(new Mesh(new BoxGeometry(60, 60, 60), new MeshBasicMaterial({ color: new Color(.16, .13, .105), side: 1 })));
  const box = (w, h, x, y, z, i, c = [1, .93, .82]) => { const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(...c).multiplyScalar(i), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  box(16, 26, -23, 10, 15, 9);               // key softbox, front left
  box(3.2, 34, 24, 2, 9, 13, [1, .97, .93]); // strip, right
  box(2.4, 30, -22, 0, -16, 5);              // rim, back left
  box(20, 9, 8, 25, -6, 6);                  // top
  box(7, 26, 21, 4, -17, 2.2, [1, .86, .68]); // warm fill for the back
  box(40, 14, 0, -26, 4, .9, [1, .82, .62]); // floor bounce
  box(26, 9, 3, 9, 28, 1.7, [1, .85, .64]);  // behind the camera: wakes up the metal when the phone faces you
  const t = p.fromScene(s, .025).texture; p.dispose(); return t;
}

const SCREEN_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D aP, aV, aC, bP, bV, bC;
uniform vec4 aK, bK;              // x: 1 = photo fills the whole screen, y: video over poster, z: progress, w: photo crop width
uniform vec2 uAxis; uniform float uT, uSplit;
vec3 page(vec2 uv, sampler2D p, sampler2D v, sampler2D c, vec4 k){
  if (k.x > .5) return texture2D(p, vec2(.5 + (uv.x - .5) * k.w, uv.y)).rgb;
  if (uv.y > uSplit) return texture2D(c, vec2(uv.x, (uv.y - uSplit) / (1. - uSplit))).rgb;
  vec2 q = vec2(uv.x, uv.y / uSplit);
  vec3 pic = mix(texture2D(p, q).rgb, texture2D(v, q).rgb, k.y);
  float line = step(.994, q.y);
  return mix(pic, mix(vec3(.24,.19,.15), vec3(.945,.863,.753), step(uv.x, k.z)), line);
}
void main(){
  vec2 uv = vUv - uAxis * uT;
  bool inA = all(greaterThanEqual(uv, vec2(0.))) && all(lessThanEqual(uv, vec2(1.)));
  vec3 c = inA ? page(uv, aP, aV, aC, aK) : page(clamp(uv + uAxis, 0., 1.), bP, bV, bC, bK);
  gl_FragColor = vec4(c, 1.);     // already display colours: no conversion, no tone mapping
}`;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{lite:boolean, pages:Record<string,{poster:string,video?:string,photo?:boolean,crop?:number,brand?:string,title?:string,dur?:string}>}} o
 */
export async function createPhone(canvas, o) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.type = VSMShadowMap;
  const scene = new Scene(), camera = new PerspectiveCamera(FOV, 1, 10, 140);
  scene.environment = studio(renderer);
  const dim = k => ({ envMap: scene.environment, envMapIntensity: k, envMapRotation: scene.environmentRotation }); // reflections weaker than the room's

  /* ---- body ---- */
  const phone = new Group(); scene.add(phone);
  const Phys = o.lite ? MeshStandardMaterial : MeshPhysicalMaterial, rich = p => o.lite ? {} : p;
  const metal = new MeshStandardMaterial({ color: '#c2a98b', metalness: 1, roughness: .27 });
  const dark = new MeshStandardMaterial({ color: '#0b0908', metalness: .2, roughness: .35 });
  const back = new Phys({ color: '#3a261a', metalness: .1, roughness: .38, ...dim(.45), ...rich({ clearcoat: .4, clearcoatRoughness: .3 }) });
  const put = (parent, g, m, x, y, z, ry = 0) => { const k = new Mesh(g, m); k.position.set(x, y, z); k.rotation.y = ry; parent.add(k); return k; };
  const add = (...a) => put(phone, ...a);

  add(slab(W, H, R, D, .2), metal, 0, 0, 0).castShadow = true;
  add(face(W - .3, H - .3, R - .15), new MeshBasicMaterial({ color: '#000' }), 0, 0, D / 2 + .004);
  add(face(W - .36, H - .36, R - .18), back, 0, 0, -D / 2 - .004, Math.PI);
  for (const [x, y, h] of [[W / 2, 2.6, 2], [-W / 2, 3.6, 1.15], [-W / 2, 2.05, 1.15], [-W / 2, 5.15, .7]]) add(slab(.16, h, .07, .3, .05), metal, x, y, 0);
  for (const y of [5.9, -5.9]) for (const x of [W / 2, -W / 2]) add(new BoxGeometry(.012, .1, D - .3), dark, x, y, 0);
  for (const x of [2.2, -2.2]) add(new BoxGeometry(.1, .012, D - .3), dark, x, H / 2, 0);
  const port = add(new CapsuleGeometry(.13, .62, 4, 12), dark, 0, -H / 2, 0); port.rotation.z = Math.PI / 2; port.scale.x = .12;
  for (let i = 0; i < 5; i++) for (const s of [1, -1]) add(new CylinderGeometry(.07, .07, .02, 12), dark, s * (1.25 + i * .28), -H / 2, 0);

  /* ---- screen ---- */
  const blank = new Texture(), u = {
    aP: { value: blank }, aV: { value: blank }, aC: { value: blank }, bP: { value: blank }, bV: { value: blank }, bC: { value: blank },
    aK: { value: new Vector4() }, bK: { value: new Vector4() }, uAxis: { value: new Vector2(0, 1) }, uT: { value: 0 }, uSplit: { value: VIDEO },
  };
  add(face(SW, SH, SR), new ShaderMaterial({ uniforms: u, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: SCREEN_FRAG, toneMapped: false }), 0, 0, D / 2 + .012);
  // the glass only adds its reflections on top of the picture
  add(face(W - .3, H - .3, R - .15), new MeshStandardMaterial({ color: '#000', roughness: .06, ...dim(.07), transparent: true, blending: AdditiveBlending, depthWrite: false }), 0, 0, D / 2 + .03);
  const hole = add(new CapsuleGeometry(.2, .95, 4, 16), new MeshBasicMaterial({ color: '#000' }), 0, SH / 2 - .52, D / 2 + .016); hole.rotation.z = Math.PI / 2; hole.scale.z = .02;

  /* ---- back: camera, flash, signature ---- */
  const cam = new Group(); cam.position.set(1.55, 4.35, -D / 2); cam.rotation.y = Math.PI; phone.add(cam);
  const cadd = (...a) => put(cam, ...a);
  cadd(slab(3, 5.5, 1.5, .5, .14), new Phys({ color: '#2c1e15', metalness: .15, roughness: .3, ...dim(.55), ...rich({ clearcoat: .8, clearcoatRoughness: .2 }) }), 0, 0, .1).castShadow = true;
  const glass = new Phys({ color: '#07060c', roughness: .05, metalness: 0, ...dim(.5), ...rich({ iridescence: .35, iridescenceIOR: 1.5, iridescenceThicknessMaximum: 260 }) });
  for (const y of [1.25, -1.25]) {
    cadd(new CylinderGeometry(1.13, 1.17, .42, 64), metal, 0, y, .5).rotation.x = Math.PI / 2;
    cadd(new CircleGeometry(1.02, 64), dark, 0, y, .716);
    cadd(new TorusGeometry(.98, .035, 10, 64), metal, 0, y, .72);
    const l = cadd(new CylinderGeometry(.01, .98, .1, 64, 6), glass, 0, y, .76); l.rotation.x = Math.PI / 2;
    // the front element is a very shallow dome
    const q = l.geometry.attributes.position; for (let i = 0; i < q.count; i++) { const r = Math.hypot(q.getX(i), q.getZ(i)); q.setY(i, .11 * (1 - (r / .98) ** 2) - .05); } l.geometry.computeVertexNormals();
    for (const [r0, r1, c] of [[.74, .79, '#3a2f29'], [.5, .53, '#4a3b32'], [.27, .29, '#5d4a3d']]) cadd(new RingGeometry(r0, r1, 48), new MeshStandardMaterial({ color: c, roughness: .3, metalness: .6 }), 0, y, .765 + .1 * (1 - (r0 / .98) ** 2));
  }
  const led = new MeshStandardMaterial({ color: '#f3e6cf', emissive: '#fff3dc', emissiveIntensity: 0, roughness: .35 });
  const ledMesh = cadd(new CircleGeometry(.36, 40), led, 2.35, 1.7, .012); cadd(new TorusGeometry(.38, .035, 8, 40), metal, 2.35, 1.7, .012);
  cadd(new CircleGeometry(.07, 16), dark, 2.35, .75, .012);
  const ledLight = new PointLight('#ffe9c6', 0, 26, 1.6); ledLight.position.set(2.35, 1.7, 1.7); cam.add(ledLight);
  const star = document.createElement('canvas'); star.width = star.height = 256;
  { // a lens star, drawn once
    const g = star.getContext('2d'); g.translate(128, 128); g.globalCompositeOperation = 'lighter';
    const rad = g.createRadialGradient(0, 0, 0, 0, 0, 60); rad.addColorStop(0, 'rgba(255,248,232,1)'); rad.addColorStop(.18, 'rgba(255,236,204,.75)'); rad.addColorStop(1, 'rgba(255,220,170,0)'); g.fillStyle = rad; g.fillRect(-128, -128, 256, 256);
    for (let i = 0; i < 6; i++) {
      g.save(); g.rotate(i * Math.PI / 6 + .2); const l = i % 3 ? 74 : 126, s = g.createLinearGradient(-l, 0, l, 0);
      s.addColorStop(0, 'rgba(255,236,204,0)'); s.addColorStop(.5, 'rgba(255,246,226,.85)'); s.addColorStop(1, 'rgba(255,236,204,0)');
      g.fillStyle = s; g.beginPath(); g.moveTo(-l, 0); g.lineTo(0, -2.2); g.lineTo(l, 0); g.lineTo(0, 2.2); g.fill(); g.restore();
    }
  }
  const glare = cadd(new PlaneGeometry(15, 15), new MeshBasicMaterial({ map: new CanvasTexture(star), transparent: true, opacity: 0, blending: AdditiveBlending, depthTest: false, depthWrite: false, toneMapped: false }), 2.35, 1.7, .5); glare.visible = false;

  await Promise.all([document.fonts.load('italic 400 200px "Instrument Serif"'), document.fonts.load('600 40px "Space Grotesk"')]).catch(() => {});
  { // the name, in metal foil, where a maker would put its logo
    const c = document.createElement('canvas'); c.width = 1024; c.height = 320; const g = c.getContext('2d');
    g.fillRect(0, 0, 1024, 320); g.fillStyle = '#fff'; g.font = 'italic 400 300px "Instrument Serif"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('nomori', 512, 150);
    const t = new CanvasTexture(c); t.anisotropy = 8;
    add(new PlaneGeometry(4.6, 4.6 * 320 / 1024), new MeshStandardMaterial({ color: '#e3bd8c', metalness: 1, roughness: .24, alphaMap: t, transparent: true }), 0, -1.6, -D / 2 - .012, Math.PI);
  }

  /* ---- light and its shadow on the wall ---- */
  const sun = new DirectionalLight('#ffe3bd', 2.6); sun.position.set(-15, 17, 27); sun.castShadow = true;
  sun.shadow.mapSize.setScalar(256); sun.shadow.radius = 9; sun.shadow.blurSamples = o.lite ? 10 : 18; // a coarse map on purpose: soft, cheap shadow
  sun.shadow.bias = -.0006;
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 8, far: 70 }); scene.add(sun);
  const wall = new Mesh(new PlaneGeometry(70, 70), new ShadowMaterial({ color: '#6a3a18' })); wall.position.z = -4.2; wall.receiveShadow = true; scene.add(wall);

  /* ---- pages shown on the screen ---- */
  let frames = 0; // grows each time something on the screen changes
  const posters = {}, bars = {}, flat = t => { t.minFilter = LinearFilter; t.generateMipmaps = false; return t; };
  const poster = id => posters[id] ||= (() => { const t = flat(new Texture()), i = new Image(); i.src = o.pages[id].poster; t.ready = i.decode().then(() => { t.image = i; t.needsUpdate = true; frames++; }, () => {}); return t; })();
  const bar = id => bars[id] ||= (() => {
    const p = o.pages[id], c = document.createElement('canvas'), w = c.width = 640, h = c.height = Math.round(640 * SH / SW * (1 - VIDEO)), g = c.getContext('2d');
    g.fillStyle = '#120c08'; g.fillRect(0, 0, w, h);
    if (p.brand) { g.fillStyle = '#f8f4ed'; g.font = '600 46px "Space Grotesk"'; g.fillText(p.brand, 40, h * .68); g.fillStyle = '#c9b8a3'; g.font = '400 32px "Space Grotesk"'; g.fillText(p.title, 40, h * .87, w - 180); g.textAlign = 'right'; g.fillText(p.dur, w - 40, h * .87); }
    return flat(new CanvasTexture(c));
  })();
  const slots = [0, 1].map(() => {
    const v = document.createElement('video'); v.muted = v.loop = v.playsInline = true; v.preload = 'none';
    const tick = () => { frames++; v.requestVideoFrameCallback?.(tick); }; v.requestVideoFrameCallback?.(tick);
    return { v, t: flat(new VideoTexture(v)), id: null, k: new Vector4() };
  });
  const load = (s, id) => { if (s.id === id) return; const p = o.pages[id]; s.v.pause(); s.v.removeAttribute('src'); s.id = id; s.since = performance.now(); s.k.set(p.photo ? 1 : 0, 0, 0, p.crop || 1); };
  const bind = (n, s) => { u[n + 'P'].value = poster(s.id); u[n + 'C'].value = bar(s.id); u[n + 'V'].value = s.t; u[n + 'K'].value = s.k; };

  let size = [1, 1], turned = NaN, playing = true, [A, B] = slots;
  const pose = { x: 0, y: 0, h: 500, yaw: 0, pitch: 0, roll: 0, shadow: 1, near: 0 }, light = { x: 0, y: 0 }, tmp = new Vector3();
  const place = () => {
    const [w, h] = size; phone.rotation.set(pose.pitch, pose.yaw, pose.roll, 'YXZ'); phone.updateMatrixWorld(true);
    // `near` brings the camera closer without changing the drawn size: stronger perspective
    camera.position.z = DIST * (1 - pose.near); camera.zoom = pose.h / h * (2 * camera.position.z * Math.tan(FOV * Math.PI / 360)) / H; camera.updateMatrixWorld();
    camera.setViewOffset(w, h, w / 2 - pose.x, h / 2 - pose.y, w, h);
  };
  const px = p => { p.applyMatrix4(phone.matrixWorld).project(camera); return [(p.x + 1) / 2 * size[0], (1 - p.y) / 2 * size[1]]; };

  return {
    pose, light,
    get frames() { return frames; },
    resize(w, h, dpr) { size = [w, h]; renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.aspect = w / h; frames++; },
    /** `a` leaves while `b` arrives, t from 0 to 1, along 'x' or 'y' */
    pages(a, b, t, axis) {
      if (A.id !== a) { if (B.id === a) [A, B] = [B, A]; load(A, a); }
      if (b !== a) load(B, b); else t = 0;
      bind('a', A); if (B.id) bind('b', B);
      u.uAxis.value.set(axis === 'x' ? -1 : 0, axis === 'x' ? 0 : 1); u.uT.value = t;
      const front = t > .5 ? B : A;
      for (const s of slots) {
        const want = playing && s === front && o.pages[s.id]?.video && performance.now() - s.since > 160; // a video only passing by is never downloaded
        if (want && !s.v.src) s.v.src = o.pages[s.id].video;
        if (want && s.v.paused) s.v.play().catch(() => {}); else if (!want && !s.v.paused) s.v.pause();
      }
    },
    play(on) { playing = on; if (!on) slots.forEach(s => s.v.pause()); },
    preload(ids) { ids.forEach(poster); },
    get time() { return (u.uT.value > .5 ? B : A).v.currentTime; },
    flash(f) { led.emissiveIntensity = f * 9; ledLight.intensity = f * 260; glare.visible = f > .01; glare.material.opacity = Math.min(1, f); glare.scale.setScalar(.55 + f * .45); },
    /** where the LED, in viewport pixels, or the 9:16 video area lands */
    led() { place(); return px(ledMesh.getWorldPosition(tmp).applyMatrix4(phone.matrixWorld.clone().invert())); },
    videoRect() {
      place(); const top = -SH / 2 + SH * VIDEO, c = [[-SW / 2, -SH / 2], [SW / 2, -SH / 2], [SW / 2, top], [-SW / 2, top]].map(([x, y]) => px(tmp.set(x, y, D / 2)));
      const X = c.map(p => p[0]), Y = c.map(p => p[1]), left = Math.min(...X), t = Math.min(...Y); return { left, top: t, width: Math.max(...X) - left, height: Math.max(...Y) - t };
    },
    ready: async () => { await poster(A.id).ready; place(); await renderer.compileAsync(scene, camera); },
    render(dt) {
      for (const s of slots) if (s.id && s.v.readyState > 1 && !s.v.paused) { s.k.y = Math.min(1, s.k.y + dt * 5); s.k.z = s.v.currentTime / s.v.duration || 0; }
      place(); const turn = pose.pitch + pose.yaw * 7 + pose.roll * 13; renderer.shadowMap.needsUpdate = turn !== turned; turned = turn; // the shadow only changes when the phone turns
      wall.material.opacity = .3 * pose.shadow; wall.visible = pose.shadow > .01;
      scene.environmentRotation.set(light.y * .35, light.x * .6, 0);
      renderer.render(scene, camera);
    },
  };
}
