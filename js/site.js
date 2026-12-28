const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement, still = matchMedia('(prefers-reduced-motion: reduce)').matches, hover = matchMedia('(hover: hover) and (pointer: fine)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const damp = (a, b, k, dt) => Math.abs(b - a) < 1e-4 ? b : lerp(a, b, 1 - Math.exp(-k * dt));

/* ---------- motion values come from css/site.css, so scripts and styles share one rhythm ---------- */
const token = n => getComputedStyle(root).getPropertyValue(n).trim(), ms = n => parseFloat(token(n));
const T = { ui: ms('--t-ui'), move: ms('--t-move'), scene: ms('--t-scene'), hold: ms('--t-hold'), stagger: ms('--stagger') }, OUT = token('--ease-out'), IO = token('--ease-io');
const curve = css => { // the same cubic-bezier as in CSS, as a function
  const [a, b, c, d] = css.match(/-?[\d.]+/g).map(Number), f = (p, q, t) => 3 * p * t * (1 - t) ** 2 + 3 * q * t * t * (1 - t) + t ** 3;
  return x => { let lo = 0, hi = 1; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; f(a, c, m) < x ? lo = m : hi = m; } return x <= 0 ? 0 : x >= 1 ? 1 : f(b, d, (lo + hi) / 2); };
};
const io = curve(IO);

/* ---------- the videos, read from the page ---------- */
const cards = $$('.card'), slides = $$('.slide'), WORK = cards.map(c => ({ ...c.dataset, src: c.getAttribute('href'), poster: `img/poster/${c.dataset.id}.webp`, video: `media/preview/${c.dataset.id}.mp4` })), N = WORK.length;
const pages = Object.fromEntries(WORK.map(w => [w.id, w])); pages.next = { poster: 'img/next.webp', photo: true };
const FEED = ['vinted', 'airpods', 'samsung', 'creatine', 'klyft'];
const fill = (el, w) => { $('.now__brand', el).textContent = w.brand; $('.now__title', el).textContent = w.title; $('.now__meta', el).textContent = `${w.cat}, ${w.date}, ${w.dur}`; };

/* ---------- page geometry ---------- */
const canvas = $('#stage'), reel = $('#videos'), stage = $('#reelStage'), end = $('#end'), endStage = $('#endStage');
const slot = { hero: $('#heroSlot'), reel: $('#reelSlot'), lens: $('#lensSlot'), end: $('#endSlot') };
const live = () => root.classList.contains('live'), lite = !hover || innerWidth < 900;
let phone = null, M = {}, dpr = 1, raf = 0, last = 0, drawn = '', seen = -1, now = -1, shot = false, held = false, flashAt = -1e9, slow = 0, deckSig = '', cut = 0;
const S = { a: 0, g: 0, c: 0, x: 0, y: 0 }, mouse = { x: 0, y: 0 }, feed = { i: 0, since: 0 };
function measure() {
  if (!live()) return;
  const vh = stage.offsetHeight, top = reel.offsetTop, run = reel.offsetHeight - vh, lead = vh * .16, h = slot.hero.getBoundingClientRect();
  M = { vh, top, run, lead, step: (run - lead - vh * .3) / (N - 1), from: Math.max(0, h.top + h.height / 2 + scrollY - innerHeight * .56), endTop: end.offsetTop, endRun: end.offsetHeight - endStage.offsetHeight, ph: slot.reel.offsetHeight };
  phone?.resize(canvas.clientWidth, canvas.clientHeight, dpr); drawn = ''; kick();
}
function goTo(i, behavior = 'smooth') {
  i = clamp(i, 0, N - 1);
  if (live()) scrollTo({ top: M.top + (i ? M.lead + i * M.step : M.lead / 2), behavior });
  else slides[i].scrollIntoView({ behavior: still ? 'auto' : behavior, block: 'center', inline: 'start' });
}

/* ---------- one loop draws everything tied to the scroll; it stops when nothing moves ---------- */
const kick = () => { if (!raf && live() && !document.hidden) raf = requestAnimationFrame(frame); };
const mid = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.height]; };

function frame(t) {
  raf = 0; const dt = Math.min(.05, Math.max(.001, (t - last) / 1000)), gap = t - last; last = t;
  const y = scrollY, want = { a: clamp((y - M.from) / (M.top - M.from)), g: clamp((y - M.top - M.lead) / M.step, 0, N - 1), c: clamp((y - M.endTop) / M.endRun), x: mouse.x, y: mouse.y };
  for (const k in S) S[k] = damp(S[k], want[k], k === 'x' || k === 'y' ? 5 : 14, dt);
  const f = S.g % 1, g = S.g - f + smooth(.2, .8, f); // each video rests a moment under the phone
  const inReel = y < M.top + M.run + M.vh, inEnd = y + innerHeight > M.endTop, busy = !!$('dialog[open]');
  if (inReel) deck(g, smooth(.62, 1, S.a));
  root.classList.toggle('leaving', S.a > .2); root.classList.toggle('landed', S.a > .9);
  flash(t, want.c);
  let moving = Object.keys(S).some(k => S[k] !== want[k]);
  if (phone) {
    const p = phone.pose; let glow = 0;
    if (inReel) {
      const e = io(S.a), A = mid(slot.hero), B = mid(slot.reel), bump = Math.sin(Math.PI * e), lean = Math.sin(Math.PI * (g % 1));
      Object.assign(p, { x: lerp(A[0], B[0], e), y: lerp(A[1], B[1], e), h: lerp(A[2], B[2], e) * (1 + .14 * bump), yaw: lerp(-.42, 2 * Math.PI, e) + S.x * lerp(.2, .16, e) - lean * .2, pitch: lerp(.06, 0, e) + S.y * .1 + bump * .16, roll: lerp(.09, 0, e), near: bump * .3, shadow: lerp(1, .8, e) });
      if (Math.cos(p.yaw) < 0 || S.a > .6) { const i = Math.floor(g); phone.pages(WORK[i].id, WORK[Math.min(i + 1, N - 1)].id, g - i, 'x'); feed.i = 0; feed.since = t; }
      else { // the hero scrolls like a feed
        if (S.a > .02 || busy || held) feed.since = Math.max(feed.since, t - T.hold + 900);
        let k = clamp((t - feed.since - T.hold) / T.scene); if (k === 1) { feed.i = (feed.i + 1) % FEED.length; feed.since = t; k = 0; }
        phone.pages(FEED[feed.i], FEED[(feed.i + 1) % FEED.length], io(k), 'y');
      }
    } else if (inEnd) {
      const e = io(smooth(.44, .74, S.c)), A = mid(slot.lens), B = mid(slot.end), k = (t - flashAt) / T.scene, night = end.classList.contains('shot');
      cut = night ? 1 : damp(cut, 0, 7, dt); moving ||= !night && cut > 0; // the change of framing hides inside the flash, like an edit
      glow = shot ? (k < .07 ? 1 : clamp(1 - (k - .07) / .8) ** 2) : .22 * smooth(.12, .4, S.c); moving ||= shot && k < 1;
      Object.assign(p, { x: lerp(A[0], B[0], cut), y: lerp(A[1], B[1], cut), h: lerp(A[2], B[2], cut), yaw: lerp(Math.PI - .16 + smooth(0, .4, S.c) * .3, 2 * Math.PI + .4, e) + S.x * .2, pitch: lerp(.02, .05, e) + S.y * .1, roll: lerp(.05, -.08, e), near: lerp(.28, 0, cut), shadow: 1 - cut });
      phone.pages('next', 'next', 0, 'x');
    }
    const film = inReel && !busy && !held, sig = Object.values(p).map(v => v.toFixed(3)).join() + glow.toFixed(2) + S.x.toFixed(3);
    phone.light.x = S.x; phone.light.y = S.y; phone.flash(glow); phone.play(film);
    canvas.style.visibility = inReel || inEnd ? '' : 'hidden';
    if ((inReel || inEnd) && (sig !== drawn || phone.frames !== seen)) {
      phone.render(dt); drawn = sig; seen = phone.frames;
      // shortcut: one-way quality drop on slow machines, add a way back up if it triggers too early
      slow = gap > 24 && gap < 200 ? slow + 1 : Math.max(0, slow - 1); if (slow > 45 && dpr > 1) { dpr = Math.max(1, dpr * .75); slow = 0; phone.resize(canvas.clientWidth, canvas.clientHeight, dpr); }
    }
    moving ||= film; // the videos on the phone need the loop
  }
  if (moving) kick();
}

function deck(g, open) {
  const sig = [g.toFixed(4), open.toFixed(3), M.ph, !!phone].join(); if (sig === deckSig) return; deckSig = sig;
  const u = M.ph * (innerWidth < 700 ? .9 : 1);
  slides.forEach((s, i) => {
    const o = ((i - g + N * 1.5) % N) - N / 2, d = Math.abs(o), // a ring: the last video sits to the left of the first
      near = Math.min(d, 1), sign = Math.sign(o);
    const x = sign * (near * .53 + Math.max(0, d - 1) * .4) * u * open, z = -(near * .2 + Math.max(0, d - 1) * .2) * u - (1 - open) * u * .3;
    s.style.transform = `translate3d(${x.toFixed(1)}px,0,${z.toFixed(1)}px) rotateY(${(-sign * near * 24 * open).toFixed(2)}deg)`;
    s.style.opacity = phone && d < .3 ? 0 : clamp(3.5 - d) * smooth(0, .12, open); s.style.zIndex = 10 - Math.round(d); s.style.setProperty('--far', clamp((d - .8) * .13, 0, .4).toFixed(2));
  });
  const i = Math.round(g); if (i === now) return;
  const first = now < 0, dir = i > now ? 1 : -1, el = $('#now'); now = i;
  slides.forEach((s, k) => s.classList.toggle('is-now', k === i));
  $('#count').textContent = `${i + 1} / ${N}`; $('#prev').disabled = !i; $('#next').disabled = i === N - 1;
  fill(el, WORK[i]);
  if (!first) [...el.children].forEach((c, k) => c.animate([{ transform: `translateX(${dir * 36}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: T.move, easing: OUT, delay: k * T.stagger / 2, fill: 'backwards' }));
}

function flash(t, c) {
  if (!shot && c > .42) {
    shot = true; flashAt = t; const r = slot.lens.getBoundingClientRect(), [x, y] = phone ? phone.led() : [r.left + r.width * .6, r.top + r.height * .15], el = $('#flash');
    el.style.setProperty('--x', x + 'px'); el.style.setProperty('--y', y + 'px');
    el.animate([{ opacity: 0 }, { opacity: 1, offset: .07 }, { opacity: 1, offset: .2 }, { opacity: 0 }], T.scene);
    setTimeout(() => shot && end.classList.add('shot'), T.scene * .09); // the page changes while the light hides it
  } else if (shot && c < .36) { shot = false; end.classList.remove('shot'); }
}

/* ---------- 3D: loaded once the page is up, replaced by the still layout when it cannot run ---------- */
function goStill() { cancelAnimationFrame(raf); raf = 0; phone = null; root.classList.remove('live', 'on', 'leaving', 'landed'); end.classList.remove('shot'); slides.forEach(s => s.removeAttribute('style')); }
async function boot() {
  const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true }); if (!gl) return goStill();
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  try {
    const { createPhone } = await import('./phone.js'), p = await createPhone(canvas, { lite, pages });
    dpr = Math.min(devicePixelRatio, lite ? 1.75 : 2); p.resize(canvas.clientWidth, canvas.clientHeight, dpr);
    p.pages(FEED[0], FEED[0], 0, 'y'); await p.ready(); phone = p; feed.since = performance.now();
    canvas.addEventListener('webglcontextlost', goStill); root.classList.add('on'); kick(); p.preload([...FEED, 'next']);
  } catch (e) { console.warn('3D unavailable, still layout used', e); goStill(); }
}
if (live()) {
  matchMedia('(max-height: 520px)').addEventListener('change', e => e.matches && goStill()); // phone turned on its side: too low for the pinned scenes
  const start = () => (window.requestIdleCallback || setTimeout)(boot, { timeout: 1500 });
  document.readyState === 'complete' ? start() : addEventListener('load', start);
  addEventListener('scroll', kick, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; phone?.play(false); } else kick(); });
  if (hover) addEventListener('pointermove', e => { mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = e.clientY / innerHeight * 2 - 1; kick(); }, { passive: true });
  measure(); new ResizeObserver(measure).observe(document.body);
  end.addEventListener('focusin', () => { if (live() && !shot) $('#collab').scrollIntoView(); }); // keyboard users never land on hidden links
}

/* ---------- reel controls ---------- */
$$('.hold').forEach((b, _, all) => b.onclick = () => { held = !held; all.forEach(x => x.setAttribute('aria-pressed', held)); kick(); });
$('#prev').onclick = () => goTo(now - 1); $('#next').onclick = () => goTo(now + 1); $('#watch').onclick = slot.reel.onclick = () => play(now);
let sx = 0, sy = 0;
stage.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
stage.addEventListener('touchend', e => { const x = e.changedTouches[0].clientX - sx, y = e.changedTouches[0].clientY - sy; if (live() && Math.abs(x) > 44 && Math.abs(x) > 1.6 * Math.abs(y)) goTo(now - Math.sign(x)); }, { passive: true });
const stopPreview = c => { $('video', c)?.remove(); c.style.removeProperty('--rx'); c.style.removeProperty('--ry'); };
cards.forEach((c, i) => {
  c.addEventListener('click', e => { e.preventDefault(); if (live() && !hover && i !== now) goTo(i); else play(i); });
  c.addEventListener('focus', () => { if (live() && c.matches(':focus-visible') && i !== now) goTo(i); });
  if (!hover || still) return;
  c.addEventListener('pointerenter', () => { stopPreview(c); const v = Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, src: WORK[i].video }); v.style.opacity = 0; v.onplaying = () => v.style.opacity = 1; $('img', c).after(v); v.play().catch(() => {}); });
  c.addEventListener('pointermove', e => { const r = c.getBoundingClientRect(); c.style.setProperty('--ry', ((e.clientX - r.left) / r.width - .5) * 16 + 'deg'); c.style.setProperty('--rx', (.5 - (e.clientY - r.top) / r.height) * 12 + 'deg'); });
  c.addEventListener('pointerleave', () => stopPreview(c));
});

/* ---------- brand names: preview at the pointer, jump on click ---------- */
const peek = $('#peek'), pv = $('video', peek); let px = 0, pr = 0;
$$('#names li').forEach((li, i) => {
  li.style.setProperty('--i', i); const a = $('a', li);
  a.addEventListener('click', e => { e.preventDefault(); goTo(i); cards[i].focus({ preventScroll: true }); });
  if (!hover) return;
  a.addEventListener('pointerenter', e => { px = e.clientX; $('img', peek).src = WORK[i].poster; if (!still) { pv.style.opacity = 0; pv.src = WORK[i].video; pv.play().catch(() => {}); } peek.classList.add('in'); });
  a.addEventListener('pointermove', e => { pr = lerp(pr, clamp((e.clientX - px) * .8, -14, 14), .2); px = e.clientX; const r = a.getBoundingClientRect(), w = peek.offsetWidth, h = peek.offsetHeight, x = r.right + w + 40 < innerWidth ? r.right + 20 : r.left - w - 20; // beside the name, never on it
    peek.style.transform = `translate(${x + (e.clientX - r.left - r.width / 2) * .08}px,${clamp(e.clientY - h / 2, 16, innerHeight - h - 16)}px) rotate(${still ? 0 : pr}deg)`; });
  a.addEventListener('pointerleave', () => { peek.classList.remove('in'); pv.pause(); });
});
pv.onplaying = () => pv.style.opacity = 1;

/* ---------- player: the only place with sound ---------- */
const dlg = $('#player'), box = $('#box'), vid = $('video', box), seek = $('#seek'), clock = s => `${s / 60 | 0}:${String(s % 60 | 0).padStart(2, '0')}`; let cur = 0, closing = false;
function show(i) {
  cur = (i + N) % N; const w = WORK[cur]; fill(dlg, w); $('img', box).src = w.poster; $('.player__err').hidden = true; seek.value = 0; seek.style.setProperty('--v', '0%'); $('#pTime').textContent = `0:00 / ${w.dur}`;
  dlg.classList.remove('paused'); dlg.classList.add('waiting'); vid.src = w.src; vid.play().catch(() => {});
}
const source = i => { // where this video sits on the page right now
  if (phone && i === now) return phone.videoRect();
  const r = cards[i].getBoundingClientRect(); return r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight ? r : null;
};
function fly(from, back, d = dlg, b = box) { // the card itself grows into the player, and returns to its place
  const opt = { duration: still ? 1 : T.move, easing: IO, fill: 'both', direction: back ? 'reverse' : 'normal' }, to = b.getBoundingClientRect();
  $('.player__bg', d).animate([{ opacity: 0 }, { opacity: 1 }], opt); $$('.player__ui,.player__x', d).forEach(e => e.animate([{ opacity: 0 }, { opacity: 0, offset: .5 }, { opacity: 1 }], opt));
  const k = from && !still ? { transform: `translate(${from.left + from.width / 2 - to.left - to.width / 2}px,${from.top + from.height / 2 - to.top - to.height / 2}px) scale(${from.height / to.height})` } : { opacity: 0 };
  return b.animate([k, { transform: 'none', opacity: 1 }], opt).finished;
}
function play(i) { const from = source(i); cards.forEach(stopPreview); phone?.play(false); dlg.showModal(); show(i); fly(from); }
async function close() {
  if (closing) return; closing = true; vid.pause(); box.getAnimations().forEach(a => a.cancel());
  if (!live()) goTo(cur, 'instant'); else if (cur !== now) { goTo(cur, 'instant'); S.g = cur; S.a = 1; frame(performance.now()); }
  await fly(source(cur), true); dlg.close();
}
dlg.addEventListener('close', () => { dlg.getAnimations({ subtree: true }).forEach(a => a.cancel()); vid.pause(); vid.removeAttribute('src'); vid.load(); closing = false; cards[cur].focus({ preventScroll: true }); kick(); });
async function slide(b, d, swap, x = 0) { if (!still) try { await b.animate([{ transform: `translateX(${x}px)`, opacity: 1 }, { transform: `translateX(${x - d * 40}px)`, opacity: 0 }], { duration: T.ui, easing: 'ease-in', id: 'out' }).finished; } catch { return; } swap(); if (!still) b.animate([{ transform: `translateX(${d * 60}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: T.move, easing: OUT }); }
const step = d => slide(box, d, () => show(cur + d));
const toggle = () => vid.paused ? vid.play() : vid.pause(), mute = () => { vid.muted = !vid.muted; $('#mute').setAttribute('aria-pressed', !vid.muted); };
vid.onplaying = () => dlg.classList.remove('waiting'); vid.onwaiting = () => dlg.classList.add('waiting');
vid.onplay = () => { dlg.classList.remove('paused'); $('#tap').setAttribute('aria-label', 'Pause'); }; vid.onpause = () => { if (!closing) dlg.classList.add('paused'); $('#tap').setAttribute('aria-label', 'Play'); };
vid.onerror = () => { if (vid.getAttribute('src')) { dlg.classList.remove('waiting'); $('.player__err').hidden = false; } };
vid.ontimeupdate = () => { if (!vid.duration) return; const v = vid.currentTime / vid.duration; seek.value = v * 1000; seek.style.setProperty('--v', v * 100 + '%'); seek.setAttribute('aria-valuetext', clock(vid.currentTime)); $('#pTime').textContent = `${clock(vid.currentTime)} / ${WORK[cur].dur}`; };
seek.oninput = () => { if (vid.duration) vid.currentTime = seek.value / 1000 * vid.duration; };
$('#tap').onclick = toggle; $('#mute').onclick = mute; $('#pPrev').onclick = () => step(-1); $('#pNext').onclick = () => step(1);
$('[data-close]', dlg).onclick = close; dlg.addEventListener('cancel', e => { e.preventDefault(); close(); }); $('.player__bg').onclick = close;
dlg.addEventListener('keydown', e => {
  if (e.target === seek && e.key.startsWith('Arrow')) return;
  const k = { ArrowRight: () => step(1), ArrowLeft: () => step(-1), m: mute, ' ': e.target.closest('button') ? null : toggle }[e.key]; if (k) { e.preventDefault(); k(); }
});

/* ---------- photography: the clock reads the true minute as each photo's top edge crosses it ---------- */
const frames = $$('.frame'), hour = $('#hour');
{
  const snaps = $$('.snap'), at = snaps.map(s => +s.style.getPropertyValue('--t')), start = 19 * 60 + 13.05, end = at.length - 1; let shown = '';
  const read = () => {
    const y = snaps.map(s => s.getBoundingClientRect().top - innerHeight / 2), i = y.findLastIndex(v => v <= 0), t = Math.floor(start + (i < 0 ? 0 : i === end ? at[end] : lerp(at[i], at[i + 1], y[i] / (y[i] - y[i + 1])))), now = `${t / 60 | 0}:${String(t % 60).padStart(2, '0')}`;
    if (now !== shown) hour.innerHTML = [...shown = now].map(c => `<span>${c}</span>`).join(''); // fixed-width digits: the face has no tabular figures
  };
  if (live()) new IntersectionObserver(([e]) => { read(); (e.isIntersecting ? addEventListener : removeEventListener)('scroll', read, { passive: true }); }).observe($('#dusk'));
}
const view = $('#viewer'), print = $('#print'); let pic = 0, leaving = false;
function put(i) {
  pic = (i + frames.length) % frames.length; const f = frames[pic], im = $('img', f), big = new Image();
  print.style.setProperty('--ar', im.getAttribute('width') / im.getAttribute('height')); print.src = im.currentSrc || im.src; print.alt = im.alt;
  big.src = f.href; big.decode().then(() => { if (f === frames[pic]) print.src = big.src; }).catch(() => {}); // the page's own copy stays up until, or unless, the large one is ready
  $('#vCap').replaceChildren(...f.nextElementSibling.cloneNode(true).childNodes); $('#vCount').textContent = `${pic + 1} / ${frames.length}`;
}
const turn = (d, x) => leaving || slide(print, d, () => put(pic + d), x);
async function shut() {
  if (leaving) return; leaving = true; print.getAnimations().forEach(a => a.cancel()); const f = frames[pic]; let r = f.getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight) { f.scrollIntoView({ block: 'center', behavior: 'instant' }); r = f.getBoundingClientRect(); }
  await fly(r, true, view, print); view.close();
}
frames.forEach((f, i) => f.addEventListener('click', e => { e.preventDefault(); view.showModal(); put(i); fly(f.getBoundingClientRect(), false, view, print); }));
view.addEventListener('close', () => { view.getAnimations({ subtree: true }).forEach(a => a.cancel()); leaving = false; frames[pic].focus({ preventScroll: true }); });
view.addEventListener('cancel', e => { e.preventDefault(); shut(); }); $('[data-close]', view).onclick = $('.player__bg', view).onclick = shut;
$('#vPrev').onclick = () => turn(-1); $('#vNext').onclick = () => turn(1);
view.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); turn(d); } });
{ // swipe: the photo is the finger while it is down, distance or speed decides when it lifts
  let x0 = null, t0 = 0, x = 0;
  visualViewport.addEventListener('resize', () => { view.style.touchAction = visualViewport.scale > 1.05 ? 'auto' : ''; }); // once zoomed in, one finger looks around the photo
  view.addEventListener('touchstart', e => { print.style.transform = ''; x0 = e.touches.length === 1 && !leaving && !print.getAnimations().some(a => a.id === 'out') && visualViewport.scale < 1.05 && !e.target.closest('button') ? e.touches[0].clientX : null; t0 = e.timeStamp; x = 0; if (x0 !== null) print.getAnimations().forEach(a => a.cancel()); }, { passive: true });
  view.addEventListener('touchmove', e => { if (x0 === null) return; x = e.touches[0].clientX - x0; print.style.transform = `translateX(${x}px)`; }, { passive: true });
  view.addEventListener('touchcancel', () => { x0 = null; print.style.transform = ''; });
  view.addEventListener('touchend', e => {
    if (x0 === null) return; x0 = null; print.style.transform = '';
    if (Math.abs(x) > 70 || Math.abs(x) > 16 && Math.abs(x) / (e.timeStamp - t0) > .45) turn(-Math.sign(x), x);
    else if (x && !still) print.animate([{ transform: `translateX(${x}px)` }, { transform: 'none' }], { duration: T.ui, easing: OUT });
  }, { passive: true });
}

/* ---------- header, menu, links ---------- */
const head = $('#head'), hire = $('#hire'), menu = $('#menu'); let ly = scrollY;
addEventListener('scroll', () => { const y = scrollY; head.classList.toggle('bar', y > 80); if (Math.abs(y - ly) > 6) { head.classList.toggle('up', y > ly && y > 80); ly = y; } }, { passive: true });
head.addEventListener('focusin', () => head.classList.remove('up'));
new IntersectionObserver(([e]) => hire.classList.toggle('off', e.intersectionRatio > .6), { threshold: [0, .3, .6, .9] }).observe($('#collab'));
$('#burger').onclick = () => { menu.showModal(); if (!still) $$('nav a', menu).forEach((a, i) => a.animate([{ transform: 'translateY(40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: T.move, delay: i * T.stagger, easing: OUT, fill: 'backwards' })); };
$('[data-close]', menu).onclick = () => menu.close(); $$('a', menu).forEach(a => a.addEventListener('click', () => menu.close()));
const fromHash = () => { const i = WORK.findIndex(w => '#v-' + w.id === location.hash); if (i >= 0) goTo(i); }; addEventListener('hashchange', fromHash); addEventListener('load', fromHash);

/* ---------- entrances ---------- */
{ // one <w> per word, inked by the scroll
  let i = 0; const wrap = n => { for (const c of [...n.childNodes]) if (c.nodeType === 3) c.replaceWith(...c.data.split(/(\s+)/).map(s => { if (!s.trim()) return s; const w = document.createElement('w'); w.textContent = s; w.style.setProperty('--i', i++); return w; })); else wrap(c); }; wrap($('#lead'));
}
const seenOnce = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); seenOnce.unobserve(e.target); } }), { rootMargin: '0px 0px -14% 0px' });
$$('[data-in]').forEach(e => seenOnce.observe(e));

/* ---------- contact ---------- */
const copy = $('#copy'), mail = $('#mail');
copy.onclick = async () => {
  try { await navigator.clipboard.writeText('nomoriugc@gmail.com'); copy.textContent = 'Copied'; }
  catch { getSelection().selectAllChildren($('span', mail)); copy.textContent = 'Address selected, press ⌘C or Ctrl+C'; }
  setTimeout(() => copy.textContent = 'Copy address', 2600);
};
if (hover && !still) { // the one magnetic element of the page
  mail.addEventListener('pointermove', e => { const r = mail.getBoundingClientRect(); mail.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * .12}px,${(e.clientY - r.top - r.height / 2) * .22}px)`; });
  mail.addEventListener('pointerleave', () => { mail.animate([{ transform: mail.style.transform }, { transform: 'none' }], { duration: T.move, easing: OUT }); mail.style.transform = ''; });
}
const tick = () => $('#clock').textContent = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }); tick(); setInterval(tick, 20000);

/* ---------- mini game ---------- */
{
  const A = $('#arena'), DUR = 30000, PRODUCTS = ['airpods', 'creatine', 'micro', 'samsung', 'ushuaia', 'vinted', 'klyft']; let run = false, t0 = 0, score = 0, combo = 0, spawnAt = 0, hits = 0, shots = 0, ac;
  const store = { get: k => { try { return +localStorage.getItem(k) || 0; } catch { return 0; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode: the score is just not kept */ } } };
  const best = () => { $('#gBest').textContent = store.get('nomori_best').toLocaleString('en-US'); $('#gRuns').textContent = store.get('nomori_runs'); }; best();
  const shutter = () => { try { ac ||= new AudioContext(); const n = ac.createBufferSource(), b = ac.createBuffer(1, ac.sampleRate * .05, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; const g = ac.createGain(); g.gain.value = .18; n.buffer = b; n.connect(g).connect(ac.destination); n.start(); } catch { /* no audio, no click */ } };
  const mult = () => Math.min(4, 1 + Math.floor(combo / 3) * .5), setCombo = c => { combo = c; $('#gCombo').textContent = `Combo ×${mult()}`; };
  const fx = (x, y, txt, neg) => { const e = document.createElement('span'); e.className = 'fx' + (neg ? ' neg' : ''); e.textContent = txt; e.style.left = x + 'px'; e.style.top = y + 'px'; A.append(e); setTimeout(() => e.remove(), T.move); };
  function spawn(t) {
    const p = Math.min(1, (t - t0) / DUR); if ($$('.tg:not(.hit,.gone)', A).length >= 2 + Math.round(p * 2)) return;
    const r = A.getBoundingClientRect(), roll = Math.random(), type = roll < .17 + p * .08 ? 'bad' : roll > .9 ? 'gold' : 'ok', life = (1750 - p * 850) * (type === 'bad' ? 1.25 : 1), el = document.createElement('div');
    el.className = 'tg ' + type; el.style.left = 72 + Math.random() * (r.width - 144) + 'px'; el.style.top = 116 + Math.random() * (r.height - 190) + 'px';
    el.innerHTML = (type === 'bad' ? 'Skip ad' : `<img src="img/cut/${PRODUCTS[Math.random() * PRODUCTS.length | 0]}.webp" alt="">`) + '<i></i>'; $('i', el).style.setProperty('animation-duration', life + 'ms', 'important');
    const timer = setTimeout(() => { el.classList.add('gone'); setTimeout(() => el.remove(), T.ui); if (type !== 'bad' && run) setCombo(0); }, life);
    el.addEventListener('pointerdown', e => {
      e.stopPropagation(); if (!run || el.classList.contains('hit')) return; clearTimeout(timer); el.classList.add('hit'); setTimeout(() => el.remove(), T.ui); shots++;
      const b = A.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
      if (type === 'bad') { score = Math.max(0, score - 150); setCombo(0); fx(x, y, '−150', true); if (!still) A.animate([{ transform: 'none' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'none' }], T.ui); }
      else { hits++; const pts = Math.round((100 + Math.max(0, 1 - (performance.now() - t) / life) * 120) * mult()) * (type === 'gold' ? 2 : 1); score += pts; setCombo(combo + 1); fx(x, y, '+' + pts); shutter(); if (!still) $('#gFlash').animate([{ opacity: .35 }, { opacity: 0 }], T.ui); }
      $('#gScore').textContent = score.toLocaleString('en-US');
    });
    A.append(el);
  }
  A.addEventListener('pointerdown', e => { if (!run) return; const r = A.getBoundingClientRect(); fx(e.clientX - r.left, e.clientY - r.top, 'blur', true); setCombo(0); shots++; });
  function loop(t) { if (!run) return; const el = t - t0, left = Math.max(0, DUR - el); $('#gTime').textContent = (left / 1000).toFixed(1); $('#gBar').style.transform = `scaleX(${left / DUR})`; if (t >= spawnAt) { spawn(t); spawnAt = t + (820 - el / DUR * 430) * (.7 + Math.random() * .6); } left ? requestAnimationFrame(loop) : over(); }
  function start() { $$('.tg,.fx', A).forEach(n => n.remove()); score = hits = shots = 0; setCombo(0); $('#gScore').textContent = '0'; $('#gStart').hidden = $('#gEnd').hidden = true; run = true; t0 = performance.now(); spawnAt = t0 + 400; requestAnimationFrame(loop); }
  function over() {
    run = false; $$('.tg', A).forEach(n => n.remove()); const rec = score > store.get('nomori_best'); if (rec) store.set('nomori_best', score); store.set('nomori_runs', store.get('nomori_runs') + 1); best();
    $('#gRank').textContent = (rec ? 'New record: ' : '') + (score < 1500 ? 'Camera intern' : score < 3500 ? 'UGC creator' : score < 6000 ? 'Art director' : 'Viral');
    $('#gFinal').textContent = score.toLocaleString('en-US'); $('#gMsg').textContent = `points, ${hits} products shot, ${shots ? Math.round(hits / shots * 100) : 0}% accuracy`; $('#gEnd').hidden = false; $('#gAgain').focus({ preventScroll: true });
  }
  $('#gPlay').onclick = $('#gAgain').onclick = start; new IntersectionObserver(([e]) => { if (!e.isIntersecting && run) over(); }).observe(A);
}
