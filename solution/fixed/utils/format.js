'use strict';
// 金额换算（参考解）：元 -> 分 用字符串拆分整数/小数位计算，彻底避免浮点误差。

const YUAN_RE = /^\d+(\.\d{1,2})?$/;

function yuanToCents(input) {
  const s = String(input === undefined || input === null ? '' : input).trim();
  if (!YUAN_RE.test(s)) return NaN;
  const parts = s.split('.');
  const intPart = parts[0];
  const decPart = (parts[1] || '') + '00';
  return parseInt(intPart, 10) * 100 + parseInt(decPart.slice(0, 2), 10);
}

function centsToYuan(cents) {
  const n = Number(cents);
  if (!isFinite(n)) return '0.00';
  return (n / 100).toFixed(2);
}

module.exports = { yuanToCents, centsToYuan };
