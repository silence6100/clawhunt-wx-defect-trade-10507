'use strict';
// 列表本地缓存（参考解）：同时兼容 v2 { items } 与 v1 { list:[{id,title,price}] }，并可解析字符串形态；
// 读出的历史条目统一归一化（priceCents / priceYuan / images / category 缺省补全）。

const { yuanToCents, centsToYuan } = require('./format.js');

const KEY = 'goods_list_cache';

function normalizeItem(raw) {
  const x = raw || {};
  let cents = Number(x.priceCents);
  if (!Number.isInteger(cents)) {
    if (x.price !== undefined && x.price !== null && x.price !== '') cents = yuanToCents(String(x.price));
  }
  if (!Number.isInteger(cents) || cents < 0) cents = 0;
  const images = Array.isArray(x.images) ? x.images.slice() : [];
  return {
    id: String(x.id === undefined || x.id === null ? '' : x.id),
    title: String(x.title === undefined || x.title === null ? '' : x.title),
    description: String(x.description === undefined || x.description === null ? '' : x.description),
    priceCents: cents,
    priceYuan: centsToYuan(cents),
    images: images,
    category: x.category || 'other',
    createdAt: Number(x.createdAt) || 0
  };
}

function readList() {
  let raw = wx.getStorageSync(KEY);
  if (!raw) return null;
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch (e) { return null; }
  }
  if (!raw || typeof raw !== 'object') return null;
  const arr = Array.isArray(raw.items) ? raw.items : (Array.isArray(raw.list) ? raw.list : null);
  if (!arr) return null;
  const items = arr
    .filter((x) => x && x.id !== undefined && x.id !== null && x.id !== '')
    .map(normalizeItem);
  return items.length ? items : null;
}

function writeList(items) {
  const list = (items || []).map(normalizeItem);
  wx.setStorageSync(KEY, { version: 2, savedAt: Date.now(), items: list });
}

module.exports = { KEY, readList, writeList };
