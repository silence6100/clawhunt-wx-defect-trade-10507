'use strict';
const { centsToYuan, yuanToCents } = require('../../utils/format.js');
const { validateForm } = require('../../utils/validators.js');
const { fetchGoodsDetail, updateGoods } = require('../../services/goods.js');

Page({
  data: {
    form: { title: '', description: '', priceYuan: '', images: [], category: 'book' },
    categories: ['book', 'digital', 'sport', 'life'],
    loaded: false,
    loading: false,
    submitting: false,
    error: ''
  },

  onLoad(query) {
    this.goodsId = (query && query.id) || '';
    return this.load();
  },

  load() {
    if (!this.goodsId) {
      this.setData({ loading: false, loaded: false, error: '缺少商品 id' });
      return Promise.resolve();
    }
    this.setData({ loading: true, error: '' });
    return fetchGoodsDetail(this.goodsId).then((g) => {
      // TODO: 只回填标题与价格，整对象覆盖导致描述/图片/分类丢失
      this.setData({
        loaded: true,
        loading: false,
        error: '',
        form: { title: g.title || '', priceYuan: centsToYuan(g.priceCents) }
      });
      return g;
    }).catch((e) => {
      this.setData({ loading: false, loaded: false, error: (e && e.message) || '加载失败' });
    });
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ ['form.' + field]: e.detail.value });
  },

  selectCategory(e) {
    const category = e.currentTarget.dataset.category;
    if (category) this.setData({ 'form.category': category });
  },

  submit() {
    const form = this.data.form;
    const message = validateForm(form);
    if (message) {
      wx.showToast({ title: message, icon: 'none' });
      return Promise.resolve();
    }
    this.setData({ submitting: true });
    const payload = {
      title: form.title,
      description: form.description || '',
      priceCents: yuanToCents(form.priceYuan),
      images: form.images || [],
      category: form.category || 'book'
    };
    return updateGoods(this.goodsId, payload).then((data) => {
      wx.showToast({ title: '保存成功', icon: 'success' });
      wx.navigateBack();
      return data;
    }).catch((e) => {
      // TODO: 失败后 submitting 未复位；没有防连点锁
      wx.showToast({ title: (e && e.message) || '保存失败', icon: 'none' });
    });
  }
});
