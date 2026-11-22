import { upsertAdmin } from '../src/server/user-store.js';

if (!process.env.ADMIN_PASSWORD) throw new Error('请通过 ADMIN_PASSWORD 环境变量提供管理员密码');
const user = upsertAdmin({
  username: process.env.ADMIN_USERNAME || 'admin',
  password: process.env.ADMIN_PASSWORD,
  displayName: process.env.ADMIN_DISPLAY_NAME || '系统管理员'
});
console.log(`管理员已就绪：${user.username}（${user.role}）`);