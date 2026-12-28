'use strict';
// 第二实现·全局状态：Set 订阅者 + 不同的事件名（fav-changed / unread-changed），验证测试不绑定内部实现。

const listeners = new Set();
let state = { favs: [], unread: 0 };
let ready = false;

function parseFav(raw) {
  if (Array.isArray(raw)) return raw.filter((x) => typeof x === 'string' && x.length > 0);
  if (typeof raw === 'string') return raw.split(',').map((x) => x.trim()).filter(Boolean);
  return [];
}

function badge(n) {
  if (n > 0) wx.setTabBarBadge({ index: 1, text: n > 99 ? '99+' : '' + n });
  else wx.removeTabBarBadge({ index: 1 });
}

function notify(type) {
  const evt = { type: type, favorites: state.favs.slice(), unread: state.unread };
  Array.from(listeners).forEach((fn) => {
    try { fn(evt); } catch (e) { /* ignore */ }
  });
}

function init() {
  const rawFav = wx.getStorageSync('favorites');
  state.favs = Array.from(new Set(parseFav(rawFav)));
  if (typeof rawFav === 'string') wx.setStorageSync('favorites', state.favs);

  let n = wx.getStorageSync('unread_count');
  if (n === undefined || n === null || n === '') {
    const legacyRaw = wx.getStorageSync('unread_msg');
    const legacy = Number(legacyRaw);
    n = isFinite(legacy) && legacy > 0 ? legacy : 0;
    if (legacyRaw !== undefined && legacyRaw !== null && legacyRaw !== '') wx.setStorageSync('unread_count', n);
  }
  state.unread = Math.max(0, Number(n) || 0);
  ready = true;
  badge(state.unread);
  return { favorites: state.favs.slice(), unread: state.unread };
}

function ensure() {
  if (!ready) init();
}

function getFavorites() {
  ensure();
  return state.favs.slice();
}

function isFavorite(id) {
  ensure();
  return state.favs.indexOf(id) >= 0;
}

function setFavorite(id, on) {
  ensure();
  const set = new Set(state.favs);
  if (on) set.add(id); else set.delete(id);
  state.favs = Array.from(set);
  wx.setStorageSync('favorites', state.favs);
  notify('fav-changed');
  return state.favs.indexOf(id) >= 0;
}

function getUnread() {
  ensure();
  return state.unread;
}

function setUnread(n) {
  ensure();
  state.unread = Math.max(0, Number(n) || 0);
  wx.setStorageSync('unread_count', state.unread);
  badge(state.unread);
  notify('unread-changed');
  return state.unread;
}

function subscribe(fn) {
  if (typeof fn !== 'function') return function () {};
  listeners.add(fn);
  return function () { listeners.delete(fn); };
}

module.exports = { init, getFavorites, isFavorite, setFavorite, getUnread, setUnread, subscribe };
