'use strict';
// 第二实现·请求封装：async/await + 等待者集合；刷新失败时拒绝全部等待者，redirectTo 登录页。

const cfg = require('../config.js');

let refreshPromise = null;
const waiters = new Set();

function getToken() {
  return wx.getStorageSync('token') || '';
}

function send(opts, token) {
  const header = { 'content-type': 'application/json' };
  if (token) header.Authorization = 'Bearer ' + token;
  return new Promise((resolve, reject) => {
    wx.request({
      url: cfg.baseUrl + opts.url,
      method: opts.method || 'GET',
      data: opts.data,
      header: header,
      timeout: opts.timeout || 10000,
      success: resolve,
      fail: reject
    });
  });
}

function ok(res) {
  return !!(res && res.statusCode >= 200 && res.statusCode < 300 && res.data && res.data.code === 0);
}

function toError(res) {
  const d = (res && res.data) || {};
  const e = new Error(d.message || '请求失败');
  e.code = d.code || (res && res.statusCode) || 0;
  e.statusCode = (res && res.statusCode) || 0;
  return e;
}

function doRefresh() {
  const rt = wx.getStorageSync('refreshToken') || '';
  return send({ url: '/api/auth/refresh', method: 'POST', data: { refreshToken: rt } }, '').then((res) => {
    if (ok(res) && res.data.data && res.data.data.token) {
      wx.setStorageSync('token', res.data.data.token);
      return res.data.data.token;
    }
    const e = toError(res);
    e.statusCode = 401;
    e.code = 401;
    throw e;
  });
}

function expire() {
  wx.removeStorageSync('token');
  wx.removeStorageSync('refreshToken');
  wx.showToast({ title: '登录状态已过期，请重新登录', icon: 'none' });
  wx.redirectTo({ url: cfg.loginPage });
}

function waitForRefresh() {
  if (!refreshPromise) {
    refreshPromise = doRefresh().then((token) => {
      refreshPromise = null;
      const pending = Array.from(waiters);
      waiters.clear();
      pending.forEach((w) => w.resolve(token));
    }).catch((err) => {
      refreshPromise = null;
      const pending = Array.from(waiters);
      waiters.clear();
      pending.forEach((w) => w.reject(err));
      expire();
    });
  }
  return new Promise((resolve, reject) => { waiters.add({ resolve: resolve, reject: reject }); });
}

async function request(opts) {
  const o = opts || {};
  let token = getToken();
  let res = await send(o, token);
  if (res.statusCode === 401 && !o.noAuth) {
    token = await waitForRefresh();
    res = await send(o, token);
    if (res.statusCode === 401) {
      expire();
      throw toError(res);
    }
  }
  if (ok(res)) return res.data.data;
  throw toError(res);
}

module.exports = { request, getToken };
