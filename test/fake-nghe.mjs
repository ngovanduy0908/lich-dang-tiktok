// Bộ nghe giả: trả lời thoại theo thứ tự video được gửi tới.
import { createInterface } from 'node:readline';
const s = (text) => [{ t: 0, text, ns: 0.01, lp: -0.2 }];
const said = [s('Đố bạn đây là gót chân hay vỏ cây. Nhìn kỹ nha.'), [], s('Em ơi anh nhớ em nhiều lắm'), s('Chiếc cân heo hồng này xinh quá đi mất thôi.'), null];
let i = 0;
createInterface({ input: process.stdin }).on('line', (l) => { const { id } = JSON.parse(l), x = said[i++]; console.log(JSON.stringify(x ? { id, segments: x } : { id, error: 'hỏng' })); });
