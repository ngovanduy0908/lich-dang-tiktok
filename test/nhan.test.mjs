import test from 'node:test';
import assert from 'node:assert/strict';
import { detect } from '../lib/nhan.mjs';
import { PRODUCTS } from '../lib/seed.mjs';
const seg = (text, o = {}) => ({ text, ns: 0.01, lp: -0.2, ...o });
const name = (...s) => detect(s, PRODUCTS).product.name;
test('nhận sản phẩm theo lời nói có dấu', () => {
  assert.equal(name(seg('Bạn cần xem cái này, rà tới đâu gót chân mịn tới đó')), 'Máy chà gót chân');
  assert.equal(name(seg('Chiếc cân heo hồng dễ thương')), 'Cân heo hồng');
  assert.equal(name(seg('Quyển vở này viết êm')), 'Vở Ô Mễ');
  assert.equal(name(seg('Viết chữ hán mà bút cứ lem mực, vở sạch mà lem hết. Set 5 bút gel daily, ngòi 7 ly, để cạnh quyển vở')), 'Bút Deli');
});
test('lấy câu mở đầu của video, kể cả khi không có dấu câu', () => {
  const r = detect(['Em vừa bắt quả tan chồng giấu cái hộp lạ trong tủ', 'Em nghĩ chắc ổng mua cho cô nào rồi', 'Ôi trời ơi là máy trà gót chân'].map((t) => seg(t)), PRODUCTS);
  assert.equal(r.product.name, 'Máy chà gót chân');
  assert.equal(r.hook, 'Em vừa bắt quả tang chồng giấu cái hộp lạ trong tủ.');
});
test('chỉ có nhạc, kể cả khi bộ nghe tự bịa câu, thì là video nhảy', () => {
  assert.equal(name(), 'Nhảy, thả dáng');
  assert.equal(name(seg('Hãy subscribe cho kênh Ghiền Mì Gõ Để không bỏ lỡ những video hấp dẫn')), 'Nhảy, thả dáng');
  assert.equal(name(seg('la la la', { ns: 0.9 })), 'Nhảy, thả dáng');
});
test('lời lạ có thể là bài hát nên không được đưa vào caption', () => {
  const r = detect([seg('Em ơi anh nhớ em nhiều lắm')], PRODUCTS);
  assert.equal(r.product.name, 'Video khác'); assert.equal(r.hook, '');
  assert.equal(name(seg('Em như hạt bụi bay trong gió')), 'Video khác');
});
