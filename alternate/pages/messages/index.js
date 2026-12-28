'use strict';
// 第二实现·消息页：onShow 订阅 + 单定时器，onHide/onUnload 清理。

const cfg = require('../../config.js');
const { request } = require('../../utils/request.js');
const store = require('../../utils/store.js');

Page({
  data: { messages: [], unreadCount: 0, loading: false, error: '' },

  onLoad() {
    store.init();
    this.setData({ unreadCount: store.getUnread() });
    this._off = null;
    return this.loadMessages();
  },

  onShow() {
    if (!this._off) {
      this._off = store.subscribe((evt) => {
        if (evt && evt.type === 'unread-changed' && this.data.unreadCount !== store.getUnread()) {
          this.setData({ unreadCount: store.getUnread() });
        }
      });
    }
    this.clearPoll();
    this._timer = setInterval(() => {
      this.pollUnread();
    }, cfg.pollIntervalMs);
  },

  onHide() {
    this.clearPoll();
    this.off();
  },

  onUnload() {
    this.clearPoll();
    this.off();
  },

  off() {
    if (this._off) {
      this._off();
      this._off = null;
    }
  },

  clearPoll() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  },

  async loadMessages() {
    this.setData({ loading: true, error: '' });
    try {
      const d = await request({ url: '/api/messages', method: 'GET' });
      const n = Number(d && d.unread) || 0;
      store.setUnread(n);
      this.setData({ messages: (d && d.items) || [], unreadCount: n, loading: false, error: '' });
      return d;
    } catch (e) {
      this.setData({ loading: false, error: (e && e.message) || '加载失败' });
    }
  },

  async pollUnread() {
    try {
      const d = await request({ url: '/api/messages/unread', method: 'GET' });
      const n = Number(d && d.unread) || 0;
      store.setUnread(n);
      this.setData({ unreadCount: n });
      return d;
    } catch (e) {
      return null;
    }
  },

  async markAllRead() {
    try {
      await request({ url: '/api/messages/read-all', method: 'POST' });
      store.setUnread(0);
      this.setData({
        messages: (this.data.messages || []).map((m) => Object.assign({}, m, { read: true })),
        unreadCount: 0
      });
    } catch (e) {
      wx.showToast({ title: (e && e.message) || '操作失败', icon: 'none' });
    }
  }
});
