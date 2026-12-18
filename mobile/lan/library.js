// Keep the transfer owner alive when the dialog closes. Only its controls are modal.
function formatSize(bytes) {
  const mb = bytes / 1048576;
  return mb >= 1 ? mb.toFixed(1) + ' MB' : Math.ceil(bytes / 1024) + ' KB';
}

function message(error) {
  const detail = error?.message || '操作失败，请重试。';
  if (/权限|拒绝访问|denied|permission/i.test(detail)) {
    return detail + ' 请在系统设置中允许活页课本访问本地网络，并允许 Mac 上的教材服务接收连接。';
  }
  return detail;
}

export function createLibrary({ items, installed, download, remove, cancel, onChange, onDismiss }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'lan-library';
  dialog.setAttribute('aria-labelledby', 'lan-heading');
  dialog.innerHTML = `
    <header>
      <div><h2 id="lan-heading">教材下载</h2><div class="lan-summary" role="status"></div></div>
      <button type="button" class="lan-close" autofocus>关闭</button>
    </header>
    <div class="lan-scroll">
      <div class="lan-connect">
        <p>手机与 Mac 连上同一 Wi-Fi。在 Mac 上双击「启动教材服务.command」，保持窗口打开，填入窗口显示的地址和配对码。</p>
        <div class="lan-fields">
          <label>电脑 IPv4 地址
            <input class="lan-host" type="text" inputmode="decimal" placeholder="例如 192.168.1.8" autocomplete="off" spellcheck="false" enterkeyhint="next">
          </label>
          <label>16 位数字配对码
            <input class="lan-code" type="text" maxlength="24" inputmode="numeric" placeholder="每 4 位一组" autocomplete="off" spellcheck="false" enterkeyhint="done">
          </label>
        </div>
        <div class="lan-error" role="alert" hidden></div>
      </div>
      <div class="lan-groups"></div>
      <p class="lan-note">互动课已内置。下载后重新打开对应教材即可离线使用，移除时会保留自行导入的 PDF 和学习进度。</p>
    </div>`;
  document.body.append(dialog);

  const find = selector => dialog.querySelector(selector);
  const host = find('.lan-host'), code = find('.lan-code');
  const scroller = find('.lan-scroll'), formError = find('.lan-error');
  const rows = new Map();
  let task = null, confirmId;
  const savedHost = 'livebook.lan.host';
  try { host.value = localStorage.getItem(savedHost) || ''; } catch { /* Storage may be disabled. */ }

  // Keep the controls within the visible WebView when the keyboard or zoom changes.
  const viewport = window.visualViewport;
  function fit() {
    if (!viewport || !dialog.open) return;
    dialog.style.setProperty('--lan-h', viewport.height + 'px');
    dialog.style.setProperty('--lan-w', viewport.width + 'px');
    dialog.style.setProperty('--lan-x', viewport.offsetLeft + 'px');
    dialog.style.setProperty('--lan-y', viewport.offsetTop + 'px');
    if (document.activeElement === host || document.activeElement === code) {
      document.activeElement.scrollIntoView({ block: 'nearest' });
    }
  }
  viewport?.addEventListener('resize', fit);
  viewport?.addEventListener('scroll', fit);
  find('.lan-close').onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    code.value = '';
    if (!task) onDismiss?.();
    confirmId = undefined;
    formError.hidden = true;
  });
  for (const field of [host, code]) {
    field.oninput = () => { formError.hidden = true; };
    field.onkeydown = event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      if (field === host) code.focus();
      else code.blur();
    };
  }

  function invalid(field, text) {
    formError.textContent = text;
    formError.hidden = false;
    field.focus();
    field.scrollIntoView({ block: 'center' });
  }

  function connection() {
    const address = host.value.trim();
    const parts = address.split('.');
    if (parts.length !== 4 || !parts.every(s => /^(0|[1-9]\d{0,2})$/.test(s) && Number(s) <= 255)) {
      return invalid(host, '请填写 Mac 窗口中的 IPv4 地址，只需输入数字和三个点。');
    }
    const [a, b] = parts.map(Number);
    if (!(a === 10 || a === 172 && b >= 16 && b <= 31 || a === 192 && b === 168)) {
      return invalid(host, '只能连接局域网内的电脑，请查看 Mac 窗口中的地址。');
    }
    const digits = code.value.replace(/[\s-]/g, '');
    if (!/^\d{16}$/.test(digits)) return invalid(code, '请输入完整的 16 位数字配对码，可带空格或连字符。');
    code.value = digits.match(/.{4}/g).join(' ');
    formError.hidden = true;
    return { host: address, code: digits };
  }

  for (const [kind, title] of [['pdf', '教材正文'], ['audio', '英语朗读']]) {
    const group = items.filter(item => item.kind === kind);
    if (!group.length) continue;
    const section = document.createElement('section');
    const heading = document.createElement('h3');
    heading.textContent = title;
    section.append(heading);
    for (const item of group) {
      const row = document.createElement('article');
      row.innerHTML = `
        <div class="lan-info"><strong></strong><div class="lan-meta"></div></div>
        <button type="button" class="lan-act"></button>
        <progress hidden></progress>
        <div class="lan-confirm" hidden>仅移除下载的副本？
          <button type="button">保留</button><button type="button" class="lan-delete">确认移除</button>
        </div>
        <div class="lan-error" role="alert" hidden></div>`;
      const el = selector => row.querySelector(selector);
      const action = el('.lan-act'), error = el('.lan-error'), confirm = el('.lan-confirm');
      const progress = el('progress');
      progress.max = item.bytes;
      progress.setAttribute('aria-label', item.title + '下载进度');
      el('strong').textContent = item.title;
      action.onclick = () => {
        if (task) return stop(item.id);
        if (installed(item.id)) {
          confirmId = item.id;
          error.hidden = true;
          update();
          confirm.scrollIntoView({ block: 'nearest' });
          return;
        }
        const config = connection();
        if (config) transfer(item, config);
      };
      el('.lan-confirm button').onclick = () => { confirmId = undefined; update(); };
      el('.lan-delete').onclick = () => transfer(item);
      const length = item.pages ? item.pages + ' 页' : item.count ? item.count + ' 段' : '';
      const details = [length, formatSize(item.bytes)].filter(Boolean).join(' · ');
      rows.set(item.id, { row, action, progress, error, confirm, meta: el('.lan-meta'), details });
      section.append(row);
    }
    find('.lan-groups').append(section);
  }

  function update() {
    let saved = 0;
    for (const { id, title } of items) {
      const { row, action, meta, details, progress, confirm } = rows.get(id);
      const local = installed(id);
      if (local) saved++;
      const active = task?.id === id;
      row.classList.toggle('lan-local', local);
      confirm.hidden = confirmId !== id;
      progress.hidden = !(active && task.downloading);
      action.hidden = !confirm.hidden;
      action.disabled = !!task && (!active || task.stopping || !task.downloading);
      action.textContent = active ? task.stopping ? '取消中' : task.downloading ? '取消' : '移除中' : local ? '移除' : '下载';
      action.setAttribute('aria-label', action.textContent + ' ' + title);
      if (progress.hidden) meta.textContent = (local ? '已下载 · ' : '') + details;
    }
    find('.lan-summary').textContent = task?.downloading
      ? '下载中，关闭面板后仍会继续'
      : '已下载 ' + saved + ' / ' + items.length + ' 项，可断网使用';
  }

  async function stop(id) {
    if (!task?.downloading || task.id !== id || task.stopping) return;
    const current = task;
    current.stopping = true;
    update();
    try { await cancel(id); }
    catch (e) {
      if (current !== task) return;
      current.stopping = false;
      showError(id, e);
      update();
    }
  }

  function showError(id, e) {
    const { error } = rows.get(id);
    error.textContent = message(e);
    error.hidden = false;
    if (dialog.open) error.scrollIntoView({ block: 'nearest' });
  }

  async function transfer({ id, bytes }, config) {
    if (task) return;
    confirmId = undefined;
    const current = task = { id, downloading: !!config };
    const { error, progress, meta } = rows.get(id);
    error.hidden = true;
    const onProgress = received => {
      if (current !== task) return;
      progress.value = received;
      const pct = Math.floor(100 * progress.position);
      meta.textContent = pct + '% · ' + formatSize(received) + ' / ' + formatSize(bytes);
    };
    if (config) onProgress(0);
    update();
    try {
      if (config) {
        await download({ id, ...config, onProgress });
        if (current.stopping && !installed(id)) return;
        try { localStorage.setItem(savedHost, config.host); } catch { /* Optional convenience. */ }
      } else {
        await remove(id);
      }
      onChange?.(id);
    } catch (e) {
      if (!current.stopping) showError(id, e);
    } finally {
      task = null;
      update();
    }
  }

  function open(id) {
    const target = rows.get(id);
    for (const row of rows.values()) row.row.classList.toggle('lan-target', row === target);
    update();
    if (!dialog.open) dialog.showModal();
    fit();
    if (target) target.row.scrollIntoView({ block: 'center' });
    else scroller.scrollTop = 0;
  }
  return { open, update };
}
