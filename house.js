// Apply the motion preference before the first frame, including on an offline export.
(() => {
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  const storageKey = 'trade-house-motion';
  let enabled = !reduced.matches;
  try {
    const saved = sessionStorage.getItem(storageKey);
    if (saved) enabled = saved === 'on';
  } catch { /* Browser storage is optional. */ }
  root.dataset.motion = enabled ? 'on' : 'off';

  const ease = 'cubic-bezier(.19,.78,.2,1)';
  const rtl = root.dir === 'rtl';
  const moving = new Set();
  const motionListeners = [];
  function animate(el, frames, duration, delay = 0, easing = ease) {
    if (!enabled || !el.animate) return;
    const player = el.animate(frames, { duration, delay, easing, fill: 'backwards' });
    moving.add(player);
    const done = () => moving.delete(player);
    player.onfinish = player.oncancel = done;
    return player;
  }

  // The diagonal follows the swipe. Mirror the reveal for right-to-left pages.
  function reveal(step, fraction) {
    const forward = (step > 0) !== rtl;
    const edge = (forward ? 1 - fraction : fraction) * 114;
    const side = forward ? 100 : 0;
    return {
      clipPath: 'polygon(' + side + '% 0,' + edge + '% 0,' + (edge - 14) + '% 100%,' + side + '% 100%)',
      transform: 'scale(' + (1 + (1 - fraction) * .12) + ')'
    };
  }

  // A single observer gates the loops. Manual controls still work when paused.
  const watch = new Map();
  const visibility = 'IntersectionObserver' in window && new IntersectionObserver(entries => {
    for (const entry of entries) {
      watch.get(entry.target).visible = entry.isIntersecting;
    }
    refresh();
  }, { threshold: 0 });
  function refresh() {
    const active = enabled && !document.hidden && !document.querySelector('dialog[open]');
    for (const [el, state] of watch) {
      const run = active && state.visible;
      if (state.running === run) continue;
      state.running = run;
      el.classList.toggle('playing', run);
      state.run(run);
    }
  }
  function whileVisible(el, run) {
    watch.set(el, { visible: !visibility, run });
    if (visibility) visibility.observe(el);
    else refresh();
  }

  function gallery(container, scenes, controls, counter, auto = false) {
    const shot = container.querySelector('.shot');
    let active = 0, swipe, timer, animation, outgoing, running = false;
    const meter = counter.parentElement;
    const progress = document.createElement('em');
    if (auto) meter.querySelector('i').append(progress);
    const duration = container.classList.contains('scenes') ? 1150 : auto ? 900 : 540;

    const video = container.querySelector('video');
    function updateVideo() {
      if (!video) return;
      if (running && scenes[active].contains(video)) video.play().catch(() => video.classList.remove('ready'));
      else video.pause();
    }
    video?.addEventListener('playing', () => video.classList.add('ready'));
    function schedule() {
      updateVideo();
      timer?.cancel();
      if (!running || !progress.animate || container.querySelector('button:focus-visible')) return;
      const next = scenes[(active + 1) % scenes.length].querySelector('img');
      next.loading = 'eager';
      timer = progress.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], 7000);
      timer.onfinish = () => move(1, true);
    }

    function move(step, automatic = false, start = 0) {
      if (swipe || (automatic && (!running || document.hidden))) return;
      animation?.cancel();
      outgoing?.cancel();
      const previous = scenes[active];
      active = (active + step + scenes.length) % scenes.length;
      const current = scenes[active];
      for (const scene of scenes) {
        scene.hidden = scene !== previous && scene !== current;
        scene.classList.toggle('outgoing', scene === previous);
        scene.setAttribute('aria-hidden', scene === current ? 'false' : 'true');
      }
      const finish = () => {
        if (scenes[active] === previous) return;
        previous.hidden = true;
        previous.classList.remove('outgoing');
      };
      meter.setAttribute('aria-live', automatic ? 'off' : 'polite');
      counter.textContent = String(active + 1).padStart(2, '0');
      if (shot) {
        shot.textContent = current.dataset.title;
        animate(shot, [{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }], 600, 110);
      }
      const sign = step > 0 ? 1 : -1;
      animate(counter, [{ opacity: 0, translate: '0 ' + sign * 16 + 'px' }, { opacity: 1, translate: '0 0' }], 450);
      const remaining = duration * (1 - start);
      animation = animate(current, [reveal(step, start), reveal(step, 1)], remaining);
      outgoing = animate(previous, [{transform: 'scale(1)'}, {transform: 'scale(1.06)'}], remaining);
      if (!animation) finish();
      else {
        const transition = animation;
        transition.finished.then(finish, () => { if (animation === transition) finish(); });
      }
      schedule();
    }

    for (const button of controls) button.addEventListener('click', () => move(button === controls.at(-1) ? 1 : -1));
    container.addEventListener('keydown', e => {
      if (e.altKey || e.metaKey || e.ctrlKey || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      move((e.key === 'ArrowRight') !== rtl ? 1 : -1);
    });
    container.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0 || e.target.closest('a,button')) return;
      swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp };
      container.setPointerCapture(e.pointerId);
      timer?.pause();
    });
    container.addEventListener('pointermove', e => {
      if (e.pointerId !== swipe?.id) return;
      const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
      if (!swipe.step && Math.abs(dx) < Math.max(8, Math.abs(dy))) return;
      if (!swipe.step) {
        swipe.step = Math.sign(dx) * (rtl ? 1 : -1);
        swipe.next = scenes[(active + swipe.step + scenes.length) % scenes.length];
        swipe.next.querySelector('img').loading = 'eager';
        if (enabled) {
          const interrupted = animation;
          animation = null;
          interrupted?.cancel();
          outgoing?.cancel();
          for (const scene of scenes) if (scene !== scenes[active]) scene.hidden = true;
          swipe.next.hidden = false;
          swipe.next.setAttribute('aria-hidden', 'true');
          scenes[active].classList.add('outgoing');
          swipe.next.classList.remove('outgoing');
        }
      }
      const distance = dx * swipe.step * (rtl ? 1 : -1);
      swipe.fraction = Math.max(0, Math.min(1, distance / container.clientWidth));
      if (enabled) Object.assign(swipe.next.style, reveal(swipe.step, swipe.fraction));
    });
    function release(e) {
      if (e.pointerId !== swipe?.id) return;
      const { step, next, fraction, time } = swipe;
      swipe = null;
      if (next) {
        next.style.removeProperty('clip-path');
        next.style.removeProperty('transform');
        const flick = e.timeStamp - time < 380 && fraction * container.clientWidth > 32;
        if (e.type === 'pointerup' && (fraction > .18 || flick)) return move(step, false, fraction);
        next.hidden = true;
        scenes[active].classList.remove('outgoing');
      }
      if (timer?.playState === 'paused') timer.play();
    }
    container.addEventListener('pointerup', release);
    container.addEventListener('lostpointercapture', release);
    container.addEventListener('pointercancel', release);
    if (auto) {
      whileVisible(container, value => { running = value; schedule(); });
      container.addEventListener('focusin', schedule);
      container.addEventListener('focusout', () => requestAnimationFrame(schedule));
    }
  }

  // Each group follows the order configured in the dashboard. Native scroll
  // snapping keeps touch, anchor links and keyboard focus in sync.
  function sectorStrips() {
    for (const row of document.querySelectorAll('.sector-row')) {
      const nav = row.closest('.divisions').querySelector('.sector-nav');
      for (const sector of row.children) whileVisible(sector, () => {});
      if (!nav) continue;
      const [prev, next] = nav.querySelectorAll('button');
      const status = nav.querySelector('.strip-status');
      const tiles = [...row.children];
      const section = row.closest('.divisions');
      const direction = rtl ? -1 : 1;
      let width, tileWidth, count, last = 0;
      function state() {
        if (nav.hidden || width !== row.clientWidth) return;
        const offset = Math.abs(row.scrollLeft);
        const index = Math.round(offset / tileWidth);
        const visible = tiles.slice(index, index + count);
        const active = visible.find(tile => tile.matches(':target,:focus'));
        if (active) last = tiles.indexOf(active);
        else if (!visible.includes(tiles[last])) last = index;
        prev.setAttribute('aria-disabled', offset < 1);
        next.setAttribute('aria-disabled', offset >= row.scrollWidth - width - 1);
        const names = visible.map(tile => tile.querySelector('h3').textContent).join(rtl ? '، ' : ', ');
        if (status.textContent !== names) status.textContent = names;
        section.style.setProperty('--strip-start', (offset / row.scrollWidth * 100) + '%');
      }
      function measure() {
        if (width === row.clientWidth) return;
        width = row.clientWidth;
        nav.hidden = row.scrollWidth <= width + 1;
        if (nav.hidden) return;
        tileWidth = tiles[0].getBoundingClientRect().width;
        count = Math.round(width / tileWidth);
        section.style.setProperty('--strip-size', (width / row.scrollWidth * 100) + '%');
        // Rotating the device or switching preview size must keep the selected sector visible.
        row.scrollLeft = direction * last * tileWidth;
        state();
      }
      function rememberAnchor() {
        const target = tiles.findIndex(tile => tile.matches(':target'));
        if (target >= 0) last = target;
      }
      function advance(delta) {
        const index = Math.round(Math.abs(row.scrollLeft) / tileWidth);
        row.scrollTo({ left: direction * (index + delta) * tileWidth, behavior: enabled ? 'smooth' : 'instant' });
      }
      prev.addEventListener('click', () => advance(-1));
      next.addEventListener('click', () => advance(1));
      row.addEventListener('keydown', e => {
        if (nav.hidden || e.altKey || e.metaKey || e.ctrlKey) return;
        if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        e.preventDefault();
        const index = tiles.indexOf(e.target);
        if (index >= 0) tiles[index + ((e.key === 'ArrowRight') !== rtl ? 1 : -1)]?.focus();
      });
      row.addEventListener('scroll', state, { passive: true });
      addEventListener('hashchange', rememberAnchor);
      if ('ResizeObserver' in window) new ResizeObserver(measure).observe(row);
      else addEventListener('resize', measure);
      rememberAnchor();
      measure();
    }
  }

  function navigation() {
    const header = document.querySelector('header'), toggle = header.querySelector('.toggle');
    const dropdown = header.querySelector('.dropdown');
    const links = [...header.querySelectorAll('nav a[href^="#"]')];
    const home = document.getElementById('home');
    const sections = [home, ...document.querySelectorAll('.block')];
    const narrow = matchMedia('(max-width: 940px)');
    const targets = sections.map(section => section.classList.contains('divisions') ?
      dropdown?.querySelector('summary') : links.find(link => link.hash === '#' + section.id));

    function setMenu(open) {
      header.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', open);
      if (dropdown) dropdown.open = open;
    }
    // Longer bilingual labels can require a menu even on a laptop.
    function fit() {
      const previous = header.classList.contains('folded');
      let folded = narrow.matches;
      if (!folded) {
        header.classList.remove('folded');
        const padding = parseFloat(getComputedStyle(header).paddingInlineEnd);
        const actions = header.querySelector('.actions').getBoundingClientRect();
        folded = (rtl ? actions.left : header.clientWidth - actions.right) < padding - 1;
      }
      header.classList.toggle('folded', folded);
      if (previous !== folded) setMenu(false);
    }
    fit();
    document.fonts?.ready.then(fit);
    addEventListener('resize', fit);
    toggle.addEventListener('click', e => {
      const open = !header.classList.contains('open');
      setMenu(open);
      if (open && !e.detail) links[0].focus();
    });
    document.addEventListener('click', e => {
      if (!toggle.contains(e.target) && (!dropdown?.contains(e.target) || e.target.closest('a'))) setMenu(false);
    });
    document.addEventListener('focusin', e => { if (!header.contains(e.target)) setMenu(false); });
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (header.classList.contains('open')) { setMenu(false); toggle.focus(); }
      else if (dropdown?.open) { dropdown.open = false; dropdown.querySelector('summary').focus(); }
    });
    const language = document.querySelector('.lang'), alternate = language.getAttribute('href');
    function matchSection() {
      const target = document.getElementById(location.hash.slice(1));
      language.href = alternate + (target?.matches('#home,.sector,.block,.catalogue,.story') ? location.hash : '');
    }
    addEventListener('hashchange', matchSection);
    matchSection();

    let last, pending = false;
    function currentSection() {
      pending = false;
      const distance = Math.max(1, root.scrollHeight - innerHeight);
      const active = scrollY >= distance-2 ? sections.length-1 : sections.findLastIndex(el => el.getBoundingClientRect().top <= innerHeight * .36);
      if (last !== active) {
        targets[last]?.removeAttribute('aria-current');
        targets[active]?.setAttribute('aria-current', 'location');
        last = active;
      }
      header.classList.toggle('compact', scrollY > 70);
      header.style.setProperty('--progress', Math.max(0, Math.min(scrollY / distance, 1)));
      if (!enabled) return;
      if (scrollY < home.offsetHeight + 90) {
        const depth = Math.max(0, scrollY / home.offsetHeight);
        home.style.setProperty('--depth', depth);
        home.style.setProperty('--scroll', Math.max(0, scrollY * .23) + 'px');
      }
      for (const block of sections.slice(1)) {
        const rect = block.getBoundingClientRect();
        if (rect.top > innerHeight || rect.bottom < 0) continue;
        const p = (innerHeight - rect.top) / (innerHeight + rect.height) - .5;
        block.style.setProperty('--shift', (p * 52).toFixed(1) + 'px');
      }
    }
    const update = () => {
      if (!pending) requestAnimationFrame(currentSection);
      pending = true;
    };
    addEventListener('scroll', update, { passive: true });
    addEventListener('resize', update);
    if ('ResizeObserver' in window) new ResizeObserver(update).observe(document.body);
    motionListeners.push(update);
    currentSection();
  }

  function entrances() {
    if (!('IntersectionObserver' in window)) return;
    const rises = new IntersectionObserver(entries => {
      let index = 0;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target;
        rises.unobserve(el);
        if (!enabled || el.hidden || el.matches(':focus-within')) continue;
        const delay = Math.min(index++ * 74, 350);
        const photo = el.matches('.rooms,.sector');
        if (photo) {
          animate(el, [{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0)' }], 980, delay);
        }
        const target = el.querySelector('.sector-copy') || el;
        animate(target, [{ translate: '0 44px', opacity: 0 }, { translate: '0 0', opacity: 1 }], 840, delay + (target === el ? 0 : 190));
        const symbol = el.querySelector('.sector-symbol path');
        if (symbol) {
          const length = symbol.getTotalLength();
          animate(symbol, [
            { strokeDasharray: length, strokeDashoffset: length },
            { strokeDasharray: length, strokeDashoffset: 0 }
          ], 1150, delay + 120);
          animate(el.querySelector('.index'), [{opacity:0,translate:'0 -18px'}, {opacity:1,translate:'0 0'}], 680, delay + 210);
        }
        const digit = el.querySelector('.ordinal');
        if (digit) {
          el.classList.add('entered');
          animate(digit, [{scale: .72, translate:'0 30%'},{scale:1, translate:'0 0'}], 1150, delay);
        }
        if (el.classList.contains('story')) {
          const picture = el.querySelector('picture');
          if (picture) animate(picture, [reveal(1, 0), reveal(1, 1)], 930, delay + 80);
        }
      }
    }, { rootMargin: '0px 0px -4% 0px' });
    document.querySelectorAll('.heading,.sector,.story,.summary,.rooms,.visit address,.visit .btn,.sales>*,footer>*').forEach(el => rises.observe(el));
  }

  function pointerMotion() {
    for (const area of document.querySelectorAll('#home, .card, .rooms')) {
      const isCard = area.classList.contains('card');
      let frame;
      area.addEventListener('pointermove', e => {
        if (!enabled || !finePointer.matches || e.pointerType !== 'mouse' || frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          const box = area.getBoundingClientRect();
          const x = (e.clientX - box.left) / box.width - .5, y = (e.clientY - box.top) / box.height - .5;
          if (isCard) {
            area.style.setProperty('--tilt', 'perspective(950px) rotateX(' + -y * 9 + 'deg) rotateY(' + x * 9 + 'deg)');
          } else {
            area.style.setProperty('--drift', (-x * 23) + 'px ' + (-y * 19) + 'px');
          }
        });
      });
      area.addEventListener('pointerleave', () => {
        cancelAnimationFrame(frame);
        frame = 0;
        area.style.removeProperty(isCard ? '--tilt' : '--drift');
      });
    }
  }

  function normalize(text) {
    return text.toLowerCase().normalize('NFKD').replace(/[\u064b-\u065f\u0640]/g, '')
      .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[-\s]/g, '');
  }
  function catalogueControls(catalogue) {
    const input = catalogue.querySelector('input'), filters = catalogue.querySelector('.filters');
    const items = [...catalogue.querySelectorAll('li')], empty = catalogue.querySelector('.empty');
    input.parentElement.hidden = false;
    filters.hidden = !filters.childElementCount;
    let group = 'all';
    function filter(event) {
      const query = normalize(input.value);
      const before = new Map();
      if (enabled && event?.type !== 'pageshow') {
        for (const item of items) if (!item.hidden) before.set(item, item.getBoundingClientRect());
      }
      for (const button of filters.children) button.setAttribute('aria-pressed', button.dataset.filter === group);
      for (const li of items) {
        li.getAnimations?.().forEach(a => a.cancel());
        li.hidden = (group !== 'all' && group !== li.dataset.group) || !normalize(li.dataset.words).includes(query);
      }
      const shown = items.filter(li => !li.hidden);
      empty.hidden = shown.length > 0;
      if (!enabled || event?.type === 'pageshow') return;
      if (!shown.length) animate(empty, [{ opacity: 0 }, { opacity: 1 }], 350);
      // Move surviving cards from their previous position to their new grid cell.
      const after = shown.map(li => li.getBoundingClientRect());
      shown.forEach((li, i) => {
        const old = before.get(li);
        const x = old ? old.x - after[i].x : 0, y = old ? old.y - after[i].y : 24;
        if (x || y) animate(li, [
          { translate: x + 'px ' + y + 'px', opacity: old ? .8 : 0 },
          { translate: '0 0', opacity: 1 }
        ], 490, old ? 0 : Math.min(i * 38, 190));
      });
    }
    filters.addEventListener('click', e => {
      if (!e.target.dataset.filter) return;
      group = e.target.dataset.filter;
      filter(e);
    });
    empty.querySelector('button').addEventListener('click', e => {
      input.value = '';
      group = 'all';
      filter(e);
      input.focus();
    });
    input.addEventListener('input', filter);
    addEventListener('pageshow', filter);

    for (const item of items) {
      const link = item.querySelector('a');
      link.setAttribute('aria-haspopup', 'dialog');
      link.addEventListener('click', e => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        const fragment = item.querySelector('template').content.cloneNode(true);
        const pictures = fragment.querySelector('.photos'), more = pictures.querySelector('.more');
        if (more) gallery(pictures, pictures.querySelectorAll('div'), [more], more.querySelector('.counter span'));
        showDetail(link.querySelector('picture'), fragment);
      });
    }
  }

  // Use native modals so focus stays in the active layer, including when
  // opening a product from inside an already-open catalogue.
  function bindDialog(dialog, frames) {
    let closing;
    function close() {
      if (closing) return;
      closing = animate(dialog, frames().reverse(), 230, 0, 'cubic-bezier(.6,0,.8,.5)');
      if (closing) closing.finished.then(() => dialog.close(), () => dialog.close());
      else dialog.close();
    }
    dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
    dialog.addEventListener('click', e => {
      if (e.target === dialog || e.target.closest('.close')) close();
    });
    dialog.addEventListener('close', () => { closing = null; refresh(); });
    return () => {
      dialog.showModal();
      dialog.scrollTop = 0;
      refresh();
      animate(dialog, frames(), 580);
    };
  }
  let showDetail;
  function panels() {
    const dialog = document.getElementById('detail');
    if (!dialog.showModal) return;
    const detail = dialog.querySelector('.product');
    let source;
    const show = bindDialog(dialog, () => {
      const a = source.getBoundingClientRect(), b = dialog.getBoundingClientRect();
      return [{
        translate: (a.left + a.width / 2 - b.left - b.width / 2) + 'px ' + (a.top + a.height / 2 - b.top - b.height / 2) + 'px',
        scale: Math.max(.3, Math.min(.8, a.width / b.width)), opacity: .1
      }, {translate:'0 0',scale:1,opacity:1}];
    });
    showDetail = (element, fragment) => {
      source = element;
      detail.replaceChildren(fragment);
      show();
    };

    for (const catalogue of document.querySelectorAll('.catalogue')) {
      const link = document.querySelector('.sector[href="#' + catalogue.id + '"]');
      const drawer = document.createElement('dialog');
      drawer.className = 'drawer';
      drawer.setAttribute('aria-label', catalogue.getAttribute('aria-label'));
      document.body.append(drawer);
      drawer.append(catalogue);
      catalogue.querySelector('.back').replaceWith(document.getElementById('dismiss').content.cloneNode(true));
      link.setAttribute('aria-haspopup', 'dialog');
      drawer.querySelector('.close').autofocus = true;
      const open = bindDialog(drawer, () => [{ translate: matchMedia('(max-width: 600px)').matches ? '0 100%' : rtl ? '-100% 0' : '100% 0' }, { translate: '0 0' }]);
      catalogueControls(catalogue);
      link.addEventListener('click', e => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        open();
        const cards = catalogue.querySelectorAll('li:not([hidden]) .card');
        [...cards].slice(0, 10).forEach((card, i) => animate(card, [
          {translate:'0 50px',opacity:0},{translate:'0 0',opacity:1}
        ], 620, 150 + i * 45));
      });
      if (location.hash === link.hash) open();
    }

    const all = document.querySelector('.all-news');
    const stories = [...document.querySelectorAll('.story')];
    if (all) {
      const expand = value => {
        all.setAttribute('aria-expanded', value);
        for (const story of stories.slice(3)) story.hidden = !value;
      };
      expand(stories.some(s => '#' + s.id === location.hash));
      all.hidden = false;
      all.addEventListener('click', () => {
        const reveal = all.getAttribute('aria-expanded') !== 'true';
        expand(reveal);
        (reveal ? stories[3].querySelector('summary') : all).focus();
        if (!reveal) document.getElementById('news').scrollIntoView();
      });
    }
    for (const story of stories) {
      const summary = story.querySelector('summary');
      summary.setAttribute('aria-haspopup','dialog');
      summary.addEventListener('click', e => {
        e.preventDefault();
        const article = document.createElement('article');
        const title = document.createElement('h2');
        title.textContent = story.querySelector('h3').textContent;
        title.id = 'detail-name';
        const picture = summary.querySelector('picture'), date = summary.querySelector('time');
        const body = story.querySelector('.story-body').cloneNode(true);
        body.prepend(title);
        if (date) body.prepend(date.cloneNode(true));
        if (picture) article.append(picture.cloneNode(true));
        article.append(body);
        showDetail(summary, article);
      });
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const toggles = document.querySelectorAll('.motion-toggle');
    function setMotion(value) {
      // Resuming should never slide the navigation away from the user's pointer.
      if (enabled !== value) root.classList.add('motion-changed');
      enabled = value;
      root.dataset.motion = value ? 'on' : 'off';
      for (const toggle of toggles) {
        toggle.title = value ? toggle.dataset.pause : toggle.dataset.play;
        toggle.setAttribute('aria-label', toggle.title);
      }
      if (!enabled) moving.forEach(animation => animation.cancel());
      refresh();
      for (const callback of motionListeners) callback();
    }
    for (const toggle of toggles) {
      toggle.hidden = false;
      toggle.addEventListener('click', () => {
        setMotion(!enabled);
        try { sessionStorage.setItem(storageKey, root.dataset.motion); } catch {}
      });
    }
    reduced.addEventListener('change', () => {
      try { sessionStorage.removeItem(storageKey); } catch {}
      setMotion(!reduced.matches);
    });
    document.addEventListener('visibilitychange', refresh);
    addEventListener('pageshow', refresh);
    for (const container of document.querySelectorAll('[data-carousel]')) {
      const controls = container.querySelector('.controls');
      if (!controls) { whileVisible(container, () => {}); continue; }
      controls.hidden = false;
      gallery(container, container.querySelectorAll('.scene'), [...controls.querySelectorAll('button:not(.motion-toggle)')], controls.querySelector('.counter span'), true);
    }
    navigation();
    sectorStrips();
    panels();
    entrances();
    pointerMotion();
    setMotion(enabled);
  });
})();
