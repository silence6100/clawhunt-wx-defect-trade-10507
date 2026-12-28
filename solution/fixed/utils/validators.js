'use strict';
// 表单校验（参考解）：所有文本先 trim 再判断；价格必须是合法金额格式并落在 0.01–99999.99 元。

const { yuanToCents } = require('./format.js');

const TITLE_MAX = 40;
const DESC_MAX = 500;
const PRICE_MIN_CENTS = 1;
const PRICE_MAX_CENTS = 9999999;
const PRICE_RE = /^\d+(\.\d{1,2})?$/;

function toText(v) {
  return String(v === undefined || v === null ? '' : v).trim();
}

function validateTitle(title) {
  const t = toText(title);
  if (t.length < 1 || t.length > TITLE_MAX) return '标题长度需为 1-40 个字';
  return '';
}

function validateDescription(description) {
  const t = toText(description);
  if (t.length > DESC_MAX) return '描述不能超过 500 个字';
  return '';
}

function validatePrice(priceYuan) {
  const s = toText(priceYuan);
  if (!s) return '请填写价格';
  if (!PRICE_RE.test(s)) return '价格格式不正确，最多保留两位小数';
  const cents = yuanToCents(s);
  if (!Number.isInteger(cents) || cents < PRICE_MIN_CENTS) return '价格必须大于 0';
  if (cents > PRICE_MAX_CENTS) return '价格不能超过 99999.99 元';
  return '';
}

function validateForm(form) {
  const f = form || {};
  return validateTitle(f.title) || validateDescription(f.description) || validatePrice(f.priceYuan);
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
