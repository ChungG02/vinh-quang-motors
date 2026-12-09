/** Vinh Quang PAT VII: browser-only interactions. No CMS or form writes. */
const motion = () => window.matchMedia('(prefers-reduced-motion: reduce)');
const mobileJourney = () => window.matchMedia('(max-width: 56.25rem)').matches;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const centerY = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
const centerX = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return r.left + r.width / 2; };
function nearest(values: number[], value: number) {
  let index = 0;
  for (let i = 1; i < values.length; i++) if (Math.abs(values[i]! - value) < Math.abs(values[index]! - value)) index = i;
  return index;
}
function listenForGeometry(update: () => void, observe: HTMLElement[], signal: AbortSignal) {
  let frame = 0;
  const schedule = () => { if (!frame && !signal.aborted) frame = requestAnimationFrame(() => { frame = 0; if (!signal.aborted) update(); }); };
  window.addEventListener('scroll', schedule, { passive: true, signal });
  window.addEventListener('resize', schedule, { passive: true, signal });
  const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(schedule);
  observe.forEach(el => observer?.observe(el));
  signal.addEventListener('abort', () => { observer?.disconnect(); cancelAnimationFrame(frame); }, { once: true });
  schedule();
  return schedule;
}
function bindStepKeys(cards: HTMLButtonElement[], select: (index: number) => void, signal: AbortSignal) {
  cards.forEach((card, index) => {
    card.addEventListener('click', () => select(index), { signal });
    card.addEventListener('keydown', event => {
      const target = event.key === 'Home' ? 0 : event.key === 'End' ? cards.length - 1 :
        ['ArrowLeft', 'ArrowUp'].includes(event.key) ? Math.max(0, index - 1) :
        ['ArrowRight', 'ArrowDown'].includes(event.key) ? Math.min(cards.length - 1, index + 1) : -1;
      if (target < 0) return;
      event.preventDefault(); cards[target]?.focus({ preventScroll: true }); select(target);
    }, { signal });
  });
}
function initHomeJourney(root: HTMLElement, signal: AbortSignal) {
  const cards = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-journey-stage]'));
  const stops = Array.from(root.querySelectorAll<HTMLElement>('.journey-stop'));
  if (!cards.length || stops.length !== cards.length) return;
  let active = 0, manualAt: number | null = null;
  let positions = cards.map((_, i) => i / Math.max(1, cards.length - 1));
  function geometry() {
    const box = root.getBoundingClientRect(), vertical = mobileJourney();
    if (box.width <= 0 || box.height <= 0) return;
    const centers = cards.map(vertical ? centerY : centerX);
    const first = centers[0]!, last = centers.at(-1)!;
    const start = first - (vertical ? box.top : box.left);
    const end = (vertical ? box.bottom : box.right) - last;
    root.style.setProperty('--journey-track-start', `${Math.max(0, start)}px`);
    root.style.setProperty('--journey-track-end', `${Math.max(0, end)}px`);
    positions = centers.map(value => clamp((value - first) / Math.max(1, last - first), 0, 1));
    stops.forEach((stop, i) => stop.style.setProperty('--stage', `${positions[i]! * 100}%`));
  }
  function render(index: number) {
    active = clamp(index, 0, cards.length - 1);
    root.dataset.activeStep = String(active);
    root.style.setProperty('--journey-progress', `${positions[active]! * 100}%`);
    cards.forEach((card, i) => { card.classList.toggle('is-active', i === active); card.setAttribute('aria-pressed', String(i === active)); });
    stops.forEach((stop, i) => { stop.classList.toggle('is-active', i === active); stop.classList.toggle('is-passed', i < active); });
  }
  function update() {
    geometry();
    // Click/keyboard selection remains authoritative until an actual page scroll.
    if (manualAt !== null && Math.abs(window.scrollY - manualAt) <= 2) { render(active); return; }
    manualAt = null;
    const rect = root.getBoundingClientRect(), height = window.innerHeight;
    if (rect.width <= 0 || rect.height <= 0) return;
    if (mobileJourney()) {
      render(nearest(cards.map(centerY), height * .48));
    } else {
      const start = height * .82, finish = height * .22;
      const value = clamp((start - rect.top) / Math.max(1, start - finish), 0, 1);
      render(nearest(positions, value));
    }
  }
  bindStepKeys(cards, index => { manualAt = window.scrollY; render(index); }, signal);
  listenForGeometry(update, [root, ...cards], signal);
  geometry(); render(0); update();
}
function initServiceJourney(root: HTMLElement, signal: AbortSignal) {
  const cards = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-journey-card]'));
  const steps = Array.from(root.querySelectorAll<HTMLElement>('[data-process-step]'));
  if (!cards.length || steps.length !== cards.length) return;
  const progress = root.querySelector<HTMLElement>('[data-journey-progress]');
  const car = root.querySelector<HTMLElement>('[data-journey-car]');
  let pending: number | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function render(index: number) {
    index = clamp(index, 0, cards.length - 1);
    root.dataset.activeStep = String(index);
    cards.forEach((card, i) => { card.classList.toggle('is-active', i === index); card.setAttribute('aria-pressed', String(i === index)); });
    const value = `${index / Math.max(1, cards.length - 1) * 100}%`;
    if (progress) progress.style.width = value;
    if (car) car.style.left = value;
  }
  const actual = () => nearest(steps.map(centerY), window.innerHeight * .5);
  const update = () => {
    if (pending !== null) { render(pending); return; }
    render(actual());
  };
  const schedule = listenForGeometry(update, [root, ...steps], signal);
  function release() { pending = null; if (timer !== undefined) clearTimeout(timer); timer = undefined; schedule(); }
  function select(index: number) {
    pending = index; render(index);
    if (timer !== undefined) clearTimeout(timer);
    steps[index]?.scrollIntoView({ block: 'center', behavior: motion().matches ? 'auto' : 'smooth' });
    // Scroll events keep the chosen target stable until scrolling settles.
    timer = setTimeout(release, 1800);
  }
  window.addEventListener('scroll', () => {
    if (pending === null) return;
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(release, 180);
  }, { passive: true, signal });
  for (const event of ['wheel', 'touchstart', 'pointerdown']) window.addEventListener(event, () => { if (pending !== null) release(); }, { passive: true, signal });
  window.addEventListener('keydown', event => { if (['PageUp','PageDown','ArrowUp','ArrowDown','Home','End',' '].includes(event.key) && !(event.target instanceof HTMLButtonElement)) release(); }, { signal });
  signal.addEventListener('abort', () => { if (timer !== undefined) clearTimeout(timer); }, { once: true });
  bindStepKeys(cards, select, signal);
  update();
}
function initOrbit(root: HTMLElement, signal: AbortSignal) {
  const button = root.querySelector<HTMLButtonElement>('[data-orbit-toggle]');
  if (!button) return;
  const preference = motion();
  let paused = false;
  function sync() {
    const reduced = preference.matches;
    root.classList.toggle('is-paused', paused || reduced);
    button!.setAttribute('aria-pressed', String(paused || reduced));
    button!.disabled = reduced;
    button!.textContent = reduced ? 'Đã tắt chuyển động theo cài đặt' : paused ? '▶  Tiếp tục vòng xoay' : 'Ⅱ  Tạm dừng vòng xoay';
  }
  button.addEventListener('click', () => { paused = !paused; sync(); }, { signal });
  preference.addEventListener('change', sync, { signal });
  root.querySelectorAll<HTMLImageElement>('.orbit-brand-icon').forEach(image => {
    const fallback = () => { image.hidden = true; };
    image.addEventListener('error', fallback, { once: true, signal });
    if (image.complete && image.naturalWidth === 0) fallback();
  });
  sync();
}
function initHomeGallery(signal: AbortSignal) {
  const dialog = document.querySelector<HTMLDialogElement>('#home-lightbox');
  if (!dialog || typeof dialog.showModal !== 'function') return;
  const items = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-zoomable]'));
  const image = dialog.querySelector<HTMLImageElement>('[data-home-preview]');
  const caption = dialog.querySelector<HTMLElement>('.lightbox-caption');
  const closeButton = dialog.querySelector<HTMLButtonElement>('.lightbox-close');
  const previous = dialog.querySelector<HTMLButtonElement>('[data-home-prev]');
  const next = dialog.querySelector<HTMLButtonElement>('[data-home-next]');
  if (!items.length || !image || !caption || !closeButton || !previous || !next) return;
  let index = 0, trigger: HTMLElement | null = null, savedOverflow: string | null = null;
  let touch: { x: number; y: number } | null = null;
  function render(i: number) {
    index = (i + items.length) % items.length;
    const item = items[index]!, source = item.querySelector<HTMLImageElement>('img');
    if (!source) return false;
    const url = source.currentSrc || source.getAttribute('src');
    if (!url) return false;
    image!.src = url; image!.alt = source.alt || item.dataset.caption || '';
    caption!.textContent = `${index + 1}/${items.length} · ${item.dataset.caption || source.alt}`;
    previous!.hidden = next!.hidden = items.length < 2;
    return true;
  }
  function restore() {
    if (savedOverflow !== null) document.body.style.overflow = savedOverflow;
    savedOverflow = null; touch = null; image!.removeAttribute('src');
    const focus = trigger; trigger = null;
    if (focus?.isConnected) focus.focus({ preventScroll: true });
  }
  items.forEach((item, i) => item.addEventListener('click', () => {
    if (!render(i)) return;
    if (dialog.open) return;
    trigger = item; savedOverflow = document.body.style.overflow;
    dialog.showModal(); document.body.style.overflow = 'hidden'; closeButton.focus({ preventScroll: true });
  }, { signal }));
  previous.addEventListener('click', () => render(index - 1), { signal });
  next.addEventListener('click', () => render(index + 1), { signal });
  closeButton.addEventListener('click', () => dialog.close(), { signal });
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); }, { signal });
  dialog.addEventListener('close', restore, { signal });
  dialog.addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); render(index + (e.key === 'ArrowLeft' ? -1 : 1)); } }, { signal });
  image.addEventListener('touchstart', e => { touch = e.touches.length === 1 ? { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY } : null; }, { passive: true, signal });
  image.addEventListener('touchend', e => {
    if (touch && e.changedTouches.length === 1) {
      const end = e.changedTouches[0]!, dx = end.clientX - touch.x, dy = end.clientY - touch.y;
      if (Math.abs(dx) > 50 && Math.abs(dx) > 1.4 * Math.abs(dy)) render(index + (dx < 0 ? 1 : -1));
    }
    touch = null;
  }, { passive: true, signal });
  image.addEventListener('touchcancel', () => { touch = null; }, { passive: true, signal });
  signal.addEventListener('abort', () => { if (dialog.open) { dialog.close(); restore(); } }, { once: true });
}
let lifecycle: AbortController | undefined;
let mounted = false;
function initialise() {
  lifecycle?.abort(); lifecycle = new AbortController(); const { signal } = lifecycle;
  document.querySelectorAll<HTMLElement>('[data-journey]').forEach(root => initHomeJourney(root, signal));
  document.querySelectorAll<HTMLElement>('[data-service-journey]').forEach(root => initServiceJourney(root, signal));
  document.querySelectorAll<HTMLElement>('.brand-orbit').forEach(root => initOrbit(root, signal));
  initHomeGallery(signal);
}
export function mountPartVIIInteractions() {
  if (mounted) return; mounted = true; initialise();
  document.addEventListener('astro:before-swap', () => lifecycle?.abort());
  document.addEventListener('astro:page-load', initialise);
}
