'use strict';
// 第二实现·详情页：async/await + 订阅 fav-changed 事件。

const { fetchGoodsDetail } = require('../../services/goods.js');
const { request } = require('../../utils/request.js');
const { centsToYuan } = require('../../utils/format.js');
const store = require('../../utils/store.js');

Page({
  data: { goods: null, favorited: false, loaded: false, loading: false, error: '' },

  onLoad(query) {
    store.init();
    this.gid = (query && query.id) || '';
    this._off = store.subscribe((evt) => {
      if (evt && evt.type === 'fav-changed' && this.data.goods) {
        this.setData({ favorited: store.isFavorite(this.gid) });
      }
    });
    return this.load();
  },

  onUnload() {
    if (this._off) {
      this._off();
      this._off = null;
    }
  },

  onShow() {
    if (this.data.goods) this.setData({ favorited: store.isFavorite(this.gid) });
  },

  async load() {
    if (!this.gid) {
      this.setData({ loading: false, loaded: false, error: '缺少商品 id' });
      return;
    }
    this.setData({ loading: true, error: '' });
    try {
      const g = await fetchGoodsDetail(this.gid);
      this.setData({
        goods: Object.assign({}, g, { priceYuan: centsToYuan(g.priceCents) }),
        loaded: true,
        loading: false,
        error: '',
        favorited: store.isFavorite(g.id)
      });
      return g;
    } catch (e) {
      this.setData({ loading: false, loaded: false, error: (e && e.message) || '加载失败' });
    }
  },

  async toggleFavorite() {
    const want = !this.data.favorited;
    try {
      const d = await request({
        url: '/api/goods/' + encodeURIComponent(this.gid) + '/favorite',
        method: 'POST',
        data: { on: want }
      });
      const val = store.setFavorite(this.gid, !!(d && d.favorited));
      this.setData({ favorited: val });
      return d;
    } catch (e) {
      wx.showToast({ title: (e && e.message) || '操作失败', icon: 'none' });
    }
  }
});
