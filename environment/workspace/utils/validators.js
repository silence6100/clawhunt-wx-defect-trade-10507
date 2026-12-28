'use strict';
// 发布/编辑表单校验。约定：validate* 返回错误文案，空字符串表示通过。

const TITLE_MAX = 40;
const DESC_MAX = 500;
const PRICE_MIN_CENTS = 1;
const PRICE_MAX_CENTS = 9999999;

function validateTitle(title) {
  const s = String(title === undefined || title === null ? '' : title);
  if (s.length < 1 || s.length > TITLE_MAX) return '标题长度需为 1-40 个字';
  return '';
}

function validateDescription(description) {
  // TODO: 描述长度上限 500 字，当前未校验
  return '';
}

function validatePrice(priceYuan) {
  const n = parseFloat(priceYuan);
  if (isNaN(n)) return '请填写正确的价格';
  if (n <= 0) return '价格必须大于 0';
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
