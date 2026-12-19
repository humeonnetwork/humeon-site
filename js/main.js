/* ==========================================================================
   HUMEON Partners — interactions
   No dependencies. One requestAnimationFrame loop drives every scroll-linked
   effect; everything degrades to a static page with reduced motion or no JS.
   ========================================================================== */
(() => {
  'use strict';
  window.__hp = true;

  const doc = document.documentElement;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOutExpo = (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

  let vh = window.innerHeight;
  let vw = window.innerWidth;

  /* ───────── Split headings into words ───────── */
  function splitWords(el) {
    let n = 0;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach((node) => {
      const frag = document.createDocumentFragment();
      node.textContent.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
        const w = document.createElement('span');
        const wi = document.createElement('span');
        w.className = 'w';
        wi.className = 'wi';
        wi.style.setProperty('--n', n++);
        wi.textContent = part;
        w.appendChild(wi);
        frag.appendChild(w);
      });
      node.parentNode.replaceChild(frag, node);
    });
    el.classList.add('is-split');
  }
  if (!reduce) $$('[data-split]').forEach(splitWords);

  /* ───────── Marquee: duplicate items for a seamless loop ───────── */
  $$('[data-marquee] .marquee__track').forEach((track) => {
    Array.from(track.children).forEach((li) => {
      const clone = li.cloneNode(true);
      clone.setAttribute('aria-hidden', 'true');
      track.appendChild(clone);
    });
  });

  /* ───────── Preloader ───────── */
  function runPreloader(done) {
    const el = $('#preloader');
    if (!el || reduce) {
      if (el) el.classList.add('is-gone');
      done();
      return;
    }
    doc.classList.add('is-loading');
    const bar = $('#preloaderBar');
    const count = $('#preloaderCount');
    let seen = false;
    try { seen = sessionStorage.getItem('hp-seen') === '1'; } catch (e) { /* private mode */ }
    const minTime = seen ? 750 : 1800;
    const t0 = performance.now();
    let loaded = document.readyState === 'complete';
    let finished = false;
    let p = 0;

    if (!loaded) window.addEventListener('load', () => { loaded = true; }, { once: true });
    setTimeout(() => { loaded = true; }, 3200);

    function finish() {
      if (finished) return;
      finished = true;
      bar.style.transform = 'scaleX(1)';
      count.textContent = '100';
      try { sessionStorage.setItem('hp-seen', '1'); } catch (e) { /* ignore */ }
      setTimeout(() => {
        el.classList.add('is-done');
        doc.classList.remove('is-loading');
        setTimeout(done, 380);
        setTimeout(() => el.classList.add('is-gone'), 1400);
      }, 200);
    }

    (function step(now) {
      if (finished) return;
      const timeP = clamp((now - t0) / minTime);
      const target = loaded ? timeP : Math.min(timeP, 0.9);
      p += (target - p) * 0.14;
      if (target === 1 && 1 - p < 0.006) p = 1;
      bar.style.transform = `scaleX(${p})`;
      count.textContent = String(Math.round(p * 100));
      if (p < 1) requestAnimationFrame(step); else finish();
    })(t0);

    // Hidden tabs don't fire rAF — never leave the curtain down.
    setTimeout(finish, 5200);
  }

  /* ───────── Reveal on scroll ───────── */
  function initReveals() {
    $$('[data-stagger]').forEach((parent) => {
      $$('[data-reveal]', parent).forEach((el, i) => el.style.setProperty('--d', `${i * 90}ms`));
    });
    $$('[data-delay]').forEach((el) => el.style.setProperty('--d', `${el.dataset.delay}ms`));

    const targets = $$('[data-reveal], .is-split');
    if (!('IntersectionObserver' in window)) { targets.forEach((el) => el.classList.add('in')); return; }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('in');
        io.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    targets.forEach((el) => io.observe(el));
  }

  /* ───────── Count-up numbers ───────── */
  function initCounters() {
    const els = $$('[data-count]');
    if (reduce || !('IntersectionObserver' in window)) return;
    els.forEach((el) => { el.textContent = (0).toFixed(Number(el.dataset.decimals || 0)); });
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        io.unobserve(entry.target);
        const el = entry.target;
        const end = parseFloat(el.dataset.count);
        const dec = Number(el.dataset.decimals || 0);
        const t0 = performance.now();
        const dur = 1700;
        (function tick(now) {
          const t = clamp((now - t0) / dur);
          el.textContent = (end * easeOutExpo(t)).toFixed(dec);
          if (t < 1) requestAnimationFrame(tick); else el.textContent = end.toFixed(dec);
        })(t0);
      });
    }, { threshold: 0.6 });
    els.forEach((el) => io.observe(el));
  }

  /* ───────── Header: nav pill, active link, hide on scroll, mobile menu ───────── */
  const header = $('#header');
  const nav = $('#nav');
  const pill = $('.nav__pill');
  const navLinks = $$('[data-nav]');
  const burger = $('#burger');
  const menu = $('#mobileMenu');
  let menuOpen = false;

  function movePill(link) {
    if (!pill) return;
    if (!link) { pill.style.opacity = '0'; return; }
    pill.style.opacity = '1';
    pill.style.width = `${link.offsetWidth}px`;
    pill.style.transform = `translateX(${link.offsetLeft}px)`;
  }
  navLinks.forEach((a) => a.addEventListener('mouseenter', () => movePill(a)));
  if (nav) nav.addEventListener('mouseleave', () => movePill($('.nav a.is-active')));

  function initActiveNav() {
    if (!('IntersectionObserver' in window)) return;
    const map = new Map(navLinks.map((a) => [a.getAttribute('href').slice(1), a]));
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        navLinks.forEach((a) => a.classList.remove('is-active'));
        const link = map.get(entry.target.id);
        if (link) link.classList.add('is-active');
        if (nav && !nav.matches(':hover')) movePill(link || null);
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    $$('main section[id], .hero').forEach((s) => io.observe(s));
  }

  function setMenu(open) {
    menuOpen = open;
    menu.classList.toggle('is-open', open);
    menu.setAttribute('aria-hidden', String(!open));
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    doc.style.overflow = open ? 'hidden' : '';
  }
  if (burger && menu) {
    burger.addEventListener('click', () => setMenu(!menuOpen));
    $$('a', menu).forEach((a) => a.addEventListener('click', () => setMenu(false)));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menuOpen) setMenu(false); });
  }

  let lastScrollY = window.scrollY;
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    if (Math.abs(y - lastScrollY) > 6) {
      header.classList.toggle('is-hidden', y > lastScrollY && y > 700 && !menuOpen);
      lastScrollY = y;
    }
  }, { passive: true });

  /* ───────── Scroll engine ───────── */
  const hero = $('.hero');
  const heroInner = $('#heroInner');
  const progressBar = $('#scrollProgress');
  const driftEls = $$('[data-drift]').map((el) => ({ el, speed: parseFloat(el.dataset.drift) }));
  const hscrollEls = $$('[data-hscroll]').map((el) => ({ el, speed: parseFloat(el.dataset.hscroll) }));
  const layers = $$('[data-depth]').map((el) => ({ el, depth: parseFloat(el.dataset.depth) }));
  let parallaxEls = [];
  let heroPinned = false;
  let heroH = 0;

  const gap = $('#gap');
  const gapPin = $('.gap__pin');
  const board = $('#board');
  const boardFrame = $('.board__frame');
  const boardDone = $('#boardDone');
  const gapMeter = $('#gapMeter');
  const chips = $$('.chip').map((el, i) => ({
    el, i, x: parseFloat(el.dataset.x), y: parseFloat(el.dataset.y), r: parseFloat(el.dataset.r), done: false,
  }));
  let gapPinned = false;
  let boardP = reduce ? 1 : 0;

  const svcCards = $$('.svc');
  let stackSticky = false;

  const stepsEl = $('#steps');
  const stepsFill = $('.steps__line i');
  const stepEls = $$('.step');

  function measure() {
    vh = window.innerHeight;
    vw = window.innerWidth;
    const y = window.scrollY;

    parallaxEls = $$('[data-parallax]').map((el) => {
      const prev = el.style.transform;
      el.style.transform = 'none';
      const r = el.getBoundingClientRect();
      el.style.transform = prev;
      return { el, speed: parseFloat(el.dataset.parallax), mid: r.top + y + r.height / 2 };
    });

    if (hero) {
      // Pin the hero once its bottom edge meets the viewport bottom, so the
      // page slides over it whatever the hero's height.
      heroH = hero.offsetHeight;
      heroPinned = !reduce;
      hero.classList.toggle('hero--pin', heroPinned);
      hero.style.top = heroPinned ? `${Math.min(0, vh - heroH)}px` : '';
      if (!heroPinned && heroInner) { heroInner.style.transform = ''; heroInner.style.opacity = ''; }
    }
    gapPinned = !!gapPin && getComputedStyle(gapPin).position === 'sticky';
    stackSticky = svcCards.length > 0 && getComputedStyle(svcCards[0]).position === 'sticky';
    if (!stackSticky) svcCards.forEach((c) => { c.style.transform = ''; c.style.setProperty('--dim', '0'); });
    movePill($('.nav a.is-active'));
    dirty = true;
  }

  function updateBoard() {
    if (!gap || !board) return false;
    let target;
    if (reduce) {
      target = 1;
    } else if (gapPinned) {
      const r = gap.getBoundingClientRect();
      target = clamp((-r.top / (r.height - vh) - 0.06) / 0.74);
    } else {
      const r = board.getBoundingClientRect();
      target = clamp((vh * 0.92 - r.top) / (vh * 0.7));
    }
    boardP = reduce ? target : lerp(boardP, target, 0.13);
    if (Math.abs(boardP - target) < 0.0006) boardP = target;

    const kx = vw < 700 ? 0.12 : 0.55;
    const ky = vw < 700 ? 0.7 : 1.35;
    const kr = vw < 700 ? 0.5 : 1;
    const spread = 0.04;
    const span = 1 - spread * (chips.length - 1);
    let doneCount = 0;

    chips.forEach((c) => {
      const local = clamp((boardP - c.i * spread) / span);
      const inv = 1 - easeInOut(local);
      c.el.style.transform = `translate3d(${(c.x * kx * inv).toFixed(2)}px, ${(c.y * ky * inv).toFixed(2)}px, 0) rotate(${(c.r * kr * inv).toFixed(2)}deg)`;
      const isDone = local > 0.9;
      if (isDone) doneCount++;
      if (isDone !== c.done) { c.done = isDone; c.el.classList.toggle('is-done', isDone); }
    });

    boardFrame.style.setProperty('--p', clamp((boardP - 0.5) / 0.4).toFixed(3));
    if (boardDone) boardDone.textContent = String(doneCount);
    if (gapMeter) gapMeter.style.transform = `scaleX(${boardP.toFixed(3)})`;
    gap.classList.toggle('is-ordered', boardP > 0.86);
    return boardP !== target;
  }

  function updateStack() {
    if (!stackSticky || reduce) return;
    svcCards.forEach((card, i) => {
      const next = svcCards[i + 1];
      if (!next) return;
      const stickTop = 96 + (i + 1) * 16;
      const p = clamp((vh - next.getBoundingClientRect().top) / (vh - stickTop));
      card.style.transform = `scale(${(1 - p * 0.055).toFixed(4)})`;
      card.style.setProperty('--dim', (p * 0.3).toFixed(3));
    });
  }

  function updateSteps() {
    if (!stepsEl) return;
    const r = stepsEl.getBoundingClientRect();
    if (r.bottom < -100 || r.top > vh + 100) return;
    const trigger = vh * 0.62;
    stepsFill.style.setProperty('--p', clamp((trigger - r.top - 30) / (r.height - 60)).toFixed(3));
    stepEls.forEach((s) => s.classList.toggle('is-active', reduce || s.getBoundingClientRect().top + 52 < trigger));
  }

  let sy = window.scrollY;
  let lastSy = -1;
  let dirty = true;
  let mx = 0, my = 0, tmx = 0, tmy = 0;

  function frame() {
    const y = window.scrollY;
    sy = reduce ? y : lerp(sy, y, 0.11);
    if (Math.abs(y - sy) < 0.08) sy = y;
    mx = lerp(mx, tmx, 0.07);
    my = lerp(my, tmy, 0.07);
    const mouseMoving = Math.abs(mx - tmx) > 0.0005 || Math.abs(my - tmy) > 0.0005;

    if (sy !== lastSy || dirty) {
      dirty = false;
      lastSy = sy;

      const max = doc.scrollHeight - vh;
      if (progressBar) progressBar.style.transform = `scaleX(${max > 0 ? clamp(y / max) : 0})`;

      if (hero) {
        const off = sy > heroH * 1.08;
        hero.classList.toggle('hero--off', off);
        if (!off && !reduce) {
          driftEls.forEach(({ el, speed }) => { el.style.transform = `translate3d(0, ${(sy * speed).toFixed(2)}px, 0)`; });
          if (heroPinned && heroInner) {
            const p = clamp((sy - Math.max(0, heroH - vh)) / vh);
            heroInner.style.opacity = String(clamp(1 - p * 1.35));
            heroInner.style.transform = `translate3d(0, ${(-p * 80).toFixed(2)}px, 0) scale(${(1 - p * 0.06).toFixed(4)})`;
          }
        }
      }

      if (!reduce) {
        const center = sy + vh / 2;
        parallaxEls.forEach(({ el, speed, mid }) => {
          const d = mid - center;
          if (Math.abs(d) > vh * 1.6) return;
          el.style.transform = `translate3d(0, ${(d * speed).toFixed(2)}px, 0)`;
        });
        hscrollEls.forEach(({ el, speed }) => {
          const r = el.parentElement.getBoundingClientRect();
          if (r.bottom < -200 || r.top > vh + 200) return;
          el.style.transform = `translate3d(${((vh - r.top) * speed).toFixed(2)}px, 0, 0)`;
        });
      }

      if (updateBoard()) dirty = true;
      updateStack();
      updateSteps();
    }

    if (mouseMoving && !reduce) {
      layers.forEach(({ el, depth }) => {
        el.style.transform = `translate3d(${(-mx * depth).toFixed(2)}px, ${(-my * depth).toFixed(2)}px, 0)`;
      });
    }
    requestAnimationFrame(frame);
  }

  /* ───────── Pointer effects ───────── */
  function initPointer() {
    if (!fine || reduce) return;

    if (hero) {
      hero.addEventListener('mousemove', (e) => {
        tmx = (e.clientX / vw - 0.5) * 2;
        tmy = (e.clientY / vh - 0.5) * 2;
      });
      hero.addEventListener('mouseleave', () => { tmx = 0; tmy = 0; });
    }

    $$('[data-tilt]').forEach((el) => {
      el.addEventListener('mousemove', (e) => {
        const r = el.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5;
        const py = (e.clientY - r.top) / r.height - 0.5;
        el.style.transitionDuration = '.2s';
        el.style.transform = `perspective(900px) rotateX(${(-py * 7).toFixed(2)}deg) rotateY(${(px * 7).toFixed(2)}deg) translateY(-4px)`;
      });
      el.addEventListener('mouseleave', () => { el.style.transitionDuration = ''; el.style.transform = ''; });
    });

    $$('.spot').forEach((el) => {
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        el.style.setProperty('--mx', `${e.clientX - r.left}px`);
        el.style.setProperty('--my', `${e.clientY - r.top}px`);
      });
    });

    $$('[data-magnetic]').forEach((el) => {
      el.addEventListener('mousemove', (e) => {
        const r = el.getBoundingClientRect();
        const x = e.clientX - (r.left + r.width / 2);
        const y = e.clientY - (r.top + r.height / 2);
        el.style.transform = `translate(${(x * 0.2).toFixed(1)}px, ${(y * 0.28).toFixed(1)}px)`;
      });
      el.addEventListener('mouseleave', () => { el.style.transform = ''; });
    });
  }

  /* ───────── Calendar: link cards and timeline markers ───────── */
  function initCalendar() {
    const linked = $$('[data-cal]');
    const set = (key, on) => linked.forEach((el) => { if (el.dataset.cal === key) el.classList.toggle('is-hot', on); });
    linked.forEach((el) => {
      el.addEventListener('mouseenter', () => set(el.dataset.cal, true));
      el.addEventListener('mouseleave', () => set(el.dataset.cal, false));
    });
  }

  /* ───────── Platform filter ───────── */
  function initFilters() {
    const buttons = $$('.filter');
    const tiles = $$('.tile');
    buttons.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.classList.contains('is-active')));
      btn.addEventListener('click', () => {
        const cat = btn.dataset.filter;
        buttons.forEach((b) => { b.classList.toggle('is-active', b === btn); b.setAttribute('aria-pressed', String(b === btn)); });
        tiles.forEach((tile, i) => {
          tile.style.transitionDelay = `${i * 18}ms`;
          tile.classList.toggle('is-out', cat !== 'all' && tile.dataset.cat !== cat);
        });
        setTimeout(() => tiles.forEach((t) => { t.style.transitionDelay = ''; }), 700);
      });
    });
  }

  /* ───────── FAQ accordion ───────── */
  function initAccordion() {
    const items = $$('.acc__item');
    items.forEach((item, i) => {
      const btn = $('.acc__q', item);
      const panel = $('.acc__a', item);
      const id = `faq-${i + 1}`;
      panel.id = id;
      btn.setAttribute('aria-controls', id);
      btn.addEventListener('click', () => {
        const open = !item.classList.contains('is-open');
        items.forEach((other) => {
          other.classList.remove('is-open');
          $('.acc__q', other).setAttribute('aria-expanded', 'false');
        });
        item.classList.toggle('is-open', open);
        btn.setAttribute('aria-expanded', String(open));
      });
    });
    if (items[0]) { items[0].classList.add('is-open'); $('.acc__q', items[0]).setAttribute('aria-expanded', 'true'); }
  }

  /* ───────── Contact form (FormSubmit, AJAX with native fallback) ───────── */
  function initForm() {
    const form = $('#contactForm');
    if (!form) return;
    const success = $('#formSuccess');
    const errorEl = $('.form__error', form);
    const label = $('.btn__label', form);
    const fields = $$('[required]', form);

    fields.forEach((f) => f.addEventListener('input', () => {
      if (f.checkValidity()) f.closest('.field').classList.remove('is-invalid');
    }));

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      let firstBad = null;
      fields.forEach((f) => {
        const ok = f.checkValidity();
        f.closest('.field').classList.toggle('is-invalid', !ok);
        if (!ok && !firstBad) firstBad = f;
      });
      if (firstBad) {
        errorEl.textContent = 'Please complete the highlighted fields.';
        errorEl.hidden = false;
        firstBad.focus();
        return;
      }
      errorEl.hidden = true;
      if (form.elements._honey && form.elements._honey.value) return;

      const payload = {};
      new FormData(form).forEach((value, key) => {
        if (key === '_honey' || key === '_captcha') return;
        payload[key] = payload[key] ? `${payload[key]}, ${value}` : value;
      });

      form.classList.add('is-sending');
      label.textContent = 'Sending…';
      try {
        const res = await fetch(form.action.replace('formsubmit.co/', 'formsubmit.co/ajax/'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(payload),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || String(json.success) === 'false') throw new Error(json.message || 'Request failed');
        form.hidden = true;
        success.hidden = false;
      } catch (err) {
        // Network or CORS trouble: fall back to a standard form post.
        HTMLFormElement.prototype.submit.call(form);
      }
    });
  }

  /* ───────── Boot ───────── */
  const yearEl = $('#year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  initCalendar();
  initFilters();
  initAccordion();
  initForm();
  initPointer();
  measure();
  requestAnimationFrame(frame);

  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(measure, 150); });
  window.addEventListener('load', measure);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);

  runPreloader(() => {
    doc.classList.add('is-ready');
    initReveals();
    initCounters();
    initActiveNav();
  });
})();
