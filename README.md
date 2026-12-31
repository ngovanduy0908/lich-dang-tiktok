# Lịch đăng TikTok

Web chạy trên máy cá nhân: thả nhiều video vào, web tự nghe lời thoại để nhận ra sản phẩm, viết caption kèm hashtag rồi tự xếp lịch cho nhiều kênh TikTok.

## Chạy

Cần có sẵn: Node.js 24 trở lên, ffmpeg, Python 3 với `faster-whisper`. Không cần `npm install`.

Bấm đúp `dong-goi.bat` một lần để tạo app và đặt icon ra desktop. Từ đó chỉ cần bấm icon **Lịch đăng TikTok**. App mở máy chủ ẩn, hiện cửa sổ riêng và tự tắt máy chủ khi đóng cửa sổ (nếu đang gửi bài hoặc viết caption thì làm xong mới tắt).

Đừng di chuyển thư mục code sau khi tạo icon; nếu có, chạy lại `dong-goi.bat`. Nhật ký lỗi nằm ở `data/app.log`.

Muốn chạy trong trình duyệt thì bấm đúp `chay-web.bat`, hoặc:

```
npm start
```

Rồi mở http://localhost:4321.

### Máy mới: tải mô hình nghe (một lần, khoảng 1,6 GB)

```
pip install faster-whisper
python -c "from faster_whisper import download_model; download_model('large-v3-turbo')"
```

Thiếu mô hình thì web vẫn chạy, nhưng dùng caption chung thay vì caption theo nội dung video.

## Đăng bài

- **Kênh nối Zernio:** dán khóa API ở mục Kênh. Sau khi bài chuyển sang "Đã hẹn", Zernio giữ video và tự đăng, có thể tắt máy. Bài đã hẹn vẫn sửa được caption, ngày giờ và kênh, miễn là còn hơn 2 phút mới tới giờ đăng.
- **Kênh không nối:** mục Hẹn tay xuất video đánh số theo giờ đăng để tự hẹn trên TikTok Studio.

## Dữ liệu riêng

Khóa Zernio, lịch và bản sao video nằm trong `data/`, đã được chặn khỏi Git. Khi chuyển máy, hãy tự chép thư mục này.

## Kiểm thử

```
npm test
```

Bài thử dùng Zernio và bộ nghe giả lập, không đăng gì lên TikTok.

## Cấu trúc

| Đường dẫn | Việc |
|---|---|
| `server.mjs` | Máy chủ, nhận video, gửi lịch, cập nhật kết quả |
| `lib/nghe.py`, `lib/nhan.mjs` | Nghe video, nhận ra sản phẩm |
| `lib/caption.mjs`, `lib/seed.mjs` | Ghép caption, mẫu câu ban đầu |
| `lib/time.mjs` | Tự xếp lịch theo khung giờ |
| `lib/zernio.mjs` | Kết nối Zernio |
| `public/` | Giao diện |
| `app/` | Chương trình mở app, icon |
