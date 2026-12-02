<p align="center"><img src="assets/logo.svg" alt="taki, command /tax" width="520"></p>

<p align="center">
  <b>Giúp câu trả lời của coding agent dễ đọc, và giải thích thuật ngữ ngay tại chỗ nó xuất hiện.</b><br>
  <a href="README.md">English</a> · Tiếng Việt
</p>

<p align="center"><img src="assets/flow.vi.svg" alt="Agent ghi file session; taki đọc nó trong một pane Pi bên cạnh" width="900"></p>

taki là extension của [Pi](https://pi.dev). Nó đọc chat của **Claude Code, Codex hoặc Pi** (chỉ đọc) rồi hiện bản có màu, lời dễ hiểu trong một pane cạnh agent của bạn.

<p align="center"><sub><a href="assets/demo.mp4">Video đầy đủ (mp4)</a> · dữ liệu mẫu, lời gọi model được dựng sẵn</sub></p>

## Cài đặt

Cần Node.js 22.19+, [Pi](https://pi.dev) 1.7+ và một model đã đăng nhập trong Pi (không cần API key riêng).

```bash
git clone https://github.com/tinxai/taki.git
cd taki
npm install
pi install "$PWD"     # từ giờ mọi `pi` đều có /tax
```

## Cách dùng

Đặt agent bên trái, `pi` bên phải.

<p align="center"><img src="assets/steps.vi.svg" alt="1 /tax chọn chat, 2 đánh dấu từ khó, 3 bấm cụm hoặc bôi đen, nhận lời dễ hiểu" width="900"></p>

## Có gì

### Bạn hỏi về cuộc chat của agent

Gõ bằng lời của bạn trong pane taki. taki đọc cuộc chat và trả lời ngắn gọn.

<p align="center"><img src="assets/ask.gif" alt="Claude Code làm xong một việc dài; bạn hỏi taki đã đổi gì và nhận câu trả lời ngắn, dễ hiểu" width="820"></p>

### taki giải thích code mà agent đã viết

AI viết code bạn không theo kịp? Hỏi đúng phần bạn cần, ví dụ `/tax giải thích đoạn code tạo ra nút Sign in`. taki tìm nó trong những gì agent đã sửa (hoặc trong thư mục dự án), tô màu các dòng theo công dụng, và giải thích dòng nào bạn bấm vào.

<p align="center"><img src="assets/code.gif" alt="Hỏi code đằng sau một nút; các dòng được tô theo công dụng và giải thích khi bấm" width="820"></p>

- Code hiển thị được copy từ file của bạn. Model chỉ chọn dòng và viết giải thích, nên hãy kiểm tra nó chọn đúng phần chưa.
- Các file ghi dưới thẻ được gửi cho model của bạn. File `.env`, khoá và credential không bao giờ được đọc.
- Nó giải thích code, không chấm code và không tìm bug.

### taki viết lại câu, bỏ thuật ngữ

Bạn gặp một từ không biết. Thay vì đưa định nghĩa để bạn đọc ở chỗ khác, taki **viết lại chính câu đó, không còn từ ấy**, giữ nguyên nghĩa, và hiện ngay đúng vị trí cũ.

<p align="center"><img src="assets/plain.vi.svg" alt="Trước: câu có TTL. Sau khi bấm: câu đó bằng lời dễ hiểu" width="840"></p>

**Cách 1: bấm** vào một cụm đã tô màu.

<p align="center"><img src="assets/plain-click.gif" alt="Bấm vào cụm đã tô; câu được viết lại tại chỗ" width="820"></p>

**Cách 2: bôi đen** chữ bất kỳ, rồi bấm **Option+A** (Mac) hoặc **Alt+A**. Dùng cho từ mà highlight không chọn.

<p align="center"><img src="assets/plain-select.gif" alt="Bôi đen chữ bất kỳ và bấm Option+A" width="820"></p>

- `✓` = lượt gọi model thứ hai đồng ý là giữ nghĩa. `⚠` = có thể không.
- Bấm vào câu mới để lấy lại câu gốc.
- taki chỉ vẽ lại được trong thẻ highlight của nó. Với chữ ở chỗ khác trên màn hình, bản dễ hiểu hiện thành thẻ mới bên dưới.

### taki gắn nhãn cho từng đoạn của câu trả lời

<p align="center"><img src="assets/tag.gif" alt="Gõ /tax, chọn session, mỗi đoạn có nhãn" width="820"></p>

### taki tô cùng màu các cụm cùng một ý

Nhiều cách gọi của một ý dùng chung một màu, và lần hỏi sau vẫn giữ màu đó.

<p align="center"><img src="assets/highlight.gif" alt="Đánh dấu từ khó; mỗi ý một màu" width="820"></p>

### taki cho bạn xem tool call đằng sau một khẳng định

Dưới mỗi khẳng định là các tool call thật của agent. `⚠` là model đoán điều chưa bước nào chứng minh.

<p align="center"><img src="assets/evidence.gif" alt="Tool call hiện dưới tag" width="820"></p>

### taki khoanh ảnh chụp của agent bằng màu tương ứng

Nếu agent đã xem ảnh chụp, taki khoanh chỗ mỗi ý xuất hiện. Cần model nhận ảnh. Khung là model đoán, hãy kiểm tra lại.

<p align="center"><img src="assets/screenshot.gif" alt="Khung trên ảnh cùng màu với ý đã tô" width="820"></p>

### Bạn hỏi nhiều agent cùng một câu

Bạn thêm session một lần bằng `/tax add`, rồi mỗi câu hỏi đi tới tất cả.

<p align="center"><img src="assets/sessions.gif" alt="Thêm nhiều session và hỏi một lần" width="820"></p>

### Claude Code và Codex gửi yêu cầu cho taki

Bạn vẫn ở trong agent và nói *"dùng taki để highlight câu trả lời vừa rồi"*. Kết quả hiện trong pane Pi.

```bash
npm run skills        # cài skill vào Claude Code và Codex (cái nào bạn có)
```

Sau đó mở `pi` ở pane khác, gõ `/tax` một lần và mở phiên agent mới. Codex có thể hỏi bạn cho phép lệnh, vì nó ghi ra ngoài dự án. Gọi theo cách này, taki đọc cuộc chat như trước lúc bạn yêu cầu, và tag không kèm bằng chứng tool.

## Lệnh

| Lệnh | Làm gì |
|---|---|
| `/tax` | chọn session và tag câu trả lời mới nhất |
| `/tax giải thích đoạn code ...` | tìm đoạn code đó, tô màu, giải thích |
| `/tax <yêu cầu>` | chạy trên session đã nhớ (highlight, giải thích, dịch, ...) |
| `/tax pick` · `/tax here <yêu cầu>` | đổi session · dùng chat Pi này |
| `/tax add` · `/tax drop` · `/tax solo` | đọc tối đa 5 session cùng lúc (Space để tick) |
| `/tax all <yêu cầu>` | hỏi tất cả |
| `/tax plain [cụm]` | viết lại dễ hiểu, không cần chuột |
| `/tax terms` · `/tax know <từ>` · `/tax forget <từ>` | những từ đã được giải thích |
| `/tax off` · `/tax on` | tắt / bật việc gõ thường đi vào taki |
| `/tax auto` | bật/tắt tag tự động cho câu trả lời của Pi |

## Cần biết

- Chữ gõ thường chỉ đi vào taki sau khi bạn dùng `/tax` trong Pi đó, và yêu cầu từ agent đi tới Pi bạn dùng `/tax` gần nhất.
- Mỗi thao tác gọi model Pi đang dùng nên tính vào tài khoản của bạn. Một lần viết lại là hai lượt gọi. Câu trả lời của Pi được tag tự động (`/tax auto` để tắt).
- Bấm và bôi đen cần chế độ fullscreen mặc định của Pi.
- taki thấy 10 tin nhắn cuối của một session (nhiều session thì mỗi cái 4), tin dài bị cắt.
- Không gửi gì ngược lại agent của bạn.
- Bản viết lại hoặc dấu `✓` có thể sai.

<details>
<summary><b>Tuỳ chọn, xử lý lỗi</b></summary>

**Tuỳ chọn** (biến môi trường)

| Biến | Làm gì |
|---|---|
| `TAKI_MODEL="provider/id"` | dùng model khác (rẻ hơn) |
| `TAKI_IMAGES=0` | vẽ ảnh chụp bằng chữ |
| `PI_IMAGE_PROTOCOL=kitty` hoặc `iterm2` | ép hiện ảnh thật |
| `TAKI_DEBUG=1` | ghi log vào `/tmp/taki.log` |

**Xử lý lỗi**

- Pi không có `/tax`: chạy `pi list`, phải thấy thư mục taki.
- Option+A không làm gì: bôi đen trước, và để ô nhập trống.
- Không thấy ảnh: model phải nhận ảnh; chỉ lấy 3 ảnh PNG/JPEG mới nhất của lượt cuối.
- Cập nhật: `git pull && npm install`, rồi `/reload` trong Pi.

**File:** bộ nhớ ở `~/.taki/memory.json`, ảnh đã khoanh ở `~/.taki/img/` (taki không tự xoá).

**Đã thử trên** macOS, Pi 1.7.0, Herdr trong WezTerm. Bấm và bôi đen được thử bằng chuột giả lập. Skill đã được kích hoạt bằng một câu nói trong Claude Code và Codex (chạy không tương tác). Chưa thử: ảnh trên terminal khác.

**Phát triển:** `npm test` · `npm run typecheck` · `npm run demo` (cần `rsvg-convert` và `ffmpeg`).

</details>

## Trích dẫn và ghi công

```bibtex
@software{nguyen2026taki,
  author  = {Nguyen, Tin},
  title   = {taki: tag, highlight and explain your coding agent's chat},
  year    = {2026},
  version = {0.4.0},
  url     = {https://github.com/tinxai/taki}
}
```

- Tô cùng màu cho cụm cùng nghĩa: [Highlighted chain of thought](https://highlightedchainofthought.github.io/).
- Bấm vào thuật ngữ để viết lại câu: ý tưởng do một giáo sư gợi ý.
- Xây trên [Pi](https://pi.dev); chạy tốt trong [Herdr](https://herdr.dev).
- Liên quan: [tmux-llm](https://github.com/hynek-urban/tmux-llm) (popup trong tmux), [Watcher](https://watcher.apolloresearch.ai/blog/monitor-coding-agents/) (giám sát an toàn), [auditable](https://github.com/yzhao062/auditable) (kiểm định lượt chạy của agent).

**Tác giả:** Tin Nguyen · [tinxai.github.io](https://tinxai.github.io/) · [@tinxai](https://github.com/tinxai) · [giấy phép MIT](LICENSE)
