'use strict';
// 第二实现·金额换算：先正则校验，再用 Math.round 修正浮点乘法误差。

function yuanToCents(input) {
  const raw = String(input === undefined || input === null ? '' : input).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return NaN;
  return Math.round(Number(raw) * 100);
}

function centsToYuan(cents) {
  const n = Number(cents);
  return isFinite(n) ? (n / 100).toFixed(2) : '0.00';
}

module.exports = { yuanToCents, centsToYuan };
