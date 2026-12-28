'use strict';
const { fetchGoods } = require('../../services/goods.js');
const cache = require('../../utils/cache.js');
const { pageSize } = require('../../config.js');
const { centsToYuan } = require('../../utils/format.js');
const store = require('../../utils/store.js');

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
    const cached = cache.readList();
    if (cached && cached.length) this.setData({ items: cached });
    return this.fetchPage(1, 'initial');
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
    if (this.data.finished) return Promise.resolve();
    // TODO: 并发触发时没有在途请求锁，也不做去重，会重复追加同一页
    return this.fetchPage(this.data.page + 1, 'append');
  },

  onPullDownRefresh() {
    this.setData({ refreshing: true });
    // TODO: 没有作废在途分页请求，慢响应回来后仍会覆盖/追加
    return this.fetchPage(1, 'refresh').then(() => {
      this.setData({ refreshing: false });
      wx.stopPullDownRefresh();
    });
  },

  fetchPage(page, mode) {
    const size = this.data.pageSize || pageSize;
    if (mode !== 'refresh') this.setData({ loading: true, error: '' });
    return fetchGoods(page, size).then((d) => {
      const incoming = ((d && d.items) || []).map((g) => Object.assign({}, g, {
        priceYuan: centsToYuan(g.priceCents),
        images: Array.isArray(g.images) ? g.images : [],
        favorited: store.isFavorite(g.id)
      }));
      const items = mode === 'append' ? this.data.items.concat(incoming) : incoming;
      const total = Number(d && d.total) || 0;
      this.setData({
        items: items,
        page: page,
        total: total,
        finished: items.length >= total,
        loading: false
      });
      cache.writeList(items);
      return d;
    }).catch((e) => {
      this.setData({ loading: false, error: (e && e.message) || '加载失败' });
    });
  }
});
