'use strict';
// 轻量全局状态：收藏集合 + 未读消息数。
// 约定：
//   - 收藏持久化在本地缓存 favorites；未读数持久化在 unread_count
//   - 历史数据：favorites 可能是逗号分隔字符串（如 "g_001,g_003"），未读数可能只有 unread_msg
//   - 跨页共享：任一页面修改收藏/未读后，其它页面应能同步（事件通知 + TabBar 红点）

let favorites = new Set(wx.getStorageSync('favorites') || []);
let unread = Number(wx.getStorageSync('unread_count') || 0);

function init() {}

function getFavorites() {
  return favorites;
}

function isFavorite(id) {
  return favorites.has(id);
}

function setFavorite(id, on) {
  if (on) favorites.add(id);
  else favorites.delete(id);
  wx.setStorageSync('favorites', Array.from(favorites));
  return !!on;
}

function getUnread() {
  return unread;
}

function setUnread(n) {
  unread = Number(n) || 0;
  wx.setStorageSync('unread_count', unread);
}

function subscribe() {
  return function () {};
}

module.exports = { init, getFavorites, isFavorite, setFavorite, getUnread, setUnread, subscribe };
