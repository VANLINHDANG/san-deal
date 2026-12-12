# Săn deal

App săn khuyến mãi cho việc mua sắm cá nhân. Chạy được trên Cloudflare Worker hoặc Vercel, chọn một trong hai.

- **Theo dõi giá:** dán link sản phẩm, đặt giá bạn muốn mua. App lưu lịch sử giá và đánh dấu món nào đã rẻ đúng mức.
- **Tự lấy giá:** máy chủ tự lấy giá theo lịch (Cloudflare: 8h, 11h, 14h, 17h, 20h; Vercel gói miễn phí: mỗi sáng một lần), rồi báo Telegram khi giá xuống tới mức bạn muốn.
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

## Cài lên Vercel

Gói miễn phí (Hobby) của Vercel chỉ cho lịch chạy **một lần mỗi ngày**, nên app tự lấy giá mỗi sáng trong khoảng 8h đến 9h. Lúc khác bạn bấm **Lấy giá** hoặc **Lấy giá tất cả** trong app. Muốn tự lấy 5 lần một ngày thì dùng Cloudflare ở trên.

1. Vào [vercel.com](https://vercel.com), đăng nhập bằng GitHub.
2. Bấm **Add New → Project**, chọn repo `san-deal`, bấm **Import**. Framework Preset để **Other**, các ô khác để nguyên (đã có sẵn trong `vercel.json`). Bấm **Deploy**. Lần đầu app báo chưa sẵn sàng, đó là bình thường.
3. Mở dự án vừa tạo, vào tab **Storage**, chọn **Upstash → Redis** (gói Free), bấm tạo và **Connect** vào dự án. Vercel tự thêm biến `KV_REST_API_URL` và `KV_REST_API_TOKEN`.
4. Vào **Settings → Environment Variables**, thêm:

   | Tên | Giá trị |
   | --- | --- |
   | `APP_TOKEN` | Mật khẩu vào app, bạn tự đặt, dài và khó đoán |
   | `CRON_SECRET` | Một chuỗi ngẫu nhiên dài, để chỉ lịch của Vercel gọi được việc tự lấy giá |
   | `TELEGRAM_BOT_TOKEN` | (không bắt buộc) Token bot từ @BotFather |
   | `TELEGRAM_CHAT_ID` | (không bắt buộc) Chat ID của bạn |

5. Vào tab **Deployments**, bấm **⋯** ở bản mới nhất, chọn **Redeploy** để app nhận các biến vừa thêm.
6. Mở địa chỉ `https://<tên-dự-án>.vercel.app`, nhập mật khẩu `APP_TOKEN`.
7. Kiểm tra lịch: vào **Settings → Cron Jobs**, thấy dòng `/api/cron` lúc `0 1 * * *` (8h sáng giờ Việt Nam).

Mỗi lần bạn đẩy code mới lên nhánh `main`, Vercel tự cài lại.

## Chạy thử trên máy

```bash
echo 'APP_TOKEN="thu-123"' > .dev.vars
npx wrangler dev
npm test
```

Mở `src/app.html` trực tiếp trên trình duyệt sẽ ra **bản xem thử**: dùng dữ liệu mẫu, lưu trên trình duyệt, không tự lấy giá.

## Cấu trúc

```
src/core.js       Phần lõi dùng chung: API, tự lấy giá, báo Telegram
src/index.js      Máy chủ Cloudflare Worker (lưu trong KV)
api/index.js      Máy chủ Vercel (lưu trong Upstash Redis)
src/fetchers.js   Đọc giá từ link từng sàn
src/app.html      Giao diện app
test/             Kiểm tra bằng node --test
wrangler.toml     Cấu hình Cloudflare
vercel.json       Cấu hình Vercel
```

## Giới hạn

- Mỗi lần chạy theo lịch lấy giá tối đa 12 món, món lâu chưa kiểm tra được lấy trước. Gói miễn phí của Cloudflare giới hạn số lần gọi ra ngoài mỗi lần chạy.
- Trên Vercel gói miễn phí, lịch chỉ chạy mỗi ngày một lần, nên mỗi ngày tự lấy tối đa 12 món. Nhiều món hơn thì bấm **Lấy giá tất cả** thêm.
- Gói miễn phí giới hạn thời gian xử lý mỗi lần chạy. Trang sản phẩm rất nặng có thể không đọc kịp.
- Lịch sử giá giữ 90 lần ghi gần nhất mỗi món, mỗi ngày một giá.
