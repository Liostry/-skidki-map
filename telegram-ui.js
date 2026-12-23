(() => {
  const tg = window.Telegram?.WebApp;
  if (!tg) return;
  try { tg.ready(); } catch {}
  try { tg.expand(); } catch {}
  try { tg.disableVerticalSwipes?.(); } catch {}
  try { tg.setHeaderColor('#0b131d'); tg.setBackgroundColor('#111b26'); } catch {}
  const root = document.documentElement;
  const card = document.querySelector('#card');
  const results = document.querySelector('#results');
  const button = tg.BackButton;
  let saved = null;
  let backActive = false;
  const applyViewport = () => {
    const height = Number(tg.viewportStableHeight || tg.viewportHeight || window.innerHeight);
    if (height > 0) root.style.setProperty('--tg-vh', `${height}px`);
    const safe = tg.safeAreaInset || {};
    const content = tg.contentSafeAreaInset || {};
    for (const [css, key] of [['top','top'],['right','right'],['bottom','bottom'],['left','left']]) {
      const value = Number(content[key] ?? safe[key] ?? 0);
      root.style.setProperty(`--tg-safe-${css}`, `${Math.max(0, value)}px`);
    }
  };
  applyViewport();
  try { tg.onEvent('viewportChanged', applyViewport); } catch {}
  const hideBack = () => {
    if (!backActive) return;
    backActive = false;
    try { button.hide(); } catch {}
  };
  const restore = () => {
    if (saved) {
      results.scrollTop = saved.scrollTop;
      const map = window.__map;
      if (map && saved.center && typeof map.jumpTo === 'function') map.jumpTo({ center: saved.center, zoom: saved.zoom, bearing: saved.bearing, pitch: saved.pitch });
      saved = null;
    }
    hideBack();
  };
  const opened = () => {
    const map = window.__map;
    saved = { scrollTop: results.scrollTop, center: map?.getCenter?.().toArray(), zoom: map?.getZoom?.(), bearing: map?.getBearing?.(), pitch: map?.getPitch?.() };
    if (button) {
      backActive = true;
      try { button.show(); } catch {}
    }
  };
  new MutationObserver(() => { if (card.open && !backActive) opened(); }).observe(card, { attributes: true, attributeFilter: ['open'] });
  card.addEventListener('close', restore);
  if (button?.onClick) button.onClick(() => { if (card.open) card.close(); });
})();
