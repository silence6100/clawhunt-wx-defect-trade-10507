'use strict';
// 统一请求封装：注入登录态、解包 { code, data, message }、处理 401 后的 token 刷新。
//
// 约定：
//   - 请求体/响应体均为 JSON；成功响应形如 { code: 0, data: ... }
//   - 登录态存于本地缓存：token / refreshToken
//   - 收到 401 时调用 POST /api/auth/refresh { refreshToken } 换取新 token，
//     并发 401 只刷新一次（单飞），刷新成功后把排队中的请求用新 token 重放。

const { baseUrl } = require('../config.js');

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

function replay(item, token) {
  raw(item.opts, token).then((res) => {
    if (res.statusCode === 401 && !item.opts.noAuth) {
      return refresh().then((t) => replay(item, t));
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
          pending.forEach((p) => replay(p, token));
        }).catch(() => {
          // TODO: 刷新失败后队列里的请求永远悬挂，登录态也未清理
        });
        return;
      }
      if (isOk(res)) resolve(res.data.data);
      else reject(errorOf(res));
    }).catch((err) => reject(err));
  });
}

module.exports = { request, getToken };
