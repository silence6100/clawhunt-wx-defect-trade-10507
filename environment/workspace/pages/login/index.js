'use strict';
const { request } = require('../../utils/request.js');

Page({
  data: {
    username: '',
    password: '',
    submitting: false
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [field]: e.detail.value });
  },

  login() {
    if (this.data.submitting) return Promise.resolve();
    this.setData({ submitting: true });
    return request({
      url: '/api/auth/login',
      method: 'POST',
      data: { username: this.data.username, password: this.data.password },
      noAuth: true
    }).then((d) => {
      wx.setStorageSync('token', d.token);
      wx.setStorageSync('refreshToken', d.refreshToken);
      wx.showToast({ title: '登录成功', icon: 'success' });
      wx.navigateBack();
      return d;
    }).catch((e) => {
      wx.showToast({ title: (e && e.message) || '登录失败', icon: 'none' });
    }).then((r) => {
      this.setData({ submitting: false });
      return r;
    });
  }
});
