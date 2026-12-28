'use strict';
// 全局状态（参考解）：收藏与未读数统一读写本地缓存并迁移旧数据；
// 变更时通知所有订阅页面，并同步 TabBar 红点（index=1 为消息页）。

function normalizeFavorites(raw) {
  if (Array.isArray(raw)) return raw.filter((x) => typeof x === 'string' && x);
  if (typeof raw === 'string') return raw.split(',').map((s) => s.trim()).filter(Boolean);
  return [];
}

let favorites = new Set();
let unread = 0;
let listeners = [];
let loaded = false;

function current() {
  return { favorites: Array.from(favorites), unread: unread };
}

function emit(type) {
  const snapshot = current();
  listeners.slice().forEach((fn) => {
    try { fn({ type: type, favorites: snapshot.favorites, unread: snapshot.unread }); } catch (e) { /* 订阅者异常不影响其它页面 */ }
  });
}

function syncBadge() {
  if (unread > 0) {
    wx.setTabBarBadge({ index: 1, text: unread > 99 ? '99+' : String(unread) });
  } else {
    wx.removeTabBarBadge({ index: 1 });
  }
}

function init() {
  const rawFav = wx.getStorageSync('favorites');
  favorites = new Set(normalizeFavorites(rawFav));
  if (typeof rawFav === 'string') {
    wx.setStorageSync('favorites', Array.from(favorites));
  }

  let rawUnread = wx.getStorageSync('unread_count');
  if (rawUnread === undefined || rawUnread === null || rawUnread === '') {
    const legacy = wx.getStorageSync('unread_msg');
    if (legacy !== undefined && legacy !== null && legacy !== '') {
      rawUnread = Number(legacy) || 0;
      wx.setStorageSync('unread_count', rawUnread);
    } else {
      rawUnread = 0;
    }
  }
  unread = Math.max(0, Number(rawUnread) || 0);
  loaded = true;
  syncBadge();
  return current();
}

function getFavorites() {
  if (!loaded) init();
  return Array.from(favorites);
}

function isFavorite(id) {
  if (!loaded) init();
  return favorites.has(id);
}

function setFavorite(id, on) {
  if (!loaded) init();
  if (on) favorites.add(id);
  else favorites.delete(id);
  wx.setStorageSync('favorites', Array.from(favorites));
  emit('favorite');
  return favorites.has(id);
}

function getUnread() {
  if (!loaded) init();
  return unread;
}

function setUnread(n) {
  if (!loaded) init();
  unread = Math.max(0, Number(n) || 0);
  wx.setStorageSync('unread_count', unread);
  syncBadge();
  emit('unread');
  return unread;
}

function subscribe(fn) {
  if (typeof fn !== 'function') return function () {};
  listeners.push(fn);
  return function unsubscribe() {
    const i = listeners.indexOf(fn);
    if (i >= 0) listeners.splice(i, 1);
  };
}

module.exports = { init, getFavorites, isFavorite, setFavorite, getUnread, setUnread, subscribe };
