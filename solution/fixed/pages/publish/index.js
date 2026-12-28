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

  _newRequestId() {
    return 'req_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    this._requestId = null;
    this.setData({ ['form.' + field]: e.detail.value });
  },

  selectCategory(e) {
    const category = e.currentTarget.dataset.category;
    if (!category) return;
    this._requestId = null;
    this.setData({ 'form.category': category });
  },

  chooseImages() {
    const current = this.data.form.images || [];
    if (current.length >= maxImages) {
      wx.showToast({ title: '最多上传 ' + maxImages + ' 张图片', icon: 'none' });
      return;
    }
    wx.chooseMedia({
      count: maxImages - current.length,
      mediaType: ['image'],
      success: (res) => {
        const files = (res && res.tempFiles) || [];
        const paths = files.map((f) => f.tempFilePath || f.path).filter(Boolean);
        if (!paths.length) return;
        const next = current.slice();
        let overflow = false;
        let duplicated = false;
        paths.forEach((p) => {
          if (next.indexOf(p) >= 0) {
            duplicated = true;
            return;
          }
          if (next.length >= maxImages) {
            overflow = true;
            return;
          }
          next.push(p);
        });
        if (overflow || duplicated) this._requestId = null;
        this.setData({ 'form.images': next });
        if (overflow) wx.showToast({ title: '最多上传 ' + maxImages + ' 张图片，已保留前 ' + maxImages + ' 张', icon: 'none' });
        else if (duplicated) wx.showToast({ title: '已忽略重复图片', icon: 'none' });
      }
    });
  },

  removeImage(e) {
    const index = Number(e.currentTarget.dataset.index);
    const images = (this.data.form.images || []).slice();
    if (index >= 0 && index < images.length) {
      images.splice(index, 1);
      this._requestId = null;
      this.setData({ 'form.images': images });
    }
  },

  submit() {
    if (this.data.submitting) return Promise.resolve();
    const form = this.data.form;
    const message = validateForm(form);
    if (message) {
      wx.showToast({ title: message, icon: 'none' });
      return Promise.resolve();
    }
    if (!this._requestId) this._requestId = this._newRequestId();
    const payload = {
      title: String(form.title || '').trim(),
      description: String(form.description || '').trim(),
      priceCents: yuanToCents(String(form.priceYuan || '').trim()),
      images: (form.images || []).slice(),
      category: form.category || 'book',
      clientRequestId: this._requestId
    };
    this.setData({ submitting: true });
    return createGoods(payload).then((data) => {
      this._requestId = null;
      wx.showToast({ title: '发布成功', icon: 'success' });
      wx.navigateBack();
      return data;
    }).catch((e) => {
      wx.showToast({ title: (e && e.message) || '发布失败', icon: 'none' });
    }).then((r) => {
      this.setData({ submitting: false });
      return r;
    });
  }
});
