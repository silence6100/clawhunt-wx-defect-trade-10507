// 运行配置：本机 mock 服务地址与分页/图片/轮询参数。
// 测试环境由 harness 把请求重定向到随机端口，无需修改此文件。
const config = {
  baseUrl: 'http://127.0.0.1:3000',
  pageSize: 10,
  maxImages: 9,
  pollIntervalMs: 15000,
  loginPage: '/pages/login/index'
};

module.exports = config;
