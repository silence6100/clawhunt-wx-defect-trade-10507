'use strict';
// 列表本地缓存：键 goods_list_cache。
// 现行格式 v2：{ version: 2, savedAt: <ms>, items: [ ...goods ] }
// 历史格式 v1：{ version: 1, list: [ { id, title, price } ] }（price 为「元」，可能缺 images/category/priceCents）

const KEY = 'goods_list_cache';

function readList() {
  const raw = wx.getStorageSync(KEY);
  if (!raw || !Array.isArray(raw.items)) return null;
  return raw.items;
}

function writeList(items) {
  wx.setStorageSync(KEY, { version: 2, savedAt: Date.now(), items: items || [] });
}

module.exports = { KEY, readList, writeList };
