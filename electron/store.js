const fs = require('fs');
const path = require('path');
const { app } = require('electron');

/** Küçük, debounce'lu JSON deposu (yer imleri, geçmiş). */
class Store {
  constructor(name, fallback) {
    this.file = path.join(app.getPath('userData'), `${name}.json`);
    this.timer = null;
    try {
      this.data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      this.data = fallback;
    }
  }
  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => fs.writeFile(this.file, JSON.stringify(this.data), () => {}), 400);
  }
  flush() {
    clearTimeout(this.timer);
    try { fs.writeFileSync(this.file, JSON.stringify(this.data)); } catch {}
  }
}

module.exports = { Store };
