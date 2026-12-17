# Kịch Bản Thuyết Trình Seminar — Bản Rút Gọn (Mục tiêu ~06:30)

- **Môn học**: CSC13114 · Advanced Web Application Development (23KTPM1)
- **Đề tài**: Topic A1 — WebMCP: Exposing Client-Side Page Functions to In-Browser Agents
- **Slide sử dụng**: `slides.html` / `slides.pdf` (9 slides · 16:9)
- **Thời lượng mục tiêu**: **~06:15 – 06:45** (dư hơn 1 phút đệm dưới giới hạn 8 phút, nói thoải mái không gấp)

---

## Phân Công Thời Gian

| Phần | Thời gian | Người trình bày | Slides |
| :--- | :---: | :--- | :---: |
| **Phần 1** | 00:00 – 02:00 (~2p) | **Thành viên 1** | Slides 1–4 |
| **Phần 2** | 02:00 – 04:30 (~2p30) | **Thành viên 2** | Slides 5–7 (gồm demo `npm run measure`) |
| **Phần 3** | 04:30 – 06:30 (~2p) | **Thành viên 3** | Slides 8–9 |

---

## PHẦN 1 — THÀNH VIÊN 1 *(00:00 – 02:00 · Slides 1–4)*

### [SLIDE 1 — Cover · 00:00 – 00:15]
Chào thầy và các bạn. Nhóm em gồm `[Tên TV1]`, `[Tên TV2]` và `[Tên TV3]`, lớp 23KTPM1. Hôm nay nhóm trình bày nghiên cứu thực nghiệm **Topic A1: WebMCP** — so sánh việc expose hàm trang web qua `document.modelContext` với cách truyền thống là agent tự đọc DOM và giả lập click.

### [SLIDE 2 — The Research Question · 00:15 – 00:50]
Câu hỏi nghiên cứu của nhóm là:

> **Trên cùng một web e-commerce 5 tác vụ và cùng một model LLM (`upstage/solar-mini-4-5`, `temp = 0`), việc expose hàm qua WebMCP (`document.modelContext`) giúp giảm bao nhiêu bước, token, chi phí API (USD) và thời gian chạy (ms) so với DOM-reading agent — và phải đánh đổi chi phí gì?**

Bài toán này quan trọng vì DOM agent phải gửi lại toàn bộ cây HTML sau mỗi thao tác, vừa tốn rất nhiều token vừa dễ hỏng khi giao diện thay đổi.

### [SLIDE 3 — What Is WebMCP? · 00:50 – 01:25]
WebMCP là bản draft của **W3C Web Machine Learning Community Group**, hiện đang ở **Chrome Origin Trial từ Chrome 149** (bật thử bằng flag `#enable-webmcp-testing`).

Entry point chuẩn mới nhất là `document.modelContext` (thay cho `navigator.modelContext` cũ). Như code bên phải, trang web gọi `registerTool()` kèm JSON Schema, hàm `execute` và các annotation an toàn như `readOnlyHint` hay `consequentialHint`. Hiện Firefox và Safari chưa hỗ trợ native.

### [SLIDE 4 — Controlled Setup · 01:25 – 02:00]
Để phép đo công bằng, nhóm giữ cố định: cùng store 10 sản phẩm và validator trong `catalog.js`, cùng 5 tác vụ từ tìm kiếm đến checkout, cùng gọi trực tiếp OpenRouter API (`upstage/solar-mini-4-5`, `temp = 0`), lấy token & chi phí thật từ API — **không hardcode fallback hay lỗi giả**.

Thứ duy nhất khác nhau: **Baseline (DOM Agent)** đọc ~10,1 KB HTML mỗi lượt; **Change (WebMCP)** đọc ~2,9 KB JSON Schema của 6 tool và gọi `executeTool()`. Nhóm chạy 5 live runs qua 4 biến thể DOM: standard, banner modal, obfuscated CSS và redesigned DOM.

Mời bạn `[Tên TV2]` demo phép đo và phân tích kết quả.

---

## PHẦN 2 — THÀNH VIÊN 2 *(02:00 – 04:30 · Slides 5–7)*

### [SLIDE 5 — Live Demo · 02:00 – 03:00]
Cảm ơn `[Tên TV1]`. Trên slide là sự khác biệt kiến trúc: cùng tác vụ tìm kiếm, DOM Agent tốn 3 lượt gửi lại 10 KB HTML để gõ và click, còn WebMCP chỉ cần 1 lượt gọi thẳng `searchProducts()`.

> **[MÀN HÌNH]**: Chuyển sang Terminal, gõ `npm run measure` (~1 giây ra bảng kết quả).

Để giảng viên và Red Team kiểm chứng lại không cần API key hay tốn phí, mình chạy `npm run measure`. Trong chưa tới 1 giây, lệnh này đọc trực tiếp raw logs 5 lần chạy thật từ `results/run_1.json` đến `run_5.json`, tự tính lại toàn bộ trung vị và khoảng biến thiên, khớp 100% với báo cáo.

### [SLIDE 6 — Headline Results · 03:00 – 03:45]
Đây là kết quả trung vị và spread `[min – max]` qua 5 live runs cho trọn bộ 5 tác vụ:
- **Số bước trung bình**: giảm **66,7%**, từ **4,8** `[4,6 – 7,0]` xuống **1,6 bước/tác vụ** `[1,6 – 1,8]`.
- **Prompt tokens**: giảm **89,0%**, từ **86.397** `[82.463 – 128.917]` xuống **9.529 tokens** `[9.529 – 10.752]` — tiết kiệm gần **9 lần**.
- **Thời gian chạy**: giảm **75,0%**, từ **37,8 giây** `[31,9 – 53,8 s]` xuống **9,5 giây** `[7,8 – 15,3 s]`.
- **Chi phí API**: giảm **88,4%**, từ **$0,0019** xuống **$0,0002** cho 5 tác vụ.
- **Tỉ lệ thành công**: WebMCP đạt **100%** cả 5 runs, còn DOM rớt xuống **80%** ở Run 2.

### [SLIDE 7 — Run 2 Case Study · 03:45 – 04:30]
Cụ thể ở **Run 2** khi bật banner modal overlay: DOM Agent bị chặn click nên token vọt thêm **49%** lên **129,6 nghìn**, tốn **7,0 bước/tác vụ**, **53,8 giây** và chạm trần 12 bước ở `task-5-checkout` nên thất bại tự nhiên (**80%** thành công).

Trong khi đó, WebMCP tách biệt hoàn toàn khỏi DOM nên giữ nguyên **1,6 bước**, **9.774 tokens** và **100% thành công**.

Mời bạn `[Tên TV3]` trình bày về chi phí đánh đổi và khuyến nghị.

---

## PHẦN 3 — THÀNH VIÊN 3 *(04:30 – 06:30 · Slides 8–9)*

### [SLIDE 8 — Costs & When NOT to Use · 04:30 – 05:30]
Cảm ơn `[Tên TV2]`. WebMCP đi kèm **3 chi phí thực tế**:
1. **Bảo trì code**: Phải viết và đồng bộ JSON Schema cùng UI (~140 dòng code cho 6 tool).
2. **Độ phủ trình duyệt**: Hiện mới chỉ có Chrome 149+ Origin Trial; Firefox và Safari chưa hỗ trợ native.
3. **Bảo mật**: Tool chạy trong session đã đăng nhập nên dễ chịu rủi ro prompt injection; cần gắn `consequentialHint: true` để xác nhận thao tác nhạy cảm và kiểm tra quyền ở backend.

Do đó **KHÔNG nên dùng WebMCP** cho 3 trường hợp:
- Trang **tĩnh, chỉ đọc** như blog, docs, tin tức.
- **Iframe bên thứ ba không tin cậy** vì rủi ro cross-origin.
- **Visual QA / kiểm thử giao diện CSS**, vốn bắt buộc phải nhìn DOM thật.

### [SLIDE 9 — Limits & Recommendation · 05:30 – 06:30]
Phép đo có **3 giới hạn**: chạy trên JS polyfill trong Node.js (chưa đo độ trễ hộp thoại xin quyền của Chrome thật), DOM testbed nhỏ (~10 KB, web lớn 100 KB+ sẽ chênh lệch token mạnh hơn nữa), và mới thử trên một model (`upstage/solar-mini-4-5`).

**Khuyến nghị của nhóm**: Nên dùng **WebMCP** cho các web app giao dịch lặp lại như e-commerce, SaaS, đặt vé để tiết kiệm gần **9× token**, nhanh hơn **4×** và miễn nhiễm đổi UI — nhưng luôn bật `consequentialHint: true` và **giữ DOM fallback** cho tới khi Firefox và Safari hỗ trợ.

Thầy và các bạn chỉ cần `git clone` và chạy `npm run measure` để tái lập toàn bộ kết quả trong dưới 1 giây. Cảm ơn thầy và các bạn đã lắng nghe!
