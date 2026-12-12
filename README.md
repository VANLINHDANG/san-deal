# Săn deal

App săn khuyến mãi cho việc mua sắm cá nhân, chạy trên Cloudflare Worker.

- **Theo dõi giá:** dán link sản phẩm, đặt giá bạn muốn mua. App lưu lịch sử giá và đánh dấu món nào đã rẻ đúng mức.
- **Tự lấy giá:** máy chủ tự lấy giá lúc 8h, 11h, 14h, 17h, 20h (giờ Việt Nam), rồi báo Telegram khi giá xuống tới mức bạn muốn.
- **So sánh giá:** cùng một món trên nhiều sàn được xếp cạnh nhau, tính cả mã giảm giá.
- **Mã giảm giá:** lưu mã, hạn dùng, đơn tối thiểu. App tự trừ mã vào giá món cùng sàn và nhắc khi mã sắp hết hạn.

Sàn hỗ trợ: Shopee, Lazada, Tiki, TikTok Shop, Bách Hóa Xanh, WinMart, Co.op Online và sàn khác.

## Tự lấy giá được ở đâu

Các sàn chặn máy chủ ở mức khác nhau. Khi không lấy được, thẻ sản phẩm ghi lý do và bạn nhập giá bằng tay, phần còn lại của app vẫn chạy bình thường.

| Sàn | Cách lấy | Dự kiến |
|---|---|---|
| Tiki | API công khai của Tiki | Thường lấy được |
| Bách Hóa Xanh, WinMart, Co.op Online, sàn khác | Đọc giá trong trang (JSON-LD, thẻ meta) | Tùy trang, cần thử |
| Lazada | Đọc dữ liệu trong trang | Hay bị chặn bằng xác minh người thật |
| Shopee | API của Shopee, sau đó đọc trang | Thường bị chặn, Shopee đòi đăng nhập và chữ ký |
| TikTok Shop | Đọc trang | Thường bị chặn |

Bảng trên dựa vào cách các sàn thường xử lý máy chủ, chưa thử trực tiếp. Sau khi cài, bấm **Lấy giá** trên từng thẻ để biết sàn nào lấy được.

## Cài lên Cloudflare

Cần: tài khoản Cloudflare (gói miễn phí là đủ) và Node.js 18 trở lên.

```bash
git clone https://github.com/VANLINHDANG/san-deal.git
cd san-deal
npm install
npx wrangler login
```

1. Tạo nơi lưu dữ liệu:

   ```bash
   npx wrangler kv namespace create DEALS
   ```

   Lệnh trả về một `id`. Dán id đó vào dòng `id = "..."` trong `wrangler.toml`.

2. Đặt mật khẩu app (tự nghĩ một chuỗi dài, khó đoán):

   ```bash
   npx wrangler secret put APP_TOKEN
   ```

3. Bật báo Telegram (không bắt buộc). Dùng token của bot Telegram bạn đã có, và chat id nơi muốn nhận tin:

   ```bash
   npx wrangler secret put TELEGRAM_BOT_TOKEN
   npx wrangler secret put TELEGRAM_CHAT_ID
   ```

4. Đưa lên mạng:

   ```bash
   npx wrangler deploy
   ```

   Mở địa chỉ `https://san-deal.<tên-của-bạn>.workers.dev` mà lệnh in ra, nhập mật khẩu ở bước 2.

Khóa và mật khẩu chỉ nằm trong Cloudflare secrets, không nằm trong code. Repo này để công khai vẫn an toàn.

## Chạy thử trên máy

```bash
echo 'APP_TOKEN="thu-123"' > .dev.vars
npx wrangler dev
npm test
```

Mở `src/app.html` trực tiếp trên trình duyệt sẽ ra **bản xem thử**: dùng dữ liệu mẫu, lưu trên trình duyệt, không tự lấy giá.

## Cấu trúc

```
src/index.js      Máy chủ Worker: API, lịch tự lấy giá, báo Telegram
src/fetchers.js   Đọc giá từ link từng sàn
src/app.html      Giao diện app
test/             Kiểm tra bằng node --test
wrangler.toml     Cấu hình Cloudflare
```

## Giới hạn

- Mỗi lần chạy theo lịch lấy giá tối đa 12 món, món lâu chưa kiểm tra được lấy trước. Gói miễn phí của Cloudflare giới hạn số lần gọi ra ngoài mỗi lần chạy.
- Gói miễn phí giới hạn thời gian xử lý mỗi lần chạy. Trang sản phẩm rất nặng có thể không đọc kịp.
- Lịch sử giá giữ 90 lần ghi gần nhất mỗi món, mỗi ngày một giá.
