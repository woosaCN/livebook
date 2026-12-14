import * as THREE from 'three';

// 每页两档贴图：低清（全部预载，翻页动画用）和高清（只给当前摊开的几页，最多留 MAX_HI 张）。
const android = import.meta.env?.MODE === 'android';
const MAX_HI = android ? 6 : 10;

export class PageTextures {
  constructor(source, count, renderer) {
    this.source = source;          // 书页从哪来：导入的 PDF / 本地书页图片 / 占位页（见 PageSource.js）
    this.count = count;
    this.aniso = renderer.capabilities.getMaxAnisotropy();
    this.lo = new Array(count).fill(null);
    this.hi = new Map();          // 页序 -> 纹理（Map 的插入顺序当 LRU 用）
    this.pendingHi = new Set();
    this.listeners = new Set();
    this.blank = this._paper();
  }

  _paper() {
    const c = document.createElement('canvas');
    c.width = c.height = 4;
    const g = c.getContext('2d');
    g.fillStyle = '#fbf9f3'; g.fillRect(0, 0, 4, 4);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  _load(kind, i) {
    return this.source.image(kind, i).then((bitmap) => {
      const t = new THREE.Texture(bitmap);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = kind === 'hi' ? this.aniso : 4;
      t.flipY = false;            // ImageBitmap 已经上下翻转过
      t.needsUpdate = true;
      return t;
    });
  }

  /** 预载全部低清页；先加载 first 里的页，其余并发 6 张慢慢来。 */
  async preload(first = [], onProgress) {
    const order = [...new Set([...first, ...Array.from({ length: this.count }, (_, i) => i)])];
    let done = 0;
    const firstSet = new Set(first);
    // A short or damaged PDF must not keep Android's initial loading overlay open.
    const waiting = new Set(first);
    const worker = async () => {
      while (order.length) {
        const i = order.shift();
        try { this.lo[i] = await this._load('lo', i); this._emit(i); } catch (e) { /* 缺页就用白纸 */ }
        done++;
        waiting.delete(i);
        onProgress?.(done / this.count, android ? !waiting.size : firstSet.size && [...firstSet].every((k) => this.lo[k]));
      }
    };
    await Promise.all(Array.from({ length: android ? 2 : 6 }, worker));
  }

  /** 请求高清页（当前摊开的页）。 */
  want(pages) {
    for (const i of pages) {
      if (i == null || i < 0 || i >= this.count) continue;
      if (this.hi.has(i)) {          // 刷新 LRU 顺序
        const t = this.hi.get(i); this.hi.delete(i); this.hi.set(i, t);
        continue;
      }
      if (this.pendingHi.has(i)) continue;
      this.pendingHi.add(i);
      this._load('hi', i).then((t) => {
        this.pendingHi.delete(i);
        this.hi.set(i, t);
        while (this.hi.size > MAX_HI) {
          const [old, ot] = this.hi.entries().next().value;
          if (pages.includes(old)) break;
          this.hi.delete(old);
          ot.dispose();
        }
        this._emit(i);
      }).catch(() => this.pendingHi.delete(i));
    }
  }

  get(i) {
    if (i == null) return this.blank;
    return this.hi.get(i) || this.lo[i] || this.blank;
  }

  hiRes(i) { return this.hi.get(i) || null; }

  onChange(fn) { this.listeners.add(fn); }
  _emit(i) { for (const fn of this.listeners) fn(i); }
}
