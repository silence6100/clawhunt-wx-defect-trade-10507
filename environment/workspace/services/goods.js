'use strict';
const { request } = require('../utils/request.js');

function fetchGoods(page, pageSize) {
  return request({ url: '/api/goods?page=' + page + '&pageSize=' + pageSize, method: 'GET' });
}

function fetchGoodsDetail(id) {
  return request({ url: '/api/goods/' + encodeURIComponent(id), method: 'GET' });
}

function createGoods(payload) {
  return request({ url: '/api/goods', method: 'POST', data: payload });
}

function updateGoods(id, payload) {
  return request({ url: '/api/goods/' + encodeURIComponent(id), method: 'PUT', data: payload });
}

module.exports = { fetchGoods, fetchGoodsDetail, createGoods, updateGoods };
