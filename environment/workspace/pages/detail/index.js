'use strict';
const { fetchGoodsDetail } = require('../../services/goods.js');
const { request } = require('../../utils/request.js');
const { centsToYuan } = require('../../utils/format.js');
const store = require('../../utils/store.js');

Page({
  data: {
    goods: null,
    favorited: false,
    loaded: false,
    loading: false,
    error: ''
  },

  onLoad(query) {
    store.init();
    this.goodsId = (query && query.id) || '';
    return this.load();
  },

  onShow() {
    if (this.data.goods) this.setData({ favorited: store.isFavorite(this.data.goods.id) });
  },

  load() {
    if (!this.goodsId) {
      this.setData({ loading: false, loaded: false, error: '缺少商品 id' });
      return Promise.resolve();
    }
    this.setData({ loading: true, error: '' });
    return fetchGoodsDetail(this.goodsId).then((g) => {
      this.setData({
        goods: Object.assign({}, g, { priceYuan: centsToYuan(g.priceCents) }),
        loaded: true,
        loading: false,
        favorited: store.isFavorite(g.id)
      });
      return g;
    }).catch((e) => {
      this.setData({ loading: false, loaded: false, error: (e && e.message) || '加载失败' });
    });
  },

  toggleFavorite() {
    const target = !this.data.favorited;
    return request({
      url: '/api/goods/' + encodeURIComponent(this.goodsId) + '/favorite',
      method: 'POST',
      data: { on: target }
    }).then((d) => {
      // TODO: 只改本页 data，未写入全局状态，也不通知其它页面
      this.setData({ favorited: !!d.favorited });
      return d;
    }).catch((e) => {
      wx.showToast({ title: (e && e.message) || '操作失败', icon: 'none' });
    });
  }
});
