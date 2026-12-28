'use strict';
const { yuanToCents } = require('../../utils/format.js');
const { validateForm } = require('../../utils/validators.js');
const { createGoods } = require('../../services/goods.js');
const { maxImages } = require('../../config.js');

Page({
  data: {
    form: { title: '', description: '', priceYuan: '', images: [], category: 'book' },
    categories: ['book', 'digital', 'sport', 'life'],
    submitting: false
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ ['form.' + field]: e.detail.value });
  },

  selectCategory(e) {
    const category = e.currentTarget.dataset.category;
    if (category) this.setData({ 'form.category': category });
  },

  chooseImages() {
    // TODO: 未限制总数 9 张、未去重、超限也未提示
    wx.chooseMedia({
      count: maxImages,
      mediaType: ['image'],
      success: (res) => {
        const files = (res && res.tempFiles) || [];
        const paths = files.map((f) => f.tempFilePath || f.path).filter(Boolean);
        if (!paths.length) return;
        this.setData({ 'form.images': this.data.form.images.concat(paths) });
      }
    });
  },

  removeImage(e) {
    const index = Number(e.currentTarget.dataset.index);
    const images = this.data.form.images.slice();
    if (index >= 0 && index < images.length) {
      images.splice(index, 1);
      this.setData({ 'form.images': images });
    }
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
      images: form.images.slice(),
      category: form.category
    };
    return createGoods(payload).then((data) => {
      wx.showToast({ title: '发布成功', icon: 'success' });
      wx.navigateBack();
      return data;
    }).catch((e) => {
      // TODO: 失败后 submitting 未复位；也没有防连点锁与幂等键
      wx.showToast({ title: (e && e.message) || '发布失败', icon: 'none' });
    });
  }
});
