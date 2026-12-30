// Chạy web với dữ liệu riêng và Zernio giả lập: node test/thu.mjs <thư mục dữ liệu thử>  (khóa: sk_test)
import { fakeZernio } from './fake-zernio.mjs';
if (!process.argv[2]) { console.error('Thiếu thư mục dữ liệu thử'); process.exit(1); }
process.env.DATA_DIR = process.argv[2]; process.env.PORT ??= '4400'; process.env.NO_OPEN = '1';
process.env.ZERNIO_BASE = (await fakeZernio()).url;
await import('../server.mjs');
