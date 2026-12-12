/**
 * Field renderer adapted from the owner's approved HTML reference.
 * Original SHA-256: 3966e9b248add613d714e2fa28475febd9c86e407843f5d28aede6b10eb6fd18.
 * React owns the document; this module owns its canvas and visual interactions.
 * @param {HTMLElement} root
 * @param {import('./content').LandingContent} SITE
 * @returns {() => void}
 */
export function mountField(root, SITE) {
let disposed = false;
const initialOverflow = document.body.style.overflow;
const listeners = [], observers = new Set(), timers = new Set(), intervals = new Set(), frames = new Set();
function listen(target, type, callback, options) { target.addEventListener(type, callback, options); listeners.push(() => target.removeEventListener(type, callback, options)); }
const addEventListener = (type, callback, options) => listen(window, type, callback, options);
const setTimeout = (callback, delay) => { const id = window.setTimeout(() => { timers.delete(id); if (!disposed) callback(); }, delay); timers.add(id); return id; };
const clearTimeout = id => { timers.delete(id); window.clearTimeout(id); };
const setInterval = (callback, delay) => { const id = window.setInterval(() => { if (!disposed) callback(); }, delay); intervals.add(id); return id; };
const clearInterval = id => { intervals.delete(id); window.clearInterval(id); };
const requestAnimationFrame = callback => { if (disposed) return 0; const id = window.requestAnimationFrame(time => { frames.delete(id); if (!disposed) callback(time); }); frames.add(id); return id; };
const cancelAnimationFrame = id => { frames.delete(id); window.cancelAnimationFrame(id); };
const IntersectionObserver = window.IntersectionObserver ? class extends window.IntersectionObserver { constructor(...args) { super(...args); observers.add(this); } } : undefined;
root.classList.add('js');
setTimeout(() => root.classList.add('ready'), 2800);
const $ = (s, r) => (r || root).querySelector(s);
const $$ = (s, r) => Array.from((r || root).querySelectorAll(s));
const docEl = root;
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOBILE = matchMedia('(max-width: 720px)').matches;
const HAS_IO = 'IntersectionObserver' in window;
const clamp01 = v => Math.min(1, Math.max(0, v));
const lerp = (a, b, t) => a + (b - a) * t;
const store = {
    get(k) { try {
        return JSON.parse(localStorage.getItem(k));
    }
    catch (e) {
        return null;
    } },
    set(k, v) { try {
        localStorage.setItem(k, JSON.stringify(v));
    }
    catch (e) { } },
    del(k) { try {
        localStorage.removeItem(k);
    }
    catch (e) { } }
};
/* ---------- shared state (declared before first use) ---------- */
const MODE_NAMES = ['BAYER 2×2', 'BAYER 4×4', 'BAYER 8×8', 'DIFFUSION FS', 'RAW SIGNAL'];
const DEFAULTS = { mode: 2, pixel: MOBILE ? 4 : 3, flow: 0.6, warp: 0.9, depth: 0.65, gain: 1.1, bias: 0, invert: 0, grain: 1, seed: 4127 };
const PRESETS = {
    perceive: { mode: 2, pixel: 3, flow: 0.6, warp: 0.95, depth: 0.7, gain: 1.1, bias: 0 },
    reason: { mode: 0, pixel: 5, flow: 0.25, warp: 0.25, depth: 0.45, gain: 1.4, bias: -0.04 },
    generate: { mode: 3, pixel: 3, flow: 0.85, warp: 1.35, depth: 0.85, gain: 1.0, bias: 0.02 },
    align: { mode: 1, pixel: 4, flow: 0.15, warp: 0.5, depth: 0.55, gain: 0.9, bias: 0.1 }
};
const state = Object.assign({}, DEFAULTS, { preset: 'DEFAULT' });
if (REDUCED)
    state.flow = 0;
const cur = { flow: state.flow, warp: state.warp, depth: state.depth, gain: state.gain, bias: state.bias, invert: 0, grain: 1 };
let THREE = null;
let glOK = false, renderer = null, fieldUniforms = null, postUniforms = null;
let rtA = null, rtB = null, rtRead = null, rtWrite = null, rtDirty = true;
let sceneField = null, scenePost = null, quadCam = null;
let fieldTime = 0, fpsEma = 60, lastFrame = 0;
let cssW = innerWidth, cssH = innerHeight;
let scrollTick = false, scrollU = 0, scrollCur = 0, docSpan = 1;
const ptTarget = { x: 0, y: 0 }, ptCur = { x: 0, y: 0 };
let heroVisible = true, ctaVisible = false;
let softTimer = null, resizeTimer = null;
let autoBump = 0, lowT = 0, highT = 0;
const fieldActive = () => (heroVisible || ctaVisible) && !document.hidden;
const effPixel = () => Math.min(8, state.pixel + autoBump);
/* ---------- render site content from the block above ---------- */
const toastsEl = $('#toasts');
function toast(msg) {
    while (toastsEl.children.length >= 3)
        toastsEl.firstChild.remove();
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    toastsEl.appendChild(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 350); }, 2600);
}
/* ---------- cpu dither engine ---------- */
function bayerValue(x, y, n) {
    const b2 = (a, b) => { const fx = Math.floor(a), fy = Math.floor(b); const v = fx * 0.5 + fy * fy * 0.75; return v - Math.floor(v); };
    if (n === 2)
        return b2(x, y);
    if (n === 4)
        return b2(x * 0.5, y * 0.5) * 0.25 + b2(x, y);
    return (b2(x * 0.25, y * 0.25) * 0.25 + b2(x * 0.5, y * 0.5)) * 0.25 + b2(x, y);
}
const MATRICES = {};
[2, 4, 8].forEach(n => {
    const m = new Float32Array(n * n);
    for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++)
            m[y * n + x] = bayerValue(x, y, n) + 0.5 / (n * n);
    MATRICES[n] = m;
});
const INK_RGB = [11, 11, 10], PAPER_RGB = [242, 240, 233];
function ditherImageData(ctx, getLum, w, h, mode, opts) {
    const o = opts || {};
    const gain = o.gain == null ? 1 : o.gain, bias = o.bias || 0, invert = !!o.invert;
    const img = ctx.createImageData(w, h);
    const data = img.data;
    const lum = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            lum[y * w + x] = clamp01((getLum(x, y) - 0.5) * gain + 0.5 + bias);
        }
    if (mode === 4) {
        for (let i = 0; i < w * h; i++) {
            let v = lum[i];
            if (invert)
                v = 1 - v;
            const j = i * 4;
            data[j] = Math.round(lerp(INK_RGB[0], PAPER_RGB[0], v));
            data[j + 1] = Math.round(lerp(INK_RGB[1], PAPER_RGB[1], v));
            data[j + 2] = Math.round(lerp(INK_RGB[2], PAPER_RGB[2], v));
            data[j + 3] = 255;
        }
        return img;
    }
    const bits = new Uint8Array(w * h);
    if (mode === 3) { /* real serpentine floyd–steinberg */
        for (let y = 0; y < h; y++) {
            const ltr = (y % 2) === 0, d = ltr ? 1 : -1;
            for (let k = 0; k < w; k++) {
                const x = ltr ? k : w - 1 - k;
                const i = y * w + x;
                const old = lum[i], nv = old >= 0.5 ? 1 : 0;
                bits[i] = nv;
                const err = old - nv;
                if (x + d >= 0 && x + d < w)
                    lum[i + d] += err * 7 / 16;
                if (y + 1 < h) {
                    if (x - d >= 0 && x - d < w)
                        lum[i + w - d] += err * 3 / 16;
                    lum[i + w] += err * 5 / 16;
                    if (x + d >= 0 && x + d < w)
                        lum[i + w + d] += err * 1 / 16;
                }
            }
        }
    }
    else {
        const n = mode === 0 ? 2 : mode === 1 ? 4 : 8;
        const m = MATRICES[n];
        for (let y = 0; y < h; y++)
            for (let x = 0; x < w; x++) {
                bits[y * w + x] = lum[y * w + x] >= m[(y % n) * n + (x % n)] ? 1 : 0;
            }
    }
    for (let i = 0; i < w * h; i++) {
        const v = invert ? 1 - bits[i] : bits[i];
        const c = v ? PAPER_RGB : INK_RGB, j = i * 4;
        data[j] = c[0];
        data[j + 1] = c[1];
        data[j + 2] = c[2];
        data[j + 3] = 255;
    }
    return img;
}
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const PERM = new Uint8Array(512);
{
    const rnd = mulberry32(4127);
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        const tmp = p[i];
        p[i] = p[j];
        p[j] = tmp;
    }
    for (let i = 0; i < 512; i++)
        PERM[i] = p[i & 255];
}
function vnoise2(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const X = xi & 255, Y = yi & 255;
    const a = PERM[X + PERM[Y]] / 255, b = PERM[X + 1 + PERM[Y]] / 255;
    const c = PERM[X + PERM[Y + 1]] / 255, d = PERM[X + 1 + PERM[Y + 1]] / 255;
    return lerp(lerp(a, b, fx), lerp(c, d, fx), fy);
}
function fbm2(x, y) {
    return 0.5 * vnoise2(x, y) + 0.25 * vnoise2(x * 2.03 + 11.5, y * 2.03 + 7.3) + 0.125 * vnoise2(x * 4.1 + 27.1, y * 4.1 + 19.7);
}
/* ---------- capability previews ---------- */
const previewFns = {
    perceive: (x, y, t) => {
        const dx = (x - 56) / 56, dy = (y - 32) / 32, r = Math.sqrt(dx * dx + dy * dy);
        return (0.5 + 0.44 * Math.sin(r * 7.2 - t * 1.7)) * Math.max(0, 1 - r * 0.52);
    },
    reason: (x, y, t) => {
        const v = (x / 112) * 1.35 + (y / 64) * 0.62 - t * 0.14;
        return 0.12 + 0.76 * (v - Math.floor(v));
    },
    generate: (x, y, t) => clamp01(0.5 + 0.27 * Math.sin(x * 0.115 + t) + 0.22 * Math.sin(y * 0.17 - t * 0.8) + 0.14 * Math.sin((x + y) * 0.07 + t * 0.5)),
    align: (x, y, t) => {
        const sx = 56 + Math.sin(t * 0.6) * 30, sy = 30 + Math.cos(t * 0.45) * 14;
        const d2 = ((x - sx) * (x - sx) + (y - sy) * (y - sy)) / 900;
        return clamp01(0.2 + 0.42 * (y / 64) + 0.42 * Math.exp(-d2));
    }
};
const previews = [];
$$('.cap-preview').forEach(cv => {
    const item = {
        ctx: cv.getContext('2d'),
        fn: previewFns[cv.dataset.fn] || previewFns.generate,
        mode: Number(cv.dataset.mode ?? 2),
        visible: false
    };
    previews.push(item);
    if (HAS_IO && !REDUCED) {
        new IntersectionObserver(en => { item.visible = en[0].isIntersecting; }, { threshold: 0.05 }).observe(cv);
    }
    else
        item.visible = true;
});
/* ---------- research figure ---------- */
const figCanvas = $('#figCanvas');
const figCtx = figCanvas ? figCanvas.getContext('2d') : null;
const FIG_BARS = (SITE.research.figure && SITE.research.figure.bars) || [];
let figVisible = false, figProg = 0, figTarget = 0;
if (figCanvas && HAS_IO && !REDUCED) {
    new IntersectionObserver(en => { figVisible = en[0].isIntersecting; if (figVisible)
        figTarget = 1; }, { threshold: 0.2 }).observe($('#figWrap'));
}
else if (figCanvas) {
    figVisible = true;
    figTarget = 1;
}
function figLum(x, y) {
    if (y === 118)
        return 0.9;
    if (y === 30 || y === 59 || y === 88)
        return (x % 6 < 3) ? 0.2 : 0.07;
    for (let i = 0; i < FIG_BARS.length && i < 4; i++) {
        const bx = 16 + i * 56;
        if (x >= bx && x < bx + 44) {
            const hgt = (FIG_BARS[i].value / 100) * 102 * figProg;
            if (y > 118 - hgt && y < 118)
                return FIG_BARS[i].lum;
        }
    }
    return 0.07 + 0.05 * (1 - y / 132);
}
let previewT = 0;
function drawPreviews() {
    if (document.hidden)
        return;
    previewT += REDUCED ? 0 : 0.11;
    previews.forEach(p => {
        if (!p.visible)
            return;
        p.ctx.putImageData(ditherImageData(p.ctx, (x, y) => p.fn(x, y, previewT), 112, 64, p.mode, {}), 0, 0);
    });
    if (figVisible && figCtx) {
        figProg = lerp(figProg, figTarget, REDUCED ? 1 : 0.12);
        figCtx.putImageData(ditherImageData(figCtx, figLum, 240, 132, 2, {}), 0, 0);
    }
}
if (REDUCED) drawPreviews();
else setInterval(drawPreviews, 100);
/* ---------- footer wordmark texture ---------- */
{
    const tc = document.createElement('canvas');
    tc.width = 128;
    tc.height = 128;
    const tctx = tc.getContext('2d');
    tctx.putImageData(ditherImageData(tctx, (x, y) => {
        const dx = x - 88, dy = y - 40;
        return clamp01(0.9 - Math.sqrt(dx * dx + dy * dy) / 150 + 0.12 * Math.sin((x + y) * 0.09));
    }, 128, 128, 2, {}), 0, 0);
    $('#footerWord').style.backgroundImage = 'url(' + tc.toDataURL() + ')';
}
/* ---------- console ---------- */
const grainEl = $('#grainEl');
const RANGES = [
    { id: 'rPixel', key: 'pixel', out: 'vPixel', fmt: v => Math.round(v) + 'PX' },
    { id: 'rFlow', key: 'flow', out: 'vFlow', fmt: v => Math.round(v * 100) + '%' },
    { id: 'rWarp', key: 'warp', out: 'vWarp', fmt: v => Math.round(v * 100) + '%' },
    { id: 'rDepth', key: 'depth', out: 'vDepth', fmt: v => Math.round(v * 100) + '%' },
    { id: 'rGain', key: 'gain', out: 'vGain', fmt: v => v.toFixed(2) + '×' },
    { id: 'rBias', key: 'bias', out: 'vBias', fmt: v => (v >= 0 ? '+' : '') + v.toFixed(2) }
];
function paintRange(input) {
    const min = +input.min, max = +input.max, v = +input.value;
    input.style.setProperty('--fill', ((v - min) / (max - min) * 100).toFixed(1) + '%');
}
function markCustom() { state.preset = 'CUSTOM'; $('#presetName').textContent = 'PRESET: CUSTOM'; }
RANGES.forEach(r => {
    const input = $('#' + r.id);
    listen(input, 'input', () => {
        state[r.key] = +input.value;
        $('#' + r.out).textContent = r.fmt(+input.value);
        paintRange(input);
        markCustom();
        if (r.key === 'pixel') {
            autoBump = 0;
            lowT = 0;
            highT = 0;
            rtDirty = true;
        }
    });
});
listen($('#modeSelect'), 'change', e => {
    state.mode = +e.target.value;
    markCustom();
    if (fieldUniforms)
        fieldUniforms.uHasPrev.value = 0;
});
function bindToggle(id, key) {
    const btn = $('#' + id);
    listen(btn, 'click', () => {
        state[key] = state[key] ? 0 : 1;
        btn.setAttribute('aria-pressed', state[key] ? 'true' : 'false');
        if (key === 'grain')
            grainEl.style.display = state.grain ? '' : 'none';
        markCustom();
    });
}
bindToggle('tInvert', 'invert');
bindToggle('tGrain', 'grain');
listen($('#seedBtn'), 'click', () => {
    state.seed = 1000 + Math.floor(Math.random() * 9000);
    $('#seedVal').textContent = state.seed;
    if (fieldUniforms)
        fieldUniforms.uHasPrev.value = 0;
    toast(SITE.brand + ' · FIELD RESEEDED #' + state.seed);
});
function syncConsole() {
    RANGES.forEach(r => {
        const input = $('#' + r.id);
        input.value = state[r.key];
        $('#' + r.out).textContent = r.fmt(state[r.key]);
        paintRange(input);
    });
    $('#modeSelect').value = String(state.mode);
    $('#tInvert').setAttribute('aria-pressed', state.invert ? 'true' : 'false');
    $('#tGrain').setAttribute('aria-pressed', state.grain ? 'true' : 'false');
    grainEl.style.display = state.grain ? '' : 'none';
    $('#seedVal').textContent = state.seed;
    $('#presetName').textContent = 'PRESET: ' + state.preset;
    rtDirty = true;
}
function applyPreset(name, scroll) {
    const p = PRESETS[name];
    if (!p)
        return;
    Object.assign(state, p);
    state.preset = name.toUpperCase();
    if (REDUCED)
        state.flow = 0;
    autoBump = 0;
    lowT = 0;
    highT = 0;
    syncConsole();
    if (fieldUniforms)
        fieldUniforms.uHasPrev.value = 0;
    toast('PRESET APPLIED : ' + state.preset);
    if (scroll)
        $('#hero').scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth' });
}
listen($('#btnReset'), 'click', () => {
    Object.assign(state, DEFAULTS, { preset: 'DEFAULT' });
    if (REDUCED)
        state.flow = 0;
    autoBump = 0;
    lowT = 0;
    highT = 0;
    syncConsole();
    if (fieldUniforms)
        fieldUniforms.uHasPrev.value = 0;
    toast('FIELD RESET TO DEFAULTS');
});
listen($('#btnRandom'), 'click', () => {
    const R = (a, b) => a + Math.random() * (b - a);
    state.mode = Math.floor(Math.random() * 4);
    state.pixel = 2 + Math.floor(Math.random() * 5);
    state.flow = REDUCED ? 0 : +R(0.2, 1.4).toFixed(2);
    state.warp = +R(0.2, 1.8).toFixed(2);
    state.depth = +R(0.3, 0.95).toFixed(2);
    state.gain = +R(0.7, 1.6).toFixed(2);
    state.bias = +R(-0.12, 0.12).toFixed(2);
    state.seed = 1000 + Math.floor(Math.random() * 9000);
    state.preset = 'RANDOM';
    autoBump = 0;
    lowT = 0;
    highT = 0;
    syncConsole();
    if (fieldUniforms)
        fieldUniforms.uHasPrev.value = 0;
    toast(SITE.brand + ' · FIELD RESEEDED #' + state.seed);
});
$$('.cap-apply').forEach(b => listen(b, 'click', e => {
    e.stopPropagation();
    applyPreset(b.dataset.preset, true);
}));
syncConsole();
/* console edge fades */
const conScroll = $('#conScroll'), consoleEl = $('#console');
function updateConsoleFades() {
    const max = conScroll.scrollWidth - conScroll.clientWidth;
    consoleEl.classList.toggle('fade-l', conScroll.scrollLeft > 8);
    consoleEl.classList.toggle('fade-r', conScroll.scrollLeft < max - 8);
}
listen(conScroll, 'scroll', updateConsoleFades, { passive: true });
/* ---------- capability accordion ---------- */
$$('.cap-row').forEach(row => {
    const head = $('.cap-head', row);
    listen(head, 'click', () => {
        const open = row.classList.contains('open');
        $$('.cap-row').forEach(r => { r.classList.remove('open'); $('.cap-head', r).setAttribute('aria-expanded', 'false'); });
        if (!open) {
            row.classList.add('open');
            head.setAttribute('aria-expanded', 'true');
        }
    });
});
/* ---------- research ---------- */
$$('.paper-abstract-btn').forEach(btn => {
    listen(btn, 'click', () => {
        const paper = btn.closest('.paper');
        const open = paper.classList.toggle('open');
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        btn.textContent = open ? 'DETAILS −' : 'DETAILS +';
        if (open && paper.querySelector('#figWrap'))
            figTarget = 1;
    });
});
const BIBTEX = {};
SITE.research.entries.forEach(e => { BIBTEX[e.key] = e.bibtex || ''; });
async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    }
    catch (e) {
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            const ok = document.execCommand('copy');
            ta.remove();
            return ok;
        }
        catch (err) {
            return false;
        }
    }
}
$$('.paper-bibtex').forEach(btn => listen(btn, 'click', async () => {
    const ok = await copyText(BIBTEX[btn.dataset.paper] || '');
    toast(ok ? 'REFERENCE COPIED TO CLIPBOARD' : 'COPY FAILED : CLIPBOARD BLOCKED');
}));
{
    const archiveBtn = $('#archiveBtn');
    if (archiveBtn) {
        const count = SITE.research.entries.filter(e => e.archive).length;
        listen(archiveBtn, 'click', function () {
            const show = this.getAttribute('aria-expanded') !== 'true';
            this.setAttribute('aria-expanded', show ? 'true' : 'false');
            this.textContent = show ? 'HIDE ARCHIVE −' : 'SHOW ' + count + ' FROM THE ARCHIVE +';
            $$('.paper-archive').forEach(p => { p.hidden = !show; });
        });
    }
}
/* ---------- mobile navigation ---------- */
const menuBtn = $('#menuBtn');
listen($('#menuOverlay'), 'cancel', e => { e.preventDefault(); setMenu(false); });
function setMenu(open) {
    docEl.classList.toggle('menu-open', open);
    const menu = $('#menuOverlay');
    if (open && !menu.open)
        menu.showModal();
    if (!open && menu.open)
        menu.close();
    document.body.style.overflow = open ? 'hidden' : initialOverflow;
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    $('#menuOverlay').setAttribute('aria-hidden', open ? 'false' : 'true');
}
listen(menuBtn, 'click', () => setMenu(!docEl.classList.contains('menu-open')));
listen($('#menuClose'), 'click', () => setMenu(false));
$$('#menuOverlay a').forEach(a => listen(a, 'click', () => setMenu(false)));
addEventListener('keydown', e => { if (e.key === 'Escape')
    setMenu(false); });
listen($('#topBtn'), 'click', () => $('#hero').scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth' }));
/* ticker loop */
{
    const g = $('.ticker-group');
    const clone = g.cloneNode(true);
    clone.setAttribute('aria-hidden', 'true');
    $('#tickerTrack').appendChild(clone);
}
/* scrollspy */
const spyLinks = $$('.nav-link');
if (HAS_IO) {
    const spyIO = new IntersectionObserver(entries => {
        entries.forEach(en => {
            if (en.isIntersecting)
                spyLinks.forEach(l => l.classList.toggle('active', l.dataset.spy === en.target.id));
        });
    }, { rootMargin: '-42% 0px -52% 0px' });
    SITE.nav.forEach(n => { const sec = $('#' + n.id); if (sec)
        spyIO.observe(sec); });
}
/* Reduced-motion users receive content without scroll-dependent entrances. */
if (HAS_IO && !REDUCED) {
    const revealIO = new IntersectionObserver(entries => {
        entries.forEach(en => { if (en.isIntersecting) {
            en.target.classList.add('in-view');
            revealIO.unobserve(en.target);
        } });
    }, { threshold: 0.12 });
    $$('[data-reveal]').forEach(el => revealIO.observe(el));
}
else {
    $$('[data-reveal]').forEach(el => el.classList.add('in-view'));
}
/* clocks */
function tickClock() {
    const s = new Date().toISOString().slice(11, 19) + ' UTC';
    $('#navClock').textContent = s;
    const fc = $('#footClock');
    if (fc)
        fc.textContent = s;
}
tickClock();
setInterval(tickClock, 1000);
/* scroll: progress, dolly, parallax */
function measureDoc() { docSpan = Math.max(1, document.documentElement.scrollHeight - innerHeight); }
function onScroll() {
    if (scrollTick)
        return;
    scrollTick = true;
    requestAnimationFrame(() => {
        scrollTick = false;
        const y = scrollY;
        $('#navProgress').style.transform = 'scaleX(' + clamp01(y / docSpan) + ')';
        scrollU = clamp01(y / docSpan);
        if (!REDUCED && y < innerHeight * 1.2) {
            $('#heroLower').style.transform = 'translateY(' + (y * 0.16).toFixed(1) + 'px)';
        }
    });
}
addEventListener('scroll', onScroll, { passive: true });
/* pointer steers the field */
listen($('#hero'), 'pointermove', e => {
    ptTarget.x = (e.clientX / innerWidth) * 2 - 1;
    ptTarget.y = -((e.clientY / innerHeight) * 2 - 1);
}, { passive: true });
listen($('#hero'), 'pointerleave', () => { ptTarget.x = 0; ptTarget.y = 0; });
/* field visibility */
if (HAS_IO) {
    new IntersectionObserver(en => { heroVisible = en[0].isIntersecting; }, { threshold: 0.02 }).observe($('#hero'));
    new IntersectionObserver(en => { ctaVisible = en[0].isIntersecting; }, { threshold: 0.02 }).observe($('#access'));
}
/* ============================================================
   webgl field : raymarch → bayer / temporal fs → nearest upscale
   ============================================================ */
const VERT = `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const FIELD_FRAG = `
precision highp float;
varying vec2 vUv;
uniform vec2 uRes;
uniform float uTime, uWarp, uDepth, uGain, uBias, uSeed, uMode, uInvert, uHasPrev, uScroll;
uniform vec2 uPointer;
uniform sampler2D uPrev;
uniform vec3 uInk, uPaper;
float hash13(vec3 p){
  p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.13));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float vnoise(vec3 p){
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash13(i);
  float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash13(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}
const mat3 M3 = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
float fbm(vec3 p){
  float s = 0.5 * vnoise(p);
  p = M3 * p * 2.02 + 11.5;
  s += 0.25 * vnoise(p);
  p = M3 * p * 2.03 + 7.3;
  s += 0.125 * vnoise(p);
  return s;
}
mat2 rot2(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float mapField(vec3 p){
  float rad = length(p * vec3(0.72, 1.02, 0.55));
  float body = smoothstep(2.75, 0.35, rad);
  if (body < 0.003) return 0.0;
  float t = uTime * 0.22;
  vec3 q = p;
  q.xz = rot2(t * 0.35 + uPointer.x * 0.55) * q.xz;
  q.xy = rot2(-t * 0.22 + uPointer.y * 0.4) * q.xy;
  float w = fbm(q * 0.85 + vec3(0.0, t * 0.5, uSeed));
  q += (w - 0.44) * 2.6 * uWarp * vec3(0.95, 0.75, 0.85);
  float f = fbm(q * 0.72 + vec3(t * 0.35, 0.0, uSeed * 0.7));
  float d = (f - 0.40) * body;
  return max(d, 0.0) * (0.35 + 2.1 * uDepth);
}
float bayer2(vec2 a){ a = floor(a); return fract(a.x * 0.5 + a.y * a.y * 0.75); }
float bayer4(vec2 a){ return bayer2(a * 0.5) * 0.25 + bayer2(a); }
float bayer8(vec2 a){ return bayer4(a * 0.5) * 0.25 + bayer2(a); }
void main(){
  vec2 uv = vUv;
  vec2 sc = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0) * 2.0;
  float t = uTime * 0.22;
  vec3 ro = vec3(uPointer.x * 0.35, uPointer.y * 0.25, -3.1 - uScroll * 0.9);
  vec3 rd = normalize(vec3(sc * 0.9, 1.55));
  vec3 L = vec3(sin(t * 0.7) * 1.1 + uPointer.x * 0.8,
                0.55 + cos(t * 0.5) * 0.5 + uPointer.y * 0.6, 0.4);
  float z = 0.35, T = 1.0, acc = 0.0;
  const int STEPS = 26;
  float dt = 5.6 / float(STEPS);
  for (int i = 0; i < STEPS; i++){
    vec3 p = ro + rd * z;
    float d = mapField(p);
    if (d > 0.002){
      float lit = exp(-length(p - L) * 0.75);
      acc += d * (0.30 + 1.65 * lit) * T * dt * 2.4;
      T *= exp(-d * dt * 3.2);
      if (T < 0.02) break;
    }
    z += dt;
  }
  float bgr = length(sc - vec2(0.55, 0.35));
  float bg = 0.10 + 0.14 * smoothstep(1.9, 0.0, bgr) + 0.05 * uv.y;
  float lum = acc + bg * T;
  lum = 1.0 - exp(-lum * 1.9);
  lum = clamp((lum - 0.5) * uGain + 0.5 + uBias, 0.0, 1.0);
  vec2 px = floor(uv * uRes);
  float err = 0.0, v;
  if (uMode > 3.5){
    v = lum;
  } else if (uMode > 2.5){
    float e0 = 0.0, eL = 0.0, eU = 0.0;
    if (uHasPrev > 0.5){
      e0 = texture2D(uPrev, uv).a - 0.5;
      eL = texture2D(uPrev, uv - vec2(1.0 / uRes.x, 0.0)).a - 0.5;
      eU = texture2D(uPrev, uv - vec2(0.0, 1.0 / uRes.y)).a - 0.5;
    }
    float pushed = clamp(lum + (e0 * 0.42 + eL * 0.30 + eU * 0.22) * 0.95, 0.0, 1.0);
    v = step(0.5, pushed);
    err = clamp(pushed - v, -0.5, 0.5) * 0.92;
  } else {
    float th, N;
    if (uMode < 0.5){ th = bayer2(px); N = 4.0; }
    else if (uMode < 1.5){ th = bayer4(px); N = 16.0; }
    else { th = bayer8(px); N = 64.0; }
    th += 0.5 / N;
    v = step(th, lum);
  }
  v = mix(v, 1.0 - v, uInvert);
  gl_FragColor = vec4(mix(uInk, uPaper, v), err + 0.5);
}
`;
const POST_FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tField;
uniform float uTime, uGrain, uVig;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  vec3 c = texture2D(tField, vUv).rgb;
  float g = h21(gl_FragCoord.xy + fract(uTime * 7.13) * 271.0) - 0.5;
  c += g * uGrain;
  vec2 q = vUv - 0.5;
  c *= 1.0 - dot(q, q) * uVig;
  gl_FragColor = vec4(c, 1.0);
}
`;
function rtSize() {
    const px = effPixel();
    let w = Math.max(8, Math.ceil(cssW / px));
    let h = Math.max(8, Math.ceil(cssH / px));
    const cap = MOBILE ? 96000 : 300000;
    const total = w * h;
    if (total > cap) {
        const k = Math.sqrt(cap / total);
        w = Math.max(8, Math.floor(w * k));
        h = Math.max(8, Math.floor(h * k));
    }
    return [w, h];
}
function makeRT(w, h) {
    const rt = new THREE.WebGLRenderTarget(w, h, {
        minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
        format: THREE.RGBAFormat, type: THREE.UnsignedByteType,
        depthBuffer: false, stencilBuffer: false
    });
    rt.texture.generateMipmaps = false;
    return rt;
}
function rebuildRTs() {
    const size = rtSize(), w = size[0], h = size[1];
    if (rtA && rtA.width === w && rtA.height === h) {
        rtDirty = false;
        return;
    }
    if (rtA) {
        rtA.dispose();
        rtB.dispose();
    }
    rtA = makeRT(w, h);
    rtB = makeRT(w, h);
    rtRead = rtA;
    rtWrite = rtB;
    fieldUniforms.uRes.value.set(w, h);
    fieldUniforms.uHasPrev.value = 0;
    rtDirty = false;
}
function renderFieldOnce() {
    if (!glOK)
        return;
    if (rtDirty)
        rebuildRTs();
    fieldUniforms.uPrev.value = rtRead.texture;
    renderer.setRenderTarget(rtWrite);
    renderer.render(sceneField, quadCam);
    postUniforms.tField.value = rtWrite.texture;
    renderer.setRenderTarget(null);
    renderer.render(scenePost, quadCam);
    const tmp = rtRead;
    rtRead = rtWrite;
    rtWrite = tmp;
    fieldUniforms.uHasPrev.value = 1;
}
async function initGL() {
    THREE = await import('three');
    if (disposed)
        return;
    if (!THREE)
        throw new Error('three unavailable');
    const canvas = $('#bgCanvas');
    renderer = new THREE.WebGLRenderer({
        canvas, antialias: false, alpha: false, depth: false, stencil: false,
        powerPreference: 'high-performance', preserveDrawingBuffer: false
    });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
    renderer.setSize(cssW, cssH, false);
    quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const geo = new THREE.PlaneGeometry(2, 2);
    fieldUniforms = {
        uRes: { value: new THREE.Vector2(8, 8) },
        uTime: { value: 0 },
        uWarp: { value: state.warp },
        uDepth: { value: state.depth },
        uGain: { value: state.gain },
        uBias: { value: state.bias },
        uSeed: { value: state.seed * 0.013 },
        uMode: { value: state.mode },
        uInvert: { value: 0 },
        uHasPrev: { value: 0 },
        uScroll: { value: 0 },
        uPointer: { value: new THREE.Vector2(0, 0) },
        uPrev: { value: null },
        uInk: { value: new THREE.Vector3(0.0431, 0.0431, 0.0392) },
        uPaper: { value: new THREE.Vector3(0.9490, 0.9412, 0.9137) }
    };
    postUniforms = {
        tField: { value: null },
        uTime: { value: 0 },
        uGrain: { value: 0.055 },
        uVig: { value: 0.5 }
    };
    const matField = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FIELD_FRAG,
        uniforms: fieldUniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending
    });
    const matPost = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: POST_FRAG,
        uniforms: postUniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending
    });
    sceneField = new THREE.Scene();
    const meshF = new THREE.Mesh(geo, matField);
    meshF.frustumCulled = false;
    sceneField.add(meshF);
    scenePost = new THREE.Scene();
    const meshP = new THREE.Mesh(geo, matPost);
    meshP.frustumCulled = false;
    scenePost.add(meshP);
    rebuildRTs();
    glOK = true;
    listen(canvas, 'webglcontextlost', e => {
        e.preventDefault();
        glOK = false;
        startSoftware();
        toast('GPU CONTEXT LOST : SOFTWARE FIELD ENGAGED');
    });
    listen(canvas, 'webglcontextrestored', () => {
        stopSoftware();
        rtA = null;
        rtB = null;
        rtDirty = true;
        glOK = true;
        toast('GPU CONTEXT RESTORED');
    });
    renderFieldOnce();
    requestAnimationFrame(frame);
}
function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - lastFrame) / 1000 || 0.016, 0.05);
    lastFrame = now;
    if (!glOK || !fieldActive())
        return;
    const k = 1 - Math.pow(0.0015, dt);
    cur.flow = lerp(cur.flow, state.flow, k);
    cur.warp = lerp(cur.warp, state.warp, k);
    cur.depth = lerp(cur.depth, state.depth, k);
    cur.gain = lerp(cur.gain, state.gain, k);
    cur.bias = lerp(cur.bias, state.bias, k);
    cur.invert = lerp(cur.invert, state.invert, k);
    cur.grain = lerp(cur.grain, state.grain ? 0.055 : 0, k);
    ptCur.x = lerp(ptCur.x, ptTarget.x, k * 0.6);
    ptCur.y = lerp(ptCur.y, ptTarget.y, k * 0.6);
    scrollCur = lerp(scrollCur, scrollU, k);
    fieldTime += dt * cur.flow;
    fieldUniforms.uTime.value = fieldTime;
    fieldUniforms.uWarp.value = cur.warp;
    fieldUniforms.uDepth.value = cur.depth;
    fieldUniforms.uGain.value = cur.gain;
    fieldUniforms.uBias.value = cur.bias;
    fieldUniforms.uInvert.value = cur.invert;
    fieldUniforms.uMode.value = state.mode;
    fieldUniforms.uSeed.value = state.seed * 0.013;
    fieldUniforms.uScroll.value = scrollCur;
    fieldUniforms.uPointer.value.set(ptCur.x, ptCur.y);
    postUniforms.uTime.value = REDUCED ? 0 : now / 1000;
    postUniforms.uGrain.value = cur.grain;
    renderFieldOnce();
    fpsEma = lerp(fpsEma, 1 / Math.max(dt, 0.001), 0.06);
    /* adaptive quality with hysteresis */
    if (fpsEma < 32) {
        lowT += dt;
        highT = 0;
    }
    else if (fpsEma > 56) {
        highT += dt;
        lowT = 0;
    }
    else {
        lowT = Math.max(0, lowT - dt);
        highT = 0;
    }
    if (lowT > 1.6 && effPixel() < 8) {
        autoBump++;
        rtDirty = true;
        lowT = 0;
    }
    if (highT > 4 && autoBump > 0) {
        autoBump--;
        rtDirty = true;
        highT = 0;
    }
}
/* ============================================================
   software fallback
   ============================================================ */
const cpuCanvas = $('#cpuCanvas');
function softwareLum(x, y, w, h, t) {
    const nx = x / w, ny = y / h;
    const dx = (nx - 0.62) * 2.2, dy = (ny - 0.42) * 2.2;
    const r = Math.sqrt(dx * dx + dy * dy);
    const body = clamp01((1.55 - r) / 1.2);
    if (body <= 0.003)
        return 0.1 + 0.12 * ny;
    const s = state.seed * 0.01;
    const warp = fbm2(nx * 2.4 + t * 0.18 + s, ny * 2.4 - t * 0.12) - 0.44;
    const qx = nx * 2.1 + warp * 2.2 * state.warp + ptCur.x * 0.25;
    const qy = ny * 2.1 - warp * 1.8 * state.warp + ptCur.y * 0.25;
    const f = fbm2(qx + t * 0.1, qy + s);
    const glow = Math.exp(-r * 1.15);
    return clamp01((f * 0.75 + glow * 0.55) * body * (0.4 + state.depth * 1.3) + 0.08);
}
function softwareFrame() {
    if (document.hidden || !fieldActive())
        return;
    const w = Math.min(300, Math.max(40, Math.ceil(cssW / (state.pixel * 2))));
    const h = Math.max(30, Math.round(w * cssH / cssW));
    if (cpuCanvas.width !== w || cpuCanvas.height !== h) {
        cpuCanvas.width = w;
        cpuCanvas.height = h;
    }
    const ctx = cpuCanvas.getContext('2d');
    fieldTime += 0.12 * state.flow;
    ptCur.x = lerp(ptCur.x, ptTarget.x, 0.12);
    ptCur.y = lerp(ptCur.y, ptTarget.y, 0.12);
    ctx.putImageData(ditherImageData(ctx, (x, y) => softwareLum(x, y, w, h, fieldTime), w, h, state.mode, { gain: state.gain, bias: state.bias, invert: state.invert }), 0, 0);
}
function startSoftware() {
    docEl.classList.add('software');
    if (softTimer)
        return;
    softwareFrame();
    softTimer = setInterval(softwareFrame, 120);
}
function stopSoftware() {
    docEl.classList.remove('software');
    if (softTimer) {
        clearInterval(softTimer);
        softTimer = null;
    }
}
/* ---------- status ---------- */
setInterval(() => {
    $('#stMode').textContent = MODE_NAMES[state.mode];
    $('#stSeed').textContent = state.seed;
    const sx = (ptCur.x >= 0 ? '+' : '') + ptCur.x.toFixed(2);
    const sy = (ptCur.y >= 0 ? '+' : '') + ptCur.y.toFixed(2);
    $('#stPtr').textContent = 'X' + sx + ' Y' + sy;
    if (glOK) {
        $('#stRes').textContent = rtA ? rtA.width + '×' + rtA.height : ':×:';
        $('#stFps').textContent = fieldActive()
            ? Math.min(240, Math.round(fpsEma)) + ' FPS' + (autoBump > 0 ? '·AUTO' : '')
            : 'PAUSED';
    }
    else if (softTimer) {
        $('#stRes').textContent = cpuCanvas.width + '×' + cpuCanvas.height;
        $('#stFps').textContent = 'SOFTWARE';
    }
    else {
        $('#stFps').textContent = 'BOOT';
    }
}, 250);
/* ---------- export ---------- */
listen($('#btnExport'), 'click', () => {
    try {
        let src, sw, sh;
        if (glOK) {
            renderFieldOnce();
            src = renderer.domElement;
            sw = src.width;
            sh = src.height;
        }
        else {
            softwareFrame();
            src = cpuCanvas;
            sw = cssW * 2;
            sh = cssH * 2;
        }
        const out = document.createElement('canvas');
        out.width = sw;
        out.height = sh;
        const ctx = out.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(src, 0, 0, sw, sh);
        const bar = Math.max(34, Math.round(sh * 0.045));
        ctx.fillStyle = '#0b0b0a';
        ctx.fillRect(0, sh - bar, sw, bar);
        ctx.fillStyle = '#f2f0e9';
        ctx.font = Math.round(bar * 0.34) + 'px "IBM Plex Mono", monospace';
        ctx.textBaseline = 'middle';
        const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
        ctx.fillText(SITE.brand + ' · FIELD 001 · ' + MODE_NAMES[state.mode] + ' · PX' + state.pixel + ' · SEED ' + state.seed + ' · ' + stamp, Math.round(bar * 0.5), sh - bar / 2);
        const a = document.createElement('a');
        a.download = SITE.brand.toLowerCase() + '-field-' + state.seed + '.png';
        a.href = out.toDataURL('image/png');
        a.click();
        toast('FRAME EXPORTED : PNG');
    }
    catch (e) {
        toast('EXPORT FAILED : CANVAS BLOCKED');
    }
});
/* ---------- resize ---------- */
function measureConsole() {
    const h = consoleEl.offsetHeight || 78;
    docEl.style.setProperty('--console-h', h + 'px');
}
function onResize() {
    cssW = innerWidth;
    cssH = innerHeight;
    measureConsole();
    measureDoc();
    updateConsoleFades();
    if (glOK && renderer) {
        renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
        renderer.setSize(cssW, cssH, false);
        rtDirty = true;
        if (!fieldActive())
            renderFieldOnce();
    }
    else if (softTimer) {
        softwareFrame();
    }
}
addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(onResize, 100);
});
addEventListener('orientationchange', () => setTimeout(onResize, 250));
/* ---------- boot ---------- */
measureConsole();
measureDoc();
onScroll();
updateConsoleFades();
(async () => {
    try {
        await initGL();
        if (disposed) {
            disposeGraphics();
            return;
        }
    }
    catch (e) {
        glOK = false;
        startSoftware();
        toast('WEBGL UNAVAILABLE : SOFTWARE FIELD ENGAGED');
    }
    const reveal = () => {
        docEl.classList.add('ready');
        measureConsole();
        measureDoc();
        updateConsoleFades();
    };
    if (document.fonts && document.fonts.ready) {
        let done = false;
        document.fonts.ready.then(() => { if (!done) {
            done = true;
            reveal();
        } });
        setTimeout(() => { if (!done) {
            done = true;
            reveal();
        } }, 900);
    }
    else {
        setTimeout(reveal, 300);
    }
    root.dataset.ready = 'true';
})();

function disposeGraphics() {
  for (const scene of [sceneField, scenePost]) scene?.traverse(object => { object.geometry?.dispose(); if (Array.isArray(object.material)) object.material.forEach(material => material.dispose()); else object.material?.dispose(); });
  rtA?.dispose(); rtB?.dispose(); renderer?.dispose();
}
return () => { disposed = true; listeners.forEach(remove => remove()); observers.forEach(observer => observer.disconnect()); timers.forEach(id => window.clearTimeout(id)); intervals.forEach(id => window.clearInterval(id)); frames.forEach(id => window.cancelAnimationFrame(id)); document.body.style.overflow = initialOverflow; root.querySelector('#menuOverlay')?.close(); disposeGraphics(); };
}
