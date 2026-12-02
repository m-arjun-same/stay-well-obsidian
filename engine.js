/* engine.js — own implementation of the traced String-engine behaviours:
   smooth virtual scroll (wheel impulse -> target, rAF lerp, velocityThreshold .1),
   char splitter (-s-char/-s-word, --char-index, 27ms stagger, blur .05em),
   --progress / --progress-slice driver, string-lazy images, sequences
   (places 7, objects 4, updates 5), cursor lerp, header colour/state. */
(function () {
  'use strict';
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };

  /* ---------- splitter ---------- */
  $$('[string-split]').forEach(function (el) {
    if (el.dataset.splitDone) return; el.dataset.splitDone = '1';
    var walk = function (node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          var frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach(function (part) {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
            var w = document.createElement('span'); w.className = '-s-word';
            part.split('').forEach(function (ch) {
              var c = document.createElement('span'); c.className = '-s-char';
              c.textContent = ch; frag.appendChild(w); w.appendChild(c);
            });
          });
          node.replaceChild(frag, n);
        } else if (n.nodeType === 1 && n.tagName !== 'BR') walk(n);
      });
    };
    walk(el);
  });
  $$('.-s-char').forEach(function (c, i, all) {
    var parent = c.closest('[string-split]');
    var idx = Array.prototype.indexOf.call(parent.querySelectorAll('.-s-char'), c);
    c.style.setProperty('--char-index', idx);
    c.style.setProperty('--char-total', parent.querySelectorAll('.-s-char').length);
  });

  /* ---------- lazy images ---------- */
  var lazyIO = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (!e.isIntersecting) return;
      var img = e.target, src = img.getAttribute('string-lazy');
      if (src) { img.src = src; img.removeAttribute('string-lazy'); }
      img.addEventListener('load', function () { img.classList.add('-ld'); });
      if (img.complete && img.naturalWidth) img.classList.add('-ld');
      lazyIO.unobserve(img);
    });
  }, { rootMargin: '600px 0px' });
  $$('img[string-lazy]').forEach(function (i) { lazyIO.observe(i); });
  $$('img:not([string-lazy])').forEach(function (i) {
    if (i.complete) i.classList.add('-ld'); else i.addEventListener('load', function () { i.classList.add('-ld'); });
  });

  /* ---------- enter-viewport reveals + progress driver ---------- */
  var enterIO = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('-inview'); enterIO.unobserve(e.target); } });
  }, { threshold: .12 });
  $$('[string-enter-vp]').forEach(function (el) { enterIO.observe(el); });
  $$('[string-split]').forEach(function (el) {
    new IntersectionObserver(function (es, io) {
      es.forEach(function (e) { if (e.isIntersecting) { el.classList.add('-inview'); io.disconnect(); } });
    }, { threshold: .2 }).observe(el);
  });

  var progressEls = $$('[string-parallax], .c-places .sticky-container, .c-objects .sequence, .c-objects .sticky-container-1');
  function driveProgress(y) {
    progressEls.forEach(function (el) {
      var r = el.getBoundingClientRect();
      var p = Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight + r.height)));
      el.style.setProperty('--progress', p.toFixed(4));
      el.style.setProperty('--progress-slice', Math.floor(p * 7));
    });
    /* objects sequence: active wrapper follows progress slices */
    var seq = $('#objSeq');
    if (seq) {
      var r2 = seq.getBoundingClientRect();
      var p2 = Math.min(1, Math.max(0, (innerHeight * .85 - r2.top) / (r2.height || 1)));
      var step = Math.min(3, Math.floor(p2 * 4));
      $$('.object-wrapper', seq).forEach(function (w, i) {
        w.classList.toggle('-active', i === step);
        w.classList.toggle('-under', i < step);
      });
      var names = ['(I) Assessment', '(II) Hands-On Care', '(III) Pelvic Health', '(IV) Sports Rehab'];
      var imgs = ['images/clinic/assessment.jpg', 'images/clinic/hands-on.jpg', 'images/clinic/pelvic.jpg', 'images/clinic/sports.jpg'];
      var nm = $('#objName'), nu = $('#objNum'), di = $('#objDetailImg');
      if (nm && nm.textContent !== names[step]) nm.textContent = names[step];
      if (nu) nu.textContent = step + 1;
      if (di && di.getAttribute('src') !== imgs[step]) di.setAttribute('src', imgs[step]);
      $$('.how-step').forEach(function (s2, i) { s2.classList.toggle('-on', i === step); });
      $$('#stepTiles img').forEach(function (t2, i) { t2.classList.toggle('-on', i === step); });
      var hf = $('#howFill'); if (hf) hf.style.height = ((step + 1) * 25) + '%';
    }
    /* places sequence: scroll-sliced step inside its sticky range */
    var pc = $('.c-places .sticky-container');
    if (pc) {
      var r3 = pc.getBoundingClientRect();
      var p3 = Math.min(1, Math.max(0, -r3.top / Math.max(1, r3.height - innerHeight * .4)));
      setPlace(Math.min(6, Math.floor(p3 * 7)), true);
    }
  }

  /* ---------- smooth virtual scroll (traced: impulse, lerp, threshold .1) ---------- */
  var target = scrollY, current = scrollY, lastSetY = -1, force = 0, running = false, stopT = 0;
  /* fail-safe: any engine error permanently hands scrolling back to the browser.
     The smooth wheel is a luxury; scrolling itself must never depend on it. */
  var hijackOff = false, progressDead = false;
  function safeProgress(y) {
    if (progressDead) return;
    try { driveProgress(y); } catch (e) { progressDead = true; hijackOff = true; }
  }
  addEventListener('error', function () { hijackOff = true; });
  var fine = matchMedia('(pointer:fine)').matches;
  function loop() {
    var diff = target - current;
    force = diff * .085;
    if (Math.abs(diff) < .1 && Math.abs(force) < .1) {
      running = false; stopT = performance.now();
      if (Math.abs(diff) > .01) { current = target; lastSetY = Math.round(current); scrollTo(0, current); }
      safeProgress(current); return;
    }
    current += force;
    lastSetY = Math.round(current);
    scrollTo(0, current);
    safeProgress(current);
    if (hijackOff) { running = false; return; }
    requestAnimationFrame(loop);
  }
  function kick() { if (!running) { running = true; requestAnimationFrame(loop); } }
  if (fine) {
    addEventListener('wheel', function (e) {
      if (hijackOff) return;
      if (e.ctrlKey || document.body.classList.contains('-menu-open')) return;
      e.preventDefault();
      target = Math.min(document.body.scrollHeight - innerHeight, Math.max(0, target + e.deltaY));
      document.documentElement.classList.add(e.deltaY > 0 ? '-scrolling-forward' : '-scrolling-backward');
      kick();
    }, { passive: false });
    addEventListener('scroll', function () {
      if (running || performance.now() - stopT < 200) return;
      if (Math.abs(scrollY - lastSetY) > 2) { target = scrollY; current = scrollY; safeProgress(scrollY); }
    }, { passive: true });
  } else {
    addEventListener('scroll', function () { safeProgress(scrollY); }, { passive: true });
  }
  /* ---------- header state + colour ---------- */
  var header = $('#siteHeader');
  var sections = $$('[data-header-color]');
  addEventListener('scroll', function () {
    header.classList.toggle('-scrolled', scrollY > innerHeight * .6);
    var darkText = false;
    sections.forEach(function (s) {
      var r = s.getBoundingClientRect();
      if (r.top <= innerHeight * .3 && r.bottom >= innerHeight * .3) darkText = s.dataset.headerColor === 'dark';
    });
    header.classList.toggle('-dark', darkText);
  }, { passive: true });

  /* ---------- places sequence (7) ---------- */
  var placeNames = ['Physiotherapy', 'Registered Massage', 'Pelvic Health', 'Post-Surgical Rehab', 'Sports Rehab', 'TMJ & Headache Care', 'Chronic Pain Care'];
  var placeIdx = 3, placeLock = false;
  var placeFigs = $$('#placeSeq figure');
  function setPlace(i, fromScroll) {
    if (fromScroll && placeLock) return;
    i = (i + 7) % 7;
    if (i === placeIdx && fromScroll) { /* still sync figures */ }
    placeIdx = i;
    placeFigs.forEach(function (f, j) { f.classList.toggle('-on', j === i); });
    var nm = $('#placeName'), nu = $('#placeNum');
    if (nm) nm.textContent = placeNames[i];
    if (nu) nu.textContent = i + 1;
  }
  setPlace(3);
  function manualPlace(i) {
    placeLock = true; setPlace(i);
    setTimeout(function () { placeLock = false; }, 1600);
  }
  var pb = $('#placePrev'), nb = $('#placeNext');
  if (pb) pb.addEventListener('click', function () { manualPlace(placeIdx - 1); });
  if (nb) nb.addEventListener('click', function () { manualPlace(placeIdx + 1); });

  /* ---------- cursor lerp (traced: smoothedX/Y, snap when settled) ---------- */
  var cur = $('#cursor');
  if (cur && fine) {
    var cx = -100, cy = -100, sx = -100, sy = -100;
    addEventListener('pointermove', function (e) { cx = e.clientX; cy = e.clientY; }, { passive: true });
    (function cl() {
      sx += (cx - sx) * .18; sy += (cy - sy) * .18;
      if (Math.abs(cx - sx) < .1) sx = cx;
      if (Math.abs(cy - sy) < .1) sy = cy;
      cur.style.transform = 'translate(' + (sx - 7) + 'px,' + (sy - 7) + 'px)';
      requestAnimationFrame(cl);
    })();
  }

  /* ---------- menu overlay + booking ---------- */
  var overlay = $('#menuOverlay'), menuBtn = $('#menuBtn');
  function toggleMenu(open) {
    overlay.classList.toggle('-open', open);
    overlay.setAttribute('aria-hidden', open ? 'false' : 'true');
    document.body.classList.toggle('-menu-open', open);
    menuBtn.querySelector('.text').textContent = open ? 'Close' : 'Menu';
  }
  if (menuBtn) menuBtn.addEventListener('click', function () { toggleMenu(!overlay.classList.contains('-open')); });
  $$('a', overlay).forEach(function (a) { a.addEventListener('click', function () { toggleMenu(false); }); });

  function goBook() {
    var a = $('#admission');
    if (a) { target = a.offsetTop; current = scrollY; kick(); a.scrollIntoView({ behavior: 'smooth' }); }
  }
  $$('[data-book]').forEach(function (b) { b.addEventListener('click', goBook); });
  $$('a[href^="#"]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      var id = a.getAttribute('href');
      var map = { '#places': '.c-places', '#services': '.c-objects', '#people': '.c-people', '#about': '.c-places-after', '#admission': '.c-admission', '#top': '.c-welcome' };
      var sel = map[id]; if (!sel) return;
      var t = $(sel); if (!t) return;
      e.preventDefault(); target = t.offsetTop; kick(); t.scrollIntoView({ behavior: 'smooth' });
    });
  });

  /* ---------- form -> WhatsApp (general enquiries only) ---------- */
  var form = $('#bookForm');
  if (form) {
    $$('.field input, .field textarea', form).forEach(function (inp) {
      inp.addEventListener('input', function () { inp.closest('.field').classList.toggle('-filled', !!inp.value); });
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var fd = new FormData(form);
      var name = (fd.get('name') || '').toString().trim();
      var city = (fd.get('city') || '').toString().trim();
      var msg = (fd.get('msg') || '').toString().trim();
      var err = $('.validation', form);
      if (!name) { $('.field.name .validation', form).textContent = 'Please add your name.'; return; }
      if (!fd.get('agree')) { $('.agreement .validation', form).textContent = 'Please confirm to continue.'; return; }
      var text = 'Hello Stay Well, I would like to book a visit.\nName: ' + name + (city ? '\nCity: ' + city : '') + (msg ? '\nMessage: ' + msg : '');
      open('https://wa.me/16478915272?text=' + encodeURIComponent(text), '_blank');
    });
  }

  /* ---------- updates wordmark hero: fit, entrance, fan tilt ---------- */
  var updSec = $('.c-updates'), updWord = $('.upd-word', updSec), updFan = $('#updFan');
  if (updSec && updWord) {
    var fitWord = function () {
      updWord.style.fontSize = '100px';
      var w = updWord.scrollWidth;
      if (w > 0) updWord.style.fontSize = (100 * updSec.clientWidth * 0.98 / w) + 'px';
    };
    fitWord();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitWord);
    var fitT; addEventListener('resize', function () { clearTimeout(fitT); fitT = setTimeout(fitWord, 120); });
    new IntersectionObserver(function (es, io) {
      es.forEach(function (e) { if (e.isIntersecting) { updSec.classList.add('-inview'); io.disconnect(); } });
    }, { threshold: .25 }).observe(updSec);
    var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (updFan && fine && !RM) {
      var tx = 0, ty = 0, gx = 0, gy = 0, tiltRun = false;
      var tiltLoop = function () {
        gx += (tx - gx) * .07; gy += (ty - gy) * .07;
        updFan.style.transform = 'rotateY(' + (gx * 3.5) + 'deg) rotateX(' + (-gy * 2.5) + 'deg) translate(' + (gx * 14) + 'px,' + (gy * 10) + 'px)';
        updSec.style.setProperty('--shx', (-gx * 18) + 'px');
        updSec.style.setProperty('--shy', (-gy * 14) + 'px');
        if (Math.abs(tx - gx) > .001 || Math.abs(ty - gy) > .001) requestAnimationFrame(tiltLoop);
        else tiltRun = false;
      };
      var kickTilt = function () { if (!tiltRun) { tiltRun = true; requestAnimationFrame(tiltLoop); } };
      updSec.addEventListener('pointermove', function (e) {
        var r = updSec.getBoundingClientRect();
        tx = ((e.clientX - r.left) / r.width) * 2 - 1;
        ty = ((e.clientY - r.top) / r.height) * 2 - 1;
        kickTilt();
      });
      updSec.addEventListener('pointerleave', function () { tx = 0; ty = 0; kickTilt(); });
    }
  }

  safeProgress(scrollY);
})();
