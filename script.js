const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Runs fn(time) every frame, but only while el is on screen. Return false from fn to sleep; call wake() to resume.
function loop(el, fn) {
    let visible = false, id = 0;
    const tick = t => { id = 0; if (visible && fn(t) !== false) id = requestAnimationFrame(tick); };
    const wake = () => { if (visible && !id) id = requestAnimationFrame(tick); };
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); }).observe(el);
    return wake;
}

function fit(canvas) {
    const dpr = Math.min(devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return [ctx, w, h];
}

const touch = matchMedia('(hover: none)').matches;
const loadScene = () => import('./assets/scene.js').catch(() => import('./assets/scene.js?retry'));       // three.js is only fetched for the intro and the ride
const startIntro = document.documentElement.classList.contains('intro');

async function copy(text, button, done) {
    const label = button.dataset.label ??= button.textContent;
    try { await navigator.clipboard.writeText(text); button.textContent = done; }
    catch { button.textContent = 'Copy blocked by browser'; }
    clearTimeout(button.timer);
    button.timer = setTimeout(() => { button.textContent = label; }, 2200);
}
$('[data-copy]').addEventListener('click', e => copy(e.currentTarget.dataset.copy, e.currentTarget, 'Email copied'));

/* ---------- Opening titles ---------- */

{
    const root = document.documentElement, box = $('.titles'), caption = $('.titles-caption'), hintText = $('.titles-hint');
    const skip = $('.titles-skip'), rideNow = $('.titles-ride'), replay = $('[data-replay]'), rideLink = $('[data-ride]');
    const behind = $$('body > *').filter(el => el !== box && el.tagName !== 'SCRIPT');
    const chapters = [
        ["Hi, I'm Avinash", 'Welcome to my world', '#about', 'About me'],
        ['AI engineer', 'Agents, RAG and LangGraph', '#skills', 'See my skills'],
        ['Software developer', 'Java, Spring Boot, Node.js and React', '#projects', 'See my projects'],
        ['Footballer', 'Always up for a match'],
        ['Bike lover', 'Two wheels over four'],
        ['AI Software Engineer', "Let's build something together", '#contact', 'Get in touch'],
        ['Open country', 'No walls, just ride', '', 'Back to town'],
    ];
    let busy = false, skipTimer = 0;
    const showSkip = ms => { clearTimeout(skipTimer); skip.hidden = ms > 0; if (ms) skipTimer = setTimeout(() => { skip.hidden = false; }, ms); };
    const getCharacter = () => fetch('./assets/avinash.glb').then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('Character missing'))));

    // Only a film that played, or was skipped, counts as seen. After a failed load the next visit tries again.
    const seen = () => { try { sessionStorage.setItem('intro', 'seen'); } catch { /* Private mode */ } };

    async function open(mode) {
        if (busy) return;
        busy = window.introRunning = true;
        let leave, goTo = '', world;
        const left = new Promise(r => { leave = () => r('left'); });
        const onKey = e => { if (e.key === 'Escape') leave(); };
        const say = i => {
            const [title, detail, href, label] = i === 'goal' ? ['Goal!', 'Nice finish'] : chapters[i] || [];
            if (!title) return null;
            const parts = [['strong', title], ['span', detail]].map(([tag, text]) => Object.assign(document.createElement(tag), { textContent: text }));
            if (mode === 'ride' && label) {
                const a = Object.assign(document.createElement('a'), { href: href || '#home', textContent: label, className: 'btn btn-chalk' });
                a.addEventListener('click', e => { e.preventDefault(); if (!href) { world.home(); return; } goTo = href; leave(); });
                parts.push(a);
            }
            caption.replaceChildren(...parts);
            if (i === 5 && mode === 'film') rideNow.hidden = false;
            return [title, detail];                          // the world builds these as solid letters; the copy on the page is for screen readers
        };
        const startRide = () => {
            mode = 'ride';
            rideNow.hidden = true;
            skip.textContent = 'Back to site';
            showSkip(0);
            hintText.textContent = touch ? 'Drag to ride, tap to hop' : 'Arrow keys or drag to ride, space to hop';
            caption.replaceChildren();
            world.ride();
            document.activeElement?.blur();
        };
        root.classList.add('intro');
        box.classList.remove('is-leaving');
        caption.replaceChildren();
        hintText.textContent = '';
        rideNow.hidden = true;
        skip.textContent = mode === 'ride' ? 'Back to site' : 'Skip intro';
        showSkip(mode === 'ride' ? 0 : 8000);               // a way out if the download drags on
        behind.forEach(el => { el.inert = true; });
        skip.addEventListener('click', leave);
        addEventListener('keydown', onKey);
        try {
            const canvas = document.createElement('canvas');
            canvas.setAttribute('aria-hidden', 'true');
            $('canvas', box).replaceWith(canvas);
            // Leaving must work while files are still downloading, and a very slow connection should not hold the site hostage.
            // The character downloads alongside the code, not after it.
            const character = getCharacter().catch(getCharacter);
            character.catch(() => {});
            const building = loadScene().then(({ createWorld }) => createWorld(canvas, say, character));
            const patience = new Promise(r => setTimeout(r, 40000));
            const first = await Promise.race([building, left, patience]);
            if (first?.film) {
                world = first;
                box.classList.add('is-running');
                seen();
                if (mode === 'ride') { startRide(); await left; }
                else {
                    showSkip(5000);                          // let the film play before offering a way out
                    const chosen = new Promise(r => { rideNow.onclick = () => r('ride'); });
                    if (await Promise.race([world.film(), left, chosen]) === 'ride') { startRide(); await left; }
                }
            } else {
                if (first === 'left') seen();
                building.then(late => late.stop()).catch(() => {});
            }
        } catch { /* No WebGL or no connection: go straight to the page. */ }
        clearTimeout(skipTimer);
        skip.removeEventListener('click', leave);
        removeEventListener('keydown', onKey);
        box.classList.add('is-leaving');
        root.classList.remove('intro');
        behind.forEach(el => { el.inert = false; });
        if (goTo) $(goTo).scrollIntoView();
        setTimeout(() => { world?.stop(); box.classList.remove('is-leaving', 'is-running'); busy = window.introRunning = false; }, 950);
    }
    if (startIntro) open('film');
    if (calm) replay.hidden = rideLink.hidden = true;
    replay.addEventListener('click', () => { scrollTo(0, 0); open('film'); });
    rideLink.addEventListener('click', () => open('ride'));
}

/* ---------- Circuit traces behind the hero ---------- */

const hero = $('.hero');
{
    const canvas = $('.traces');
    let ctx, w, h, routes = [], pulses = [], born = performance.now();

    // Rounds the corners of a polyline into dense points, so a pulse can ride along it by distance.
    function route(corners, r = 22) {
        const pts = [corners[0]];
        for (let i = 1; i < corners.length - 1; i++) {
            const [a, b, c] = [corners[i - 1], corners[i], corners[i + 1]];
            const da = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, dc = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
            const ra = Math.min(r, da / 2), rc = Math.min(r, dc / 2);
            const p = [b[0] + (a[0] - b[0]) / da * ra, b[1] + (a[1] - b[1]) / da * ra];
            const q = [b[0] + (c[0] - b[0]) / dc * rc, b[1] + (c[1] - b[1]) / dc * rc];
            for (let t = 0; t <= 1; t += 0.2) pts.push([0, 1].map(k => (1 - t) ** 2 * p[k] + 2 * t * (1 - t) * b[k] + t * t * q[k]));
        }
        pts.push(corners.at(-1));
        const path = new Path2D();
        let length = 0;
        const at = pts.map((p, i) => {
            path[i ? 'lineTo' : 'moveTo'](p[0], p[1]);
            if (i) length += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
            return length;
        });
        return { path, pts, at, length };
    }
    const head = (r, d) => {
        const i = Math.max(1, r.at.findIndex(l => l >= d));
        const t = (d - r.at[i - 1]) / (r.at[i] - r.at[i - 1] || 1);
        return [0, 1].map(k => r.pts[i - 1][k] + (r.pts[i][k] - r.pts[i - 1][k]) * t);
    };

    function layout() {
        [ctx, w, h] = fit(canvas);
        const u = Math.min(w, 1500), lane = y => h * y;
        const jog = (y1, y2, x) => { const d = Math.abs(lane(y2) - lane(y1)); return [[-20, lane(y1)], [x, lane(y1)], [x + d, lane(y2)], [w + 20, lane(y2)]]; };
        const step = jog(0.2, 0.1, u * 0.14);
        routes = [
            route([step[0], step[1], step[2], [w * 0.78, lane(0.1)], [w * 0.78, lane(0.3)], [w + 20, lane(0.3)]]),
            route([[-20, lane(0.4)], [w * 0.17, lane(0.4)], [w * 0.17, lane(0.57)], [w * 0.62, lane(0.57)], [w * 0.62 + h * 0.1, lane(0.47)], [w + 20, lane(0.47)]]),
            route([[-20, lane(0.1)], [w * 0.03, lane(0.1)], [w * 0.03 + h * 0.12, -20]]),
            route([[w * 0.86, h + 20], [w * 0.86, lane(0.75)], [w * 0.86 + h * 0.08, lane(0.67)], [w + 20, lane(0.67)]]),
            route([[-20, lane(0.69)], [w * 0.3, lane(0.69)], [w * 0.3 + h * 0.06, lane(0.63)], [w + 20, lane(0.63)]]),
        ];
    }

    const fire = (r, speed) => { if (pulses.length < 14) pulses.push({ r, d: 0, speed }); };
    let next = 0, prev = 0;

    const draw = t => {
        const dt = Math.min(40, t - prev || 16); prev = t;
        ctx.clearRect(0, 0, w, h);
        ctx.lineWidth = 1;
        const grown = calm ? 1 : clamp((t - born) / 1500, 0, 1);
        ctx.strokeStyle = 'rgba(255,255,255,.24)';
        for (const r of routes) {
            ctx.setLineDash([r.length * (1 - (1 - grown) ** 3), r.length * 2]);
            ctx.stroke(r.path);
        }
        if (calm) return false;

        if (t > next) { fire(routes[Math.random() * routes.length | 0], 0.5 + Math.random() * 0.3); next = t + 1500; }
        pulses = pulses.filter(p => {
            p.d += p.speed * dt;
            const tail = 130, end = Math.min(p.d, p.r.length), start = Math.max(0, p.d - tail);
            if (start >= p.r.length) return false;
            ctx.setLineDash([end - start, 1e5]);
            ctx.lineDashOffset = -start;
            ctx.strokeStyle = 'rgba(255,255,255,.95)';
            ctx.lineWidth = 1.6;
            ctx.stroke(p.r.path);
            ctx.lineDashOffset = 0; ctx.lineWidth = 1;
            if (p.d < p.r.length) {
                const [x, y] = head(p.r, p.d), glow = ctx.createRadialGradient(x, y, 0, x, y, 22);
                glow.addColorStop(0, 'rgba(255,208,46,1)'); glow.addColorStop(.25, 'rgba(255,208,46,.4)'); glow.addColorStop(1, 'rgba(255,208,46,0)');
                ctx.fillStyle = glow;
                ctx.fillRect(x - 22, y - 22, 44, 44);
            }
            return true;
        });
    };

    layout();
    const wake = loop(hero, draw);
    new ResizeObserver(() => { layout(); wake(); }).observe(canvas);

    let lastFire = 0;
    hero.addEventListener('pointermove', e => {
        const b = hero.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
        if (e.timeStamp - lastFire < 420) return;
        const near = routes.find(r => r.pts.some((p, i) => {
            const q = r.pts[i + 1];
            if (!q) return false;
            const dx = q[0] - p[0], dy = q[1] - p[1], k = clamp(((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
            return Math.hypot(p[0] + dx * k - x, p[1] + dy * k - y) < 34;
        }));
        if (near) { fire(near, 1.1); lastFire = e.timeStamp; }
    });
}

/* ---------- Name: letters lose weight near the pointer ---------- */

let letterIndex = 0;
const split = el => {
    const letters = [...el.textContent].map(ch => {
        const s = document.createElement('span');
        s.textContent = ch;
        s.style.setProperty('--i', letterIndex++);
        return s;
    });
    el.replaceChildren(...letters);
    return letters;
};
{
    const letters = $$('.name-line').flatMap(split).map(el => ({ el, now: 600, goal: 600 }));
    const wake = loop($('.name'), () => {
        let busy = false;
        for (const l of letters) {
            const d = l.goal - l.now;
            if (Math.abs(d) < 1) continue;
            l.now += d * 0.14; busy = true;
            l.el.style.fontWeight = Math.round(l.now);
        }
        return busy;
    });
    if (!calm) {
        hero.addEventListener('pointermove', e => {
            const boxes = letters.map(l => l.el.getBoundingClientRect()), reach = innerWidth * 0.16;
            letters.forEach((l, i) => {
                const b = boxes[i], dx = e.clientX - b.left - b.width / 2, dy = Math.max(0, Math.abs(e.clientY - b.top - b.height / 2) - b.height / 2);
                l.goal = 600 - 350 * Math.max(0, 1 - Math.hypot(dx, dy * 1.6) / reach);
            });
            wake();
        });
        hero.addEventListener('pointerleave', () => { letters.forEach(l => { l.goal = 600; }); wake(); });
    }
}

/* ---------- Scroll-driven type ---------- */

{
    const track = $('.align-track'), second = $('.align-b');
    const scatter = [[-.1, .5, -24], [.3, -.6, 18], [-.2, .9, 32], [.2, -.3, -40], [.4, .7, 14], [0, -.8, -18], [.3, .3, 48], [.5, -.5, -30], [.2, .8, 22], [.9, .1, 0]];
    const letters = calm ? [] : split($('.loose'));
    const reel = $$('.reel p').map(el => ({ el, speed: +el.dataset.speed }));
    const reelBox = $('.reel');
    let queued = false;
    const update = () => {
        queued = false;
        const box = track.getBoundingClientRect();
        if (box.bottom > 0 && box.top < innerHeight) {
            const p = clamp(-box.top / (box.height - innerHeight), 0, 1);
            letters.forEach((el, i) => {
                const t = clamp((p - 0.08 - i * 0.022) / 0.4, 0, 1), k = (1 - t) ** 3, [x, y, r] = scatter[i % scatter.length];
                el.style.transform = `translate(${x * k}em, ${y * k}em) rotate(${r * k}deg)`;
            });
            second.style.clipPath = `inset(-10% ${100 - clamp((p - 0.5) / 0.3, 0, 1) * 102}% -20% -2%)`;
        }
        const r = reelBox.getBoundingClientRect();
        if (r.bottom > 0 && r.top < innerHeight) reel.forEach(({ el, speed }) => { el.style.transform = `translate3d(${(innerHeight - r.top) * speed}px,0,0)`; });
    };
    if (!calm) {
        const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
        addEventListener('scroll', queue, { passive: true });
        addEventListener('resize', queue);
        update();
    }
}

/* ---------- Dock ---------- */

{
    const pill = $('.dock-pill'), links = $$('.dock a');
    let current = null;
    const place = () => {
        pill.style.opacity = current ? 1 : 0;
        if (current) { pill.style.width = `${current.offsetWidth}px`; pill.style.transform = `translateX(${current.offsetLeft}px)`; }
    };
    const seen = new IntersectionObserver(entries => entries.forEach(e => {
        if (!e.isIntersecting) return;
        current = links.find(a => a.hash === `#${e.target.id}`) || null;
        links.forEach(a => a.toggleAttribute('aria-current', a === current));
        current?.setAttribute('aria-current', 'true');
        place();
    }), { rootMargin: '-50% 0px -50% 0px' });
    $$('main > section').forEach(s => seen.observe(s));
    addEventListener('resize', place);
    document.fonts?.ready.then(place);
}

/* ---------- Cards: float up from below on scroll, bob, lean towards the pointer, can be tossed ---------- */

if (!calm) {
    const cards = $$('.card').map((el, i) => ({
        el, slot: el.closest('.slot'), rest: parseFloat(el.style.getPropertyValue('--r')) || 0,
        float: 'float' in el.dataset, toss: 'toss' in el.dataset, phase: i * 1.7, side: i % 2 ? 1 : -1, lag: 1 + (i % 3) * 0.22,
        k: null, seen: false, held: false, x: 0, y: 0, vx: 0, vy: 0, rx: 0, ry: 0, aimX: 0, aimY: 0,
    }));
    const live = new Set();
    let id = 0, prev = 0, scrollWas = scrollY, push = 0;

    const tick = now => {
        const dt = Math.min(2.5, (now - prev) / 16.7 || 1); prev = now;
        const vh = innerHeight, left = document.documentElement.scrollHeight - vh - scrollY;
        push += (clamp(scrollY - scrollWas, -60, 60) - push) * 0.12 * dt;
        scrollWas = scrollY;
        const tops = [...live].map(c => [c, c.slot.getBoundingClientRect().top]);
        for (const [c, top] of tops) {
            // 1 = waiting below the fold, 0 = landed. Cards near the page end land by the last scroll position.
            const land = Math.max(vh * 0.42, top - left);
            const goal = clamp((top - land) / Math.max(vh * 1.05 - land, 1), 0, 1);
            c.k = c.k === null ? goal : c.k + (goal - c.k) * (1 - 0.88 ** (dt / c.lag));
            const k = c.k * c.k * (3 - 2 * c.k), ease = 1 - 0.86 ** dt;
            if (!c.held) {
                c.vx = (c.vx - c.x * 0.045) * 0.86; c.vy = (c.vy - c.y * 0.045) * 0.86;
                c.x += c.vx * dt; c.y += c.vy * dt;
            }
            c.rx += (c.aimX - c.rx) * ease; c.ry += (c.aimY - c.ry) * ease;
            const bob = c.float ? Math.sin(now / 1100 + c.phase) * 7 * (1 - k) : 0;
            const sway = c.float ? Math.sin(now / 1500 + c.phase) * 0.7 : 0;
            c.el.style.transform = `translate3d(${(c.x + c.side * k * 70).toFixed(2)}px,${(c.y + bob + k * vh * 0.5 + push * (c.lag - 1) * 1.5).toFixed(2)}px,0) rotateX(${c.rx.toFixed(2)}deg) rotateY(${c.ry.toFixed(2)}deg) rotate(${(c.rest + sway + c.side * k * 16 + c.vx * 0.3).toFixed(2)}deg) scale(${(1 - k * 0.14).toFixed(3)})`;
        }
        id = live.size ? requestAnimationFrame(tick) : 0;
    };
    const watch = new IntersectionObserver(entries => {
        for (const e of entries) {
            const c = cards.find(c => c.slot === e.target);
            live[e.isIntersecting ? 'add' : 'delete'](c);
            c.el.classList.toggle('is-live', e.isIntersecting);
            if (!e.isIntersecting && e.boundingClientRect.top > 0) c.k = null;
        }
        if (live.size && !id) { prev = performance.now(); id = requestAnimationFrame(tick); }
    }, { rootMargin: '60% 0px 10% 0px' });

    cards.forEach(c => {
        watch.observe(c.slot);
        let from = null;
        const lean = c.el.classList.contains('project') ? 2 : 9;
        c.el.addEventListener('pointermove', e => {
            if (c.held) {
                const x = e.clientX - from[0], y = e.clientY - from[1];
                c.vx = x - c.x; c.vy = y - c.y; c.x = x; c.y = y;
            } else if (e.pointerType === 'mouse') {
                const b = c.slot.getBoundingClientRect();
                c.aimY = clamp((e.clientX - b.left) / b.width - 0.5, -.5, .5) * lean * 2;
                c.aimX = clamp((e.clientY - b.top) / b.height - 0.5, -.5, .5) * -lean * 2;
            }
        });
        c.el.addEventListener('pointerleave', () => { c.aimX = c.aimY = 0; });
        if (!c.toss) return;
        c.el.addEventListener('pointerdown', e => {
            if (e.pointerType !== 'mouse' || e.button) return;
            e.preventDefault();
            c.el.setPointerCapture(e.pointerId);
            from = [e.clientX - c.x, e.clientY - c.y];
            c.held = true; c.el.classList.add('is-held');
        });
        c.el.addEventListener('lostpointercapture', () => { c.held = false; c.el.classList.remove('is-held'); });
    });
}

/* ---------- Project demos ---------- */

const demos = {
    chat(el) {
        el.innerHTML = `<div class="chat" role="log" aria-label="Demo chat"><p>Hey, welcome to the group.</p><p class="me">Is this thing live?</p><p>This one is a toy. Say something anyway.</p></div>
            <form class="chat-form"><input aria-label="Message" placeholder="Write a message" maxlength="140" autocomplete="off"><button>Send</button></form>`;
        const log = $('.chat', el), input = $('input', el);
        const replies = ['Got it. In the real app, Socket.IO sends that to everyone in the group.', 'Nice. Messages there are stored in MongoDB.', 'You would also need to sign in first. That part uses JWT.', 'Open the live demo to try it with a friend.'];
        let n = 0;
        const add = (text, me) => {
            const p = document.createElement('p');
            p.textContent = text;
            if (me) p.className = 'me';
            log.append(p);
            while (log.children.length > 6) log.firstChild.remove();
        };
        $('form', el).addEventListener('submit', e => {
            e.preventDefault();
            const text = input.value.trim();
            if (!text) return;
            add(text, true);
            input.value = '';
            setTimeout(() => add(replies[n++ % replies.length]), 700);
        });
    },

    shop(el) {
        const items = [
            ['Soap', '<rect x="14" y="92" width="92" height="58" rx="20" fill="#ffffff"/><rect x="32" y="110" width="56" height="22" rx="11" fill="#2b4cff"/>'],
            ['Lotion', '<path d="M52 30h30v8H66v16H52z" fill="#0c1440"/><rect x="28" y="54" width="64" height="96" rx="14" fill="#2b4cff"/><rect x="28" y="88" width="64" height="30" fill="#ffffff"/>'],
            ['Candle', '<path d="M60 44c12 14 10 26 0 26s-12-12 0-26z" fill="#ffd02e"/><rect x="58" y="68" width="4" height="16" fill="#0c1440"/><rect x="20" y="82" width="80" height="68" rx="10" fill="#0c1440"/><rect x="20" y="104" width="80" height="24" fill="#ffffff"/>'],
        ];
        el.innerHTML = `<div class="shelf">${items.map(([name, art]) => `<button type="button" aria-label="Add ${name} to cart"><svg viewBox="0 0 120 152" aria-hidden="true">${art}</svg>Add ${name.toLowerCase()}</button>`).join('')}</div>
            <div class="cart"><span role="status">Your cart is empty. Pick something.</span><button type="button" hidden>Empty cart</button></div>`;
        const count = [0, 0, 0], status = $('[role=status]', el), clear = $('.cart button', el);
        const show = () => {
            const list = items.map(([name], i) => count[i] && `${count[i]} ${name.toLowerCase()}`).filter(Boolean).join(', ');
            status.textContent = list ? `In your cart: ${list}` : 'Your cart is empty. Pick something.';
            clear.hidden = !list;
        };
        $$('.shelf button', el).forEach((b, i) => b.addEventListener('click', () => { count[i]++; show(); }));
        clear.addEventListener('click', () => { count.fill(0); show(); });
    },

    social(el) {
        const heart = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5 4.2 12.7a5 5 0 0 1 7.1-7.1l.7.7.7-.7a5 5 0 0 1 7.1 7.1z"/></svg>';
        const post = (text, who) => {
            const div = document.createElement('div');
            div.className = 'post';
            div.innerHTML = `<strong></strong><p></p><button type="button" aria-pressed="false">${heart}<span>Like</span></button>`;
            $('strong', div).textContent = who;
            $('p', div).textContent = text;
            $('button', div).addEventListener('click', e => {
                const b = e.currentTarget, on = b.getAttribute('aria-pressed') !== 'true';
                b.setAttribute('aria-pressed', on);
                $('span', b).textContent = on ? 'Liked' : 'Like';
            });
            return div;
        };
        el.innerHTML = '<div class="feed"></div><form class="chat-form"><input aria-label="New post" placeholder="What is happening?" maxlength="100" autocomplete="off"><button>Post</button></form>';
        const feed = $('.feed', el), input = $('input', el);
        feed.append(post('Recruiters who scroll this far have excellent taste.', 'Demo account'), post('Press the heart. It is the whole point.', 'Demo account'));
        $('form', el).addEventListener('submit', e => {
            e.preventDefault();
            const text = input.value.trim();
            if (!text) return;
            feed.prepend(post(text, 'You'));
            feed.children[2]?.remove();
            input.value = '';
        });
    },

    algo(el) {
        el.innerHTML = '<canvas class="chart" role="img" aria-label="Candlestick chart of random prices with moving-average crossover signals"></canvas><div class="chart-bar"><span></span><button type="button" class="demo-btn">New run</button></div><p class="demo-note">Random prices. Triangles mark where a fast average crosses a slow one.</p>';
        const canvas = $('canvas', el), label = $('.chart-bar span', el);
        let bars = [], hover = -1, ctx, w, h;
        const average = (i, n) => { const s = bars.slice(Math.max(0, i - n + 1), i + 1); return s.reduce((a, b) => a + b.c, 0) / s.length; };
        const draw = () => {
            [ctx, w, h] = fit(canvas);
            const lo = Math.min(...bars.map(b => b.l)), hi = Math.max(...bars.map(b => b.h));
            const step = w / bars.length, y = v => 16 + (hi - v) / (hi - lo) * (h - 32);
            bars.forEach((b, i) => {
                const x = step * (i + .5), up = b.c >= b.o;
                ctx.globalAlpha = hover < 0 || hover === i ? 1 : .45;
                ctx.fillStyle = up ? '#ffffff' : '#0c1440';
                ctx.fillRect(x - .75, y(b.h), 1.5, y(b.l) - y(b.h));
                ctx.fillRect(x - step * .32, y(Math.max(b.o, b.c)), step * .64, Math.max(2, Math.abs(y(b.o) - y(b.c))));
            });
            ctx.globalAlpha = 1;
            [[4, '#0c1440'], [11, '#2b4cff']].forEach(([n, color]) => {
                ctx.beginPath();
                bars.forEach((_, i) => ctx[i ? 'lineTo' : 'moveTo'](step * (i + .5), y(average(i, n))));
                ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
            });
            for (let i = 11; i < bars.length; i++) {
                const now = average(i, 4) > average(i, 11), before = average(i - 1, 4) > average(i - 1, 11);
                if (now === before) continue;
                const x = step * (i + .5), s = now ? 1 : -1, at = now ? Math.min(h - 12, y(bars[i].l) + 8) : Math.max(12, y(bars[i].h) - 8);
                ctx.beginPath(); ctx.moveTo(x, at); ctx.lineTo(x - 6, at + 10 * s); ctx.lineTo(x + 6, at + 10 * s);
                ctx.fillStyle = now ? '#2b4cff' : '#0c1440'; ctx.fill();
            }
            label.textContent = hover < 0 ? 'Hover or tap a candle' : `Open ${bars[hover].o.toFixed(1)}, close ${bars[hover].c.toFixed(1)}`;
        };
        const run = () => {
            let p = 100, drift = 0;
            hover = -1;
            bars = Array.from({ length: 34 }, () => {
                drift = drift * .75 + (Math.random() - .5) * 3;
                const o = p, c = p = Math.max(20, p + drift + (Math.random() - .5) * 3);
                return { o, c, h: Math.max(o, c) + Math.random() * 2, l: Math.min(o, c) - Math.random() * 2 };
            });
            draw();
        };
        const aim = e => { hover = clamp(Math.floor((e.clientX - canvas.getBoundingClientRect().left) / w * bars.length), 0, bars.length - 1); draw(); };
        canvas.addEventListener('pointermove', aim);
        canvas.addEventListener('pointerdown', aim);
        canvas.addEventListener('pointerleave', () => { hover = -1; draw(); });
        $('button', el).addEventListener('click', run);
        run();
        let width = canvas.clientWidth;
        new ResizeObserver(() => { if (canvas.clientWidth && canvas.clientWidth !== width) { width = canvas.clientWidth; draw(); } }).observe(canvas);
    },
};
{
    const near = new IntersectionObserver(entries => entries.forEach(e => {
        if (!e.isIntersecting) return;
        near.unobserve(e.target);
        const el = $('.demo', e.target);
        demos[el.dataset.demo](el);
    }), { rootMargin: '100% 0px' });
    $$('.project-cards .slot').forEach(slot => near.observe(slot));
}

/* ---------- Contact: a field of code tags that lights up around the pointer ---------- */

{
    const section = $('.contact'), canvas = $('.pattern');
    const unit = new Path2D('M34 22 6 50l28 28M94 22l28 28-28 28M74 12 54 88');   // </>
    let ctx, w, h, tiles = [], size, pointer = null, waveAt = 0;
    const layout = () => {
        [ctx, w, h] = fit(canvas);
        size = w < 700 ? 58 : 84;
        tiles = [];
        for (let y = size * .2; y < h; y += size) for (let x = size * .2; x < w; x += size) tiles.push({ x, y, v: 0 });
    };
    const draw = t => {
        waveAt ||= t;
        const front = (t - waveAt) * 1.1;
        let busy = !calm && front < w + h + 400;
        ctx.clearRect(0, 0, w, h);
        for (const tile of tiles) {
            const cx = tile.x + size * .35, cy = tile.y + size * .3;
            let goal = pointer ? clamp(1.15 - Math.hypot(pointer[0] - cx, pointer[1] - cy) / (size * 3), 0, 1) : 0;
            if (!calm) goal = Math.max(goal, clamp(1 - Math.abs(front - cx - cy) / 220, 0, 1) * .8);
            tile.v += (goal - tile.v) * (goal > tile.v ? .22 : .045);
            if (Math.abs(goal - tile.v) > .004) busy = true;
            ctx.save();
            ctx.translate(tile.x, tile.y);
            ctx.scale(size * .0056, size * .0056);
            ctx.strokeStyle = tile.v > .02 ? `rgba(255,208,46,${.14 + tile.v * (w < 700 ? .35 : .6)})` : 'rgba(255,255,255,.14)';
            ctx.lineWidth = 9; ctx.lineCap = ctx.lineJoin = 'round';
            ctx.stroke(unit);
            ctx.restore();
        }
        return busy;
    };
    layout();
    const wake = loop(canvas, draw);
    new ResizeObserver(() => { layout(); wake(); }).observe(canvas);
    const aim = e => { const b = canvas.getBoundingClientRect(); pointer = [e.clientX - b.left, e.clientY - b.top]; wake(); };
    section.addEventListener('pointermove', aim);
    section.addEventListener('pointerdown', aim);
    section.addEventListener('pointerleave', () => { pointer = null; wake(); });
}
