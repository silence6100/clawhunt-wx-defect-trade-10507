'use strict';
// 统一请求封装（参考解）：401 单飞刷新；刷新失败时所有排队请求都会被拒绝，
// 清理本地登录态、提示并跳转登录页，单飞标志复位，保证后续重新登录可恢复。

const { baseUrl, loginPage } = require('../config.js');

let refreshing = false;
let queue = [];

function getToken() {
  return wx.getStorageSync('token') || '';
}

function raw(opts, token) {
  const header = { 'content-type': 'application/json' };
  if (token) header.Authorization = 'Bearer ' + token;
  return new Promise((resolve, reject) => {
    wx.request({
      url: baseUrl + opts.url,
      method: opts.method || 'GET',
      data: opts.data,
      header: header,
      timeout: opts.timeout || 10000,
      success: (res) => resolve(res),
      fail: (err) => reject(err)
    });
  });
}

function isOk(res) {
  return !!(res && res.statusCode >= 200 && res.statusCode < 300 && res.data && res.data.code === 0);
}

function errorOf(res) {
  const data = (res && res.data) || {};
  const err = new Error(data.message || '请求失败');
  err.code = data.code || (res && res.statusCode) || 0;
  err.statusCode = (res && res.statusCode) || 0;
  return err;
}

function refresh() {
  const refreshToken = wx.getStorageSync('refreshToken') || '';
  return raw({ url: '/api/auth/refresh', method: 'POST', data: { refreshToken: refreshToken } }, '').then((res) => {
    if (isOk(res) && res.data.data && res.data.data.token) {
      wx.setStorageSync('token', res.data.data.token);
      return res.data.data.token;
    }
    const err = errorOf(res);
    err.code = 401;
    err.statusCode = 401;
    throw err;
  });
}

function handleSessionExpired() {
  wx.removeStorageSync('token');
  wx.removeStorageSync('refreshToken');
  wx.showToast({ title: '登录已失效，请重新登录', icon: 'none' });
  wx.reLaunch({ url: loginPage });
}

function failAll(err) {
  refreshing = false;
  const pending = queue;
  queue = [];
  pending.forEach((item) => item.reject(err));
  handleSessionExpired();
}

function replay(item, token, attempt) {
  raw(item.opts, token).then((res) => {
    if (res.statusCode === 401 && !item.opts.noAuth) {
      if (attempt >= 1) {
        item.reject(errorOf(res));
        handleSessionExpired();
        return;
      }
      return refresh().then((t) => replay(item, t, attempt + 1)).catch((e) => {
        item.reject(e);
      });
    }
    if (isOk(res)) item.resolve(res.data.data);
    else item.reject(errorOf(res));
  }).catch((e) => item.reject(e));
}

function request(opts) {
  return new Promise((resolve, reject) => {
    const item = { opts: opts || {}, resolve: resolve, reject: reject };
    raw(item.opts, getToken()).then((res) => {
      if (res.statusCode === 401 && !item.opts.noAuth) {
        queue.push(item);
        if (refreshing) return;
        refreshing = true;
        refresh().then((token) => {
          refreshing = false;
          const pending = queue;
          queue = [];
          pending.forEach((p) => replay(p, token, 0));
        }).catch((err) => failAll(err));
        return;
      }
      if (isOk(res)) resolve(res.data.data);
      else reject(errorOf(res));
    }).catch((err) => reject(err));
  });
}

module.exports = { request, getToken };
