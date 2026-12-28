'use strict';
// 第二实现·编辑页：async/await 加载回填，逐字段 setData。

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

  async onLoad(query) {
    this.gid = (query && query.id) || '';
    await this.load();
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
        loaded: true,
        loading: false,
        error: '',
        'form.title': g.title || '',
        'form.description': g.description || '',
        'form.priceYuan': centsToYuan(g.priceCents),
        'form.images': Array.isArray(g.images) ? g.images.slice() : [],
        'form.category': g.category || 'book'
      });
    } catch (e) {
      this.setData({ loading: false, loaded: false, error: (e && e.message) || '加载失败' });
    }
  },

  onInput(e) {
    this.setData({ ['form.' + e.currentTarget.dataset.field]: e.detail.value });
  },

  selectCategory(e) {
    const c = e.currentTarget.dataset.category;
    if (c) this.setData({ 'form.category': c });
  },

  async submit() {
    if (this.data.submitting) return;
    const f = this.data.form;
    const err = validateForm(f);
    if (err) {
      wx.showToast({ title: err, icon: 'none' });
      return;
    }
    this.setData({ submitting: true });
    try {
      const saved = await updateGoods(this.gid, {
        title: String(f.title).trim(),
        description: String(f.description || '').trim(),
        priceCents: yuanToCents(String(f.priceYuan).trim()),
        images: Array.isArray(f.images) ? f.images.slice() : [],
        category: f.category || 'book'
      });
      wx.showToast({ title: '保存成功', icon: 'success' });
      wx.navigateBack();
      return saved;
    } catch (e) {
      wx.showToast({ title: (e && e.message) || '保存失败', icon: 'none' });
    } finally {
      this.setData({ submitting: false });
    }
  }
});
