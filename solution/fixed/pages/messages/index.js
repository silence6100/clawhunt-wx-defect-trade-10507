'use strict';
const { request } = require('../../utils/request.js');
const { pollIntervalMs } = require('../../config.js');
const store = require('../../utils/store.js');

Page({
  data: {
    messages: [],
    unreadCount: 0,
    loading: false,
    error: ''
  },

  onLoad() {
    store.init();
    this.setData({ unreadCount: store.getUnread() });
    this._onStoreChange = (evt) => {
      if (evt && evt.type === 'unread') this.setData({ unreadCount: store.getUnread() });
    };
    return this.loadMessages();
  },

  onShow() {
    this._unsubscribe();
    this._unsub = store.subscribe(this._onStoreChange);
    this.startPolling();
  },

  onHide() {
    this.stopPolling();
    this._unsubscribe();
  },

  onUnload() {
    this.stopPolling();
    this._unsubscribe();
  },

  _unsubscribe() {
    if (this._unsub) {
      this._unsub();
      this._unsub = null;
    }
  },

  startPolling() {
    this.stopPolling();
    this._timer = setInterval(() => {
      this.pollUnread();
    }, pollIntervalMs);
  },

  stopPolling() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  },

  loadMessages() {
    this.setData({ loading: true, error: '' });
    return request({ url: '/api/messages', method: 'GET' }).then((d) => {
      const unread = Number(d && d.unread) || 0;
      store.setUnread(unread);
      this.setData({ messages: (d && d.items) || [], unreadCount: unread, loading: false, error: '' });
      return d;
    }).catch((e) => {
      this.setData({ loading: false, error: (e && e.message) || '加载失败' });
    });
  },

  pollUnread() {
    return request({ url: '/api/messages/unread', method: 'GET' }).then((d) => {
      const unread = Number(d && d.unread) || 0;
      store.setUnread(unread);
      this.setData({ unreadCount: unread });
      return d;
    }).catch((e) => {
      // 轮询失败不打扰用户，等待下一次轮询（定时器保持运行）
      return null;
    });
  },

  markAllRead() {
    return request({ url: '/api/messages/read-all', method: 'POST' }).then((d) => {
      const messages = (this.data.messages || []).map((m) => Object.assign({}, m, { read: true }));
      store.setUnread(0);
      this.setData({ messages: messages, unreadCount: 0 });
      return d;
    }).catch((e) => {
      wx.showToast({ title: (e && e.message) || '操作失败', icon: 'none' });
    });
  }
});
