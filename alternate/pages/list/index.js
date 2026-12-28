'use strict';
// 第二实现·列表页：async/await + Map 去重 + 自增令牌丢弃过期响应。

const cfg = require('../../config.js');
const { fetchGoods } = require('../../services/goods.js');
const cache = require('../../utils/cache.js');
const { centsToYuan } = require('../../utils/format.js');
const store = require('../../utils/store.js');

Page({
  data: {
    items: [],
    page: 0,
    pageSize: cfg.pageSize,
    total: 0,
    finished: false,
    loading: false,
    refreshing: false,
    error: ''
  },

  onLoad() {
    store.init();
    this._token = 0;
    this._off = store.subscribe((evt) => {
      if (evt && evt.type === 'fav-changed') this.refreshFavFlags();
    });
    const cached = cache.readList();
    if (cached && cached.length) {
      this.setData({
        items: cached.map((x) => Object.assign({}, x, { favorited: store.isFavorite(x.id) })),
        page: 1
      });
    }
    return this.fetchPage(1, 'initial');
  },

  onUnload() {
    if (this._off) {
      this._off();
      this._off = null;
    }
  },

  onShow() {
    this.refreshFavFlags();
  },

  refreshFavFlags() {
    const items = (this.data.items || []).map((x) => Object.assign({}, x, { favorited: store.isFavorite(x.id) }));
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

  async fetchPage(page, mode) {
    if (mode === 'append' && (this.data.finished || this.data.loading || this.data.refreshing)) return;
    const token = ++this._token;
    if (mode === 'refresh') this.setData({ refreshing: true, error: '' });
    else this.setData({ loading: true, error: '' });
    let d;
    try {
      d = await fetchGoods(page, this.data.pageSize || cfg.pageSize);
    } catch (e) {
      if (token === this._token) this.setData({ loading: false, refreshing: false, error: (e && e.message) || '加载失败' });
      return;
    }
    if (token !== this._token) return d;
    const rows = ((d && d.items) || []).map((g) => Object.assign({}, g, {
      priceYuan: centsToYuan(g.priceCents),
      images: Array.isArray(g.images) ? g.images : [],
      favorited: store.isFavorite(g.id)
    }));
    let items;
    if (mode === 'append') {
      const map = new Map();
      for (const it of (this.data.items || []).concat(rows)) {
        if (it && it.id && !map.has(it.id)) map.set(it.id, it);
      }
      items = Array.from(map.values());
    } else {
      items = rows;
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
  }
});
