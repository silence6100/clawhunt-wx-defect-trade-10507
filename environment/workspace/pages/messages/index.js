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
    return this.loadMessages();
  },

  onShow() {
    // TODO: 每次 onShow 都新建定时器，onHide/onUnload 不清理，重复进入会叠加轮询
    this._timer = setInterval(() => {
      this.pollUnread();
    }, pollIntervalMs);
  },

  onHide() {
    // TODO: 未清理定时器与订阅
  },

  onUnload() {
    // TODO: 未清理定时器与订阅
  },

  loadMessages() {
    this.setData({ loading: true, error: '' });
    return request({ url: '/api/messages', method: 'GET' }).then((d) => {
      this.setData({ messages: (d && d.items) || [], unreadCount: Number(d && d.unread) || 0, loading: false });
      store.setUnread(Number(d && d.unread) || 0);
      return d;
    }).catch((e) => {
      this.setData({ loading: false, error: (e && e.message) || '加载失败' });
    });
  },

  pollUnread() {
    return request({ url: '/api/messages/unread', method: 'GET' }).then((d) => {
      const unread = Number(d && d.unread) || 0;
      this.setData({ unreadCount: unread });
      store.setUnread(unread);
      return d;
    }).catch((e) => {
      // 轮询失败不打扰用户，等待下一次轮询
      return null;
    });
  },

  markAllRead() {
    return request({ url: '/api/messages/read-all', method: 'POST' }).then((d) => {
      const messages = (this.data.messages || []).map((m) => Object.assign({}, m, { read: true }));
      this.setData({ messages: messages, unreadCount: 0 });
      store.setUnread(0);
      return d;
    }).catch((e) => {
      wx.showToast({ title: (e && e.message) || '操作失败', icon: 'none' });
    });
  }
});
