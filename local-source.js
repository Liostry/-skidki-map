(() => {
  let available = null;
  let cityNames = null;
  const cache = new Map();
  async function loadCities() {
    if (available) return;
    const r = await fetch('data/cities.json');
    if (!r.ok) throw new Error('Ошибка загрузки списка городов: ' + r.status);
    cityNames = await r.json();
    available = new Set(Object.keys(cityNames));
  }
  async function snapshot(code, onPart) {
    await loadCities();
    if (!available || !available.has(code)) throw new Error('Снимок города недоступен: ' + code);
    if (!cache.has(code)) {
      const response = await fetch('data/' + code + '.gz');
      if (!response.ok) throw new Error('Ошибка загрузки снимка: ' + response.status);
      const reader = response.body.pipeThrough(new DecompressionStream('gzip')).getReader();
      const chunks = []; let size = 0;
      for (;;) {
        const {value, done} = await reader.read();
        if (done) break;
        chunks.push(value); size += value.length;
        if (onPart) onPart({loaded: size, total: null});
      }
      const bytes = new Uint8Array(size); let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
      const data = JSON.parse(new TextDecoder().decode(bytes));
      if (data.code !== code) throw new Error('Снимок другого города');
      cache.set(code, data);
    }
    return cache.get(code);
  }
  window.cityService = true;
  window.AlcoData = {
    async getCities() {
      await loadCities();
      return Object.entries(cityNames).map(([code, name]) => ({code, name, lat: null, lon: null, shops: null, status: 'ready', version: null}));
    },
    async openCity(code) { return {state: available.has(code) ? 'ready' : 'unavailable'}; },
    async getProgress(code) {
      if (!available.has(code)) return {state: 'unavailable', loaded: 0, total: 0, version: null};
      const data = await snapshot(code);
      return {state: 'ready', loaded: data.locations.filter(s => s.loaded).length, total: data.locations.length, version: data.stamp};
    },
    getSnapshot: snapshot
  };
})();
