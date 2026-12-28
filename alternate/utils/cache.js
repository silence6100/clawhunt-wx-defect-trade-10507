'use strict';
// 第二实现·列表缓存：统一归一化函数，兼容 v2 items / v1 list / 字符串 JSON。

const { yuanToCents, centsToYuan } = require('./format.js');

const KEY = 'goods_list_cache';

function clean(raw) {
  const o = raw || {};
  let cents = Number(o.priceCents);
  if (!Number.isInteger(cents) || cents < 0) {
    const legacy = (o.price === undefined || o.price === null || o.price === '') ? '' : String(o.price);
    const parsed = legacy ? yuanToCents(legacy) : NaN;
    cents = Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
  }
  return {
    id: '' + (o.id === undefined || o.id === null ? '' : o.id),
    title: '' + (o.title || ''),
    description: '' + (o.description || ''),
    priceCents: cents,
    priceYuan: centsToYuan(cents),
    images: Array.isArray(o.images) ? o.images.slice() : [],
    category: o.category || 'other',
    createdAt: Number(o.createdAt) || 0
  };
}

function readList() {
  let raw = wx.getStorageSync(KEY);
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch (e) { return null; }
  }
  if (!raw || typeof raw !== 'object') return null;
  const rows = Array.isArray(raw.items) ? raw.items : (Array.isArray(raw.list) ? raw.list : []);
  const out = [];
  for (const row of rows) {
    if (!row || row.id === undefined || row.id === null || row.id === '') continue;
    out.push(clean(row));
  }
  return out.length ? out : null;
}

function writeList(items) {
  wx.setStorageSync(KEY, { version: 2, savedAt: Date.now(), items: (items || []).map(clean) });
}

module.exports = { KEY, readList, writeList };
