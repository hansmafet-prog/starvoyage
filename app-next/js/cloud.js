import { hasMeaningfulState, mergeUserStates } from '/shared/state-merge.js';

export class Cloud {
  constructor({ getState, replaceState, onUser, onStatus, onConflict }) {
    this.getState = getState;
    this.replaceState = replaceState;
    this.onUser = onUser;
    this.onStatus = onStatus;
    this.onConflict = onConflict;
    this.user = null;
    this.status = '本机模式';
    this.timer = null;
    this.syncing = null;
  }

  setStatus(status) {
    this.status = status;
    this.onStatus(status);
  }

  async request(url, options = {}) {
    const binary = options.body instanceof ArrayBuffer || options.body instanceof Uint8Array;
    const headers = binary
      ? { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(options.fileName || 'schedule.docx'), ...options.headers }
      : { 'Content-Type': 'application/json', ...options.headers };
    const response = await fetch(url, { ...options, headers });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || '请求失败，请稍后重试');
    return data;
  }

  hasContent(state) {
    return Boolean(state && (
      state.plans?.length || state.chats?.length || state.reviews?.length || state.schedules?.length ||
      Object.keys(state.done || {}).length || state.xp > 0 || state.streak > 0 || state.pomo?.n > 0
    ));
  }

  async init() {
    try {
      const result = await this.request('/api/auth/me');
      this.user = result.user;
    } catch {
      this.user = null;
      this.setStatus('本机模式 · 云端暂不可用');
    }
    this.onUser(this.user);
    if (this.user) {
      try { await this.adoptServerState(); }
      catch (error) { this.setStatus(`云端数据读取失败：${error.message}`); }
    }
  }

  async adoptServerState({ interactive = false } = {}) {
    const remote = await this.request('/api/user/state');
    const localState = this.getState();
    const remoteHas = this.hasContent(remote.state);
    const localHas = hasMeaningfulState(localState);

    if (remoteHas && localHas && interactive) {
      const choice = typeof this.onConflict === 'function'
        ? await this.onConflict({ localState, remoteState: remote.state })
        : 'merge';
      if (choice === 'local') {
        await this.saveNow();
      } else if (choice === 'merge') {
        this.replaceState(mergeUserStates(localState, remote.state));
        await this.saveNow();
      } else {
        this.replaceState(remote.state);
      }
    } else if (remoteHas) {
      this.replaceState(remote.state);
    } else if (this.hasContent(localState)) {
      await this.saveNow();
    }
    this.setStatus(remote.updatedAt ? `云端已同步 · ${new Date(remote.updatedAt).toLocaleString('zh-CN')}` : '云端已连接');
  }

  async authenticate(mode, credentials) {
    const result = await this.request(`/api/auth/${mode}`, { method: 'POST', body: JSON.stringify(credentials) });
    this.user = result.user;
    this.onUser(this.user);
    await this.adoptServerState({ interactive: true });
    return this.user;
  }

  async logout() {
    await this.request('/api/auth/logout', { method: 'POST', body: '{}' });
    clearTimeout(this.timer);
    this.timer = null;
    this.user = null;
    this.onUser(null);
    this.setStatus('已退出登录，本机数据仍保留');
  }

  scheduleSave() {
    if (!this.user) return;
    clearTimeout(this.timer);
    this.setStatus('等待同步…');
    this.timer = setTimeout(() => { this.saveNow().catch((error) => this.setStatus(`同步失败：${error.message}`)); }, 800);
  }

  async saveNow() {
    if (!this.user) return;
    clearTimeout(this.timer);
    this.timer = null;
    if (this.syncing) return this.syncing;
    this.setStatus('正在同步…');
    this.syncing = this.request('/api/user/state', { method: 'PUT', body: JSON.stringify({ state: this.getState() }) })
      .then((result) => { this.setStatus(`已同步到云端 · ${new Date(result.updatedAt).toLocaleTimeString('zh-CN')}`); })
      .finally(() => { this.syncing = null; });
    return this.syncing;
  }

  async importDocx(file) {
    if (!this.user) throw new Error('请先登录后上传课表');
    if (!/\.(docx|pdf)$/i.test(file.name)) throw new Error('请选择 DOCX 或 PDF 格式的课表文件');
    if (file.size > 15 * 1024 * 1024) throw new Error('课表文件不能超过 15MB');
    await this.saveNow();
    const buffer = await file.arrayBuffer();
    const result = await this.request('/api/user/schedule/import', { method: 'POST', body: buffer, fileName: file.name });
    await this.adoptServerState();
    return result.schedule;
  }

  async updateProfile(profile) {
    const result = await this.request('/api/user/profile', { method: 'PATCH', body: JSON.stringify(profile) });
    this.user = result.user;
    this.onUser(this.user);
    return this.user;
  }

  async adminUsers() {
    return this.request('/api/admin/users');
  }

  async adminAction(id, action) {
    return this.request(`/api/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(action) });
  }

  async adminDelete(id) {
    return this.request(`/api/admin/users/${id}`, { method: 'DELETE' });
  }

  async notices(force = false) {
    return this.request(`/api/notices${force ? '?refresh=1' : ''}`);
  }
}