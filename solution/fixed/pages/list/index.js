'use strict';
const { fetchGoods } = require('../../services/goods.js');
const cache = require('../../utils/cache.js');
const { pageSize } = require('../../config.js');
const { centsToYuan } = require('../../utils/format.js');
const store = require('../../utils/store.js');

function toItem(g, fav) {
  return Object.assign({}, g, {
    priceYuan: centsToYuan(g.priceCents),
    images: Array.isArray(g.images) ? g.images : [],
    favorited: fav !== undefined ? !!fav : store.isFavorite(g.id)
  });
}

Page({
  data: {
    items: [],
    page: 0,
    pageSize: pageSize,
    total: 0,
    finished: false,
    loading: false,
    refreshing: false,
    error: ''
  },

  onLoad() {
    store.init();
    this.__seq = 0;
    this._onStoreChange = (evt) => {
      if (evt && evt.type === 'favorite') this.syncFavorites();
    };
    this._unsub = store.subscribe(this._onStoreChange);
    const cached = cache.readList();
    if (cached && cached.length) {
      this.setData({ items: cached.map((it) => toItem(it, store.isFavorite(it.id))), page: 1 });
    }
    return this.fetchPage(1, 'initial');
  },

  onUnload() {
    if (this._unsub) {
      this._unsub();
      this._unsub = null;
    }
  },

  onShow() {
    this.syncFavorites();
  },

  syncFavorites() {
    const items = (this.data.items || []).map((it) => Object.assign({}, it, { favorited: store.isFavorite(it.id) }));
    this.setData({ items: items });
  },

  onReachBottom() {
    return this.loadMore();
  },

  loadMore() {
    if (this.data.finished || this.data.loading || this.data.refreshing) return Promise.resolve();
    return this.fetchPage(this.data.page + 1, 'append');
  },

  onPullDownRefresh() {
    return this.fetchPage(1, 'refresh').then(() => {
      wx.stopPullDownRefresh();
    });
  },

  fetchPage(page, mode) {
    const size = this.data.pageSize || pageSize;
    if (mode === 'append' && (this.data.finished || this.data.loading || this.data.refreshing)) return Promise.resolve();
    const seq = (this.__seq || 0) + 1;
    this.__seq = seq;
    if (mode === 'refresh') this.setData({ refreshing: true, error: '' });
    else this.setData({ loading: true, error: '' });
    return fetchGoods(page, size).then((d) => {
      if (seq !== this.__seq) return d; // 过期响应（已被刷新取代）直接丢弃
      const incoming = ((d && d.items) || []).map((g) => toItem(g));
      let items;
      if (mode === 'append') {
        const seen = {};
        items = [];
        (this.data.items || []).concat(incoming).forEach((it) => {
          if (!it || !it.id || seen[it.id]) return;
          seen[it.id] = true;
          items.push(it);
        });
      } else {
        items = incoming;
      }
      const total = Number(d && d.total) || 0;
      this.setData({
        items: items,
        page: page,
        total: total,
        finished: items.length >= total,
        loading: false,
        refreshing: false,
        error: ''
      });
      cache.writeList(items);
      return d;
    }).catch((e) => {
      if (seq !== this.__seq) return;
      this.setData({ loading: false, refreshing: false, error: (e && e.message) || '加载失败' });
    });
  }
});
