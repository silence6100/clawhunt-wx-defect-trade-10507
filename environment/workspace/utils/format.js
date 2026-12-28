'use strict';
// 金额换算：页面以「元」输入，接口以「分」为整数提交与存储。

function yuanToCents(input) {
  const s = String(input === undefined || input === null ? '' : input).trim();
  if (!s) return NaN;
  const n = parseFloat(s);
  if (isNaN(n)) return NaN;
  // TODO: 浮点乘法存在精度误差（如 19.9 * 100 = 1989.999...）
  return Math.floor(n * 100);
}

function centsToYuan(cents) {
  const n = Number(cents);
  if (!isFinite(n)) return '0.00';
  return (n / 100).toFixed(2);
}

module.exports = { yuanToCents, centsToYuan };
