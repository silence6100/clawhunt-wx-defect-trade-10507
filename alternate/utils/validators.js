'use strict';
// 第二实现·校验：规则表 + 逐项检查。

const { yuanToCents } = require('./format.js');

const TITLE_MAX = 40;
const DESC_MAX = 500;
const PRICE_MIN_CENTS = 1;
const PRICE_MAX_CENTS = 9999999;

function text(v) {
  return String(v === undefined || v === null ? '' : v).trim();
}

function checkTitle(v) {
  const n = text(v).length;
  return n >= 1 && n <= TITLE_MAX ? '' : '标题需为 1-40 个字';
}

function checkDescription(v) {
  return text(v).length <= DESC_MAX ? '' : '描述最多 500 字';
}

function checkPrice(v) {
  const s = text(v);
  if (!s) return '请填写价格';
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return '价格最多两位小数';
  const c = yuanToCents(s);
  if (!Number.isInteger(c) || c < PRICE_MIN_CENTS) return '价格需大于 0 元';
  if (c > PRICE_MAX_CENTS) return '价格最高 99999.99 元';
  return '';
}

const RULES = [
  ['title', checkTitle],
  ['description', checkDescription],
  ['priceYuan', checkPrice]
];

function validateTitle(v) { return checkTitle(v); }
function validateDescription(v) { return checkDescription(v); }
function validatePrice(v) { return checkPrice(v); }

function validateForm(form) {
  const f = form || {};
  for (const rule of RULES) {
    const msg = rule[1](f[rule[0]]);
    if (msg) return msg;
  }
  return '';
}

module.exports = {
  TITLE_MAX,
  DESC_MAX,
  PRICE_MIN_CENTS,
  PRICE_MAX_CENTS,
  validateTitle,
  validateDescription,
  validatePrice,
  validateForm
};
