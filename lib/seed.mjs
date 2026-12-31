const CTA = `Bạn thấy sao, bình luận cho mình biết nhé!
Lưu lại kẻo lúc cần lại quên nha.
Gửi cho người bạn nghĩ đến đầu tiên đi!
Theo dõi kênh để xem thêm đồ hay mỗi ngày nhé.
Ai giống mình thì điểm danh nào!
Muốn xem kỹ phần nào thì bình luận bên dưới nha.`;

// Video ngắm người đẹp: thả thính nhẹ, không nhắc chuyện mua bán.
const MUSE_CTA = `Xem lại lần nữa không, thú thật đi?
Trụ được mấy giây, bình luận xem nào.
Thích thì thả tim, đừng ngắm chùa nha.
Theo dõi đi, mai còn gặp lại.
Bạn chấm mấy điểm nè?
Lưu lại để tối ngắm tiếp nha.
Gửi cho đứa bạn dễ rung động nhất đi.
Lỡ mê rồi thì để lại một trái tim nhé.`;
// Video không bán hàng.
const PLAIN_CTA = `Bạn thấy sao, bình luận cho mình biết nhé!
Gửi cho người bạn nghĩ đến đầu tiên đi!
Theo dõi mình để xem thêm video mới nhé.
Thích thì thả tim cho mình vui nha.`;

export const PRODUCTS = [
  { name: 'Máy chà gót chân', heard: 'gót chân, chà gót, da gót, rà gót, da chết, gót', match: 'mc, chà gót, cha got, got chan', fixed_tags: '#maychagotchan #gotchan', pool_tags: '#chamsocchan #reviewdogiadung #dodunghay #meohay #lamdeptainha #xuhuong #tienichgiadinh',
    hooks: `Chăn xước hết rồi, thủ phạm lại là hai cái gót chân 😅
Gót chân hay vỏ cây, nhìn kỹ rồi hãy trả lời nha 🤣
Rà tới đâu bong tới đó, nhìn mà đã con mắt ✨
Tưởng tường bong vữa, hóa ra là gót chân của ai đó 😂
Mang tất cũng không giấu được đôi gót này nữa rồi 🧦
Dán miếng nhám, bật máy, rà nhẹ là thấy khác liền 👣
Ngại đi dép hở gót vì lý do này đây 🙈
Tối rảnh ngồi rà gót chân mà cuốn quên giờ luôn 😆
Mở hộp em máy hồng chuyên trị gót chân thô ráp 🎀
Cả nhà tranh nhau một chiếc máy rà gót 😄
Mùa hanh khô, gót chân lên tiếng trước tiên 🍂
Nhìn lớp da chết rơi ra mà giật mình 😳` },
  { name: 'Cân heo hồng', heard: 'heo hồng, cân điện tử, chiếc cân, cái cân, lên cân, em cân, cân sức khỏe, cân', match: 'cân, can heo, can hong, heo hong', fixed_tags: '#candientu #heohong', pool_tags: '#cansuckhoe #decorphong #dodungcute #mauhong #reviewdogiadung #xuhuong #tienichgiadinh',
    hooks: `Tưởng đồ decor, hóa ra là cái cân 🐷
Cân gì mà nhìn đáng yêu thế này 💗
Bước lên cân mà vẫn cười được là nhờ em heo này 😆
Góc phòng màu hồng còn thiếu đúng một em heo 🎀
Hội mê màu hồng tập hợp nào 💕
Nhỏ gọn, dễ thương, để đâu cũng xinh 🐽
Mỗi sáng gặp em heo hồng một lần cho có động lực 💪
Mở hộp chiếc cân heo hồng siêu cute 📦
Cân thì vui đấy, còn con số thì thôi mình không nói 🤫
Có em cân này là hết lý do trốn cân nha 😂` },
  { name: 'Vở Ô Mễ', heard: 'vở ô mễ, ô mễ, quyển vở, cuốn vở, xấp vở, vở', match: 'vở, o me, ô mễ', fixed_tags: '#vo #dodunghoctap', pool_tags: '#vohocsinh #hocsinh #gochoctap #backtoschool #studywithme #xuhuong #reviewdohoctap',
    hooks: `Vở xinh thế này thì ai nỡ viết ẩu 📒
Mở vở ra là muốn học bài liền ✏️
Góc học tập có thêm em vở này là đủ xinh 🌷
Hội nghiện mua vở mới điểm danh 🙋
Vở cũ còn chưa hết mà vẫn muốn thêm quyển này 😅
Lật thử từng trang cùng mình nhé 📖
Có vở mới, chữ tự nhiên đẹp hơn hẳn 😆
Cùng mình mở mấy quyển vở mới nha 🎁` },
  { name: 'Bút Deli', heard: 'bút deli, bút gel, cây bút, set bút, ngòi, mực, bút', match: 'bút, deli', fixed_tags: '#butdeli #dodunghoctap', pool_tags: '#but #vanphongpham #hocsinh #gochoctap #studywithme #xuhuong #reviewdohoctap',
    hooks: `Hộp bút lại có thêm thành viên mới 🖊️
Viết thử vài dòng xem em bút này thế nào ✍️
Bút mượn thì nhiều, bút trả lại thì không 😂
Hội mê văn phòng phẩm ghé xem nào 🙋
Có bút mới là có động lực chép bài 📚
Một cây bút vừa tay là đủ vui cả buổi học 😄
Mở hộp bút Deli cùng mình nha 📦
Cất kỹ kẻo cả lớp mượn mất 🤫` },
  { name: 'Giấy Topgia tặng cốc', heard: 'topgia, top gia, bịch giấy, khăn giấy, giấy', match: 'giấy, topgia, top gia', fixed_tags: '#topgia #giayan', pool_tags: '#dogiadung #giadinh #noitro #tienichgiadinh #reviewdogiadung #xuhuong #muasamthongminh',
    hooks: `Mua giấy mà được tặng thêm cốc 🎁
Nhà lúc nào cũng hết giấy đúng lúc cần 😅
Năm bịch giấy và một chiếc cốc về nhà mình rồi 📦
Món nhỏ mà nhà nào cũng phải có 🏠
Mở kiện giấy xem được tặng cốc gì nào ☕
Người giữ tay hòm chìa khóa chắc sẽ thích món này 😄
Trữ sẵn trong nhà cho yên tâm 🧻
Mua giấy vì cần, vui vì có cốc 😆` },
  { name: 'Máy hút bụi cầm tay', heard: 'hút bụi, máy hút, bụi', match: 'hút bụi, hut bui', fixed_tags: '#mayhutbui #hutbuicamtay', pool_tags: '#dondep #dogiadung #dodunghay #reviewdogiadung #tienichgiadinh #xuhuong #meohay',
    hooks: `Bụi ở mấy góc này tưởng sạch mà không hề 😳
Dọn góc nhỏ thôi mà nhìn đã mắt ghê ✨
Vụn bánh rơi một chút là có việc cho em này liền 😆
Nhìn bụi biến mất mà thấy nhẹ cả người 🧹
Góc khó dọn nhất nhà bạn là góc nào? 👀
Lười lôi máy to ra thì có em nhỏ này 😄
Dọn nhà cùng mình một chút nha 🏠
Ai mê xem dọn dẹp thì dừng lại đây nè 🙋` },
  { name: 'Nhảy, thả dáng', kind: 'music', heard: '', match: 'nhảy, nhay, dance, thả dáng, tha dang, gái xinh, người mẫu, đồ bơi, đồ biển, dạo biển, bãi biển, áo yếm, hán phục, cổ trang, biến hình', fixed_tags: '#xuhuong #gaixinh', pool_tags: '#thadang #quyenru #thathinh #vibe #trending #nangtho #viral #outfit #fyp #khichat', ctas: MUSE_CTA,
    hooks: `Nhìn lâu một chút thôi, coi chừng say đó 🍷
Đừng nhìn vào mắt, dễ lạc lắm 🌙
Có những ánh nhìn làm người ta quên cả lướt 🔥
Lỡ rung động rồi thì tính sao đây 🫦
Ngọt vừa đủ, còn lại để anh tự đoán 🍒
Chỉ là một cái ngoảnh lại, mà ai đó đứng hình 😏
Dịu dàng là thật, mà nguy hiểm cũng là thật 🖤
Đêm nay ai làm tim anh lỡ nhịp thế 💋
Không cần nói gì, ánh mắt nói hộ rồi 👀
Càng im lặng càng khó rời mắt 🌹
Lướt qua cũng được, quên được mới tài 😌
Một chút lả lơi cho ngày bớt nhạt 🥀
Đẹp thì ngắm, mê thì phải chịu nha 😉
Người ta gọi đây là vẻ đẹp khó quên ✨
Ba giây đầu là tò mò, ba giây sau là mê 🫠
Đứng yên thôi cũng đủ làm ai đó xao xuyến 🌸
Mùi hương thì không gửi được, gửi tạm ánh mắt nha 💌
Cứ từ từ mà ngắm, có ai giục đâu 🌊
Nhạc chậm lại, tim thì không 🎶
Hư một chút thôi, còn lại vẫn ngoan 😇` },
  { name: 'Video khác', kind: 'other', ctas: PLAIN_CTA, heard: '', match: '', fixed_tags: '#xuhuong', pool_tags: '#tiktokvietnam #giaitri #moingay #videohay #trending #khampha',
    hooks: `Xem tới cuối nha 👀
Lướt tới đây là có duyên rồi 😄
Dừng lại một chút xem cùng mình nè ✨
Video hôm nay có gì, xem thử nhé 🎬
Ai cũng nên xem một lần 🙌
Bạn nghĩ sao về video này? 💬
Gửi chút vui vẻ cho ngày hôm nay 🌤️
Xem xong nhớ nói mình nghe cảm nhận nha 🤗` },
].map((p) => ({ kind: 'product', ctas: CTA, ...p }));
/** Nội dung mẫu của bản trước. Ô nào người dùng chưa sửa thì được thay bằng bản mới, ô đã sửa thì giữ nguyên. */
export const OLD = [
  { kind: 'music', field: 'hooks', sha: '4af6fab55fe80c3d5dcd6cc007f45cf53dc72249d017eb6fef5c45b4adfa8abc' },
  { kind: 'music', field: 'ctas', text: CTA },
  { kind: 'music', field: 'match', text: 'nhảy, nhay, dance, thả dáng, tha dang' },
  { kind: 'music', field: 'fixed_tags', text: '#dance #nhachaymoingay' },
  { kind: 'music', field: 'pool_tags', text: '#xuhuong #tiktokvietnam #giaitri #vibe #outfit #trending #nhacviral' },
  { kind: 'other', field: 'ctas', text: CTA },
];
