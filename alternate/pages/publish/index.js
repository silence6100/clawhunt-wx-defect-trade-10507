'use strict';
// 第二实现·发布页：Set 合并图片 + async/await + finally 复位。

const cfg = require('../../config.js');
const { yuanToCents } = require('../../utils/format.js');
const { validateForm } = require('../../utils/validators.js');
const { createGoods } = require('../../services/goods.js');

Page({
  data: {
    form: { title: '', description: '', priceYuan: '', images: [], category: 'book' },
    categories: ['book', 'digital', 'sport', 'life'],
    submitting: false
  },

  onInput(e) {
    this._idem = '';
    this.setData({ ['form.' + e.currentTarget.dataset.field]: e.detail.value });
  },

  selectCategory(e) {
    const c = e.currentTarget.dataset.category;
    if (!c) return;
    this._idem = '';
    this.setData({ 'form.category': c });
  },

  chooseImages() {
    const list = this.data.form.images || [];
    if (list.length >= cfg.maxImages) {
      wx.showToast({ title: '最多上传 9 张图片', icon: 'none' });
      return;
    }
    wx.chooseMedia({
      count: cfg.maxImages - list.length,
      mediaType: ['image'],
      success: (res) => {
        const picked = ((res && res.tempFiles) || []).map((f) => f.tempFilePath || f.path).filter(Boolean);
        if (!picked.length) return;
        const merged = new Set(list);
        let overflow = false;
        let dup = false;
        for (const p of picked) {
          if (merged.has(p)) { dup = true; continue; }
          if (merged.size >= cfg.maxImages) { overflow = true; continue; }
          merged.add(p);
        }
        this._idem = '';
        this.setData({ 'form.images': Array.from(merged) });
        if (overflow) wx.showToast({ title: '超过 9 张上限，已忽略多余图片', icon: 'none' });
        else if (dup) wx.showToast({ title: '重复的图片已忽略', icon: 'none' });
      }
    });
  },

  removeImage(e) {
    const i = Number(e.currentTarget.dataset.index);
    const arr = (this.data.form.images || []).slice();
    if (i >= 0 && i < arr.length) {
      arr.splice(i, 1);
      this._idem = '';
      this.setData({ 'form.images': arr });
    }
  },

  async submit() {
    if (this.data.submitting) return;
    const f = this.data.form;
    const err = validateForm(f);
    if (err) {
      wx.showToast({ title: err, icon: 'none' });
      return;
    }
    if (!this._idem) this._idem = 'alt-' + Date.now() + '-' + Math.floor(Math.random() * 1e9);
    this.setData({ submitting: true });
    try {
      const saved = await createGoods({
        title: String(f.title).trim(),
        description: String(f.description || '').trim(),
        priceCents: yuanToCents(String(f.priceYuan).trim()),
        images: (f.images || []).slice(),
        category: f.category || 'book',
        clientRequestId: this._idem
      });
      this._idem = '';
      wx.showToast({ title: '发布成功', icon: 'success' });
      wx.navigateBack();
      return saved;
    } catch (e) {
      wx.showToast({ title: (e && e.message) || '发布失败', icon: 'none' });
    } finally {
      this.setData({ submitting: false });
    }
  }
});
