<p align="center"><img src="assets/logo.svg" alt="taki" width="420"></p>

<p align="center">
  <b>Giúp câu trả lời của coding agent dễ đọc.</b><br>
  <a href="README.md">English</a> · Tiếng Việt
</p>

<p align="center"><img src="assets/flow.svg" alt="Agent ghi file session; taki đọc nó trong một pane Pi bên cạnh" width="800"></p>

taki là extension của [Pi](https://pi.dev). Nó đọc chat của **Claude Code, Codex hoặc Pi** (chỉ đọc) rồi hiện bản có màu, lời dễ hiểu trong một pane cạnh agent của bạn.

<p align="center"><img src="assets/demo.gif" alt="Demo taki" width="820"></p>
<p align="center"><sub><a href="assets/demo.mp4">Video (mp4)</a> · dữ liệu mẫu, lời gọi model được dựng sẵn</sub></p>

## Cài đặt

Cần Node.js 22.19+, [Pi](https://pi.dev) 1.7+ và một model đã đăng nhập trong Pi (không cần API key riêng).

```bash
git clone https://github.com/tinxai/taki.git
cd taki
npm install
pi install "$PWD"     # từ giờ mọi `pi` đều có /tag
```

## Cách dùng

Đặt agent bên trái, `pi` bên phải, rồi:

| Bước | Làm trong Pi | Kết quả |
|---|---|---|
| 1 | `/tag` → chọn session, nhấn Enter | tag câu trả lời mới nhất |
| 2 | `/tag highlight the hard terms` | các cụm được tô màu |
| 3 | bấm vào cụm tô màu | câu đó bằng lời dễ hiểu |
| 4 | bôi đen chữ bất kỳ, bấm **Option+A** (Mac) hoặc **Alt+A** | đoạn đó bằng lời dễ hiểu |
| 5 | cứ gõ câu hỏi | trả lời về cuộc chat |

## Có gì

### Tag: mỗi đoạn nói gì?

<p align="center"><img src="assets/tags.svg" alt="Tag đoạn văn" width="820"></p>

### Highlight: cùng màu, cùng ý

<p align="center"><img src="assets/highlight.svg" alt="Highlight có màu" width="820"></p>

Lần hỏi sau, mỗi ý vẫn giữ màu cũ.

### Viết lại dễ hiểu, ngay tại chỗ

<p align="center"><img src="assets/demo-plain.gif" alt="Bấm vào cụm hoặc bôi đen; câu được viết lại tại chỗ" width="820"></p>

- **Bấm** vào cụm đã tô, hoặc **bôi đen** chữ bất kỳ rồi bấm Option+A / Alt+A.
- `✓` là một lượt gọi model thứ hai xác nhận giữ nghĩa; `⚠` là có thể không.
- Bấm vào câu mới để lấy lại câu gốc.
- Chữ nằm ngoài thẻ highlight của taki thì không sửa được, nên bản dễ hiểu hiện thành thẻ mới.

### Bằng chứng: nó có làm thật không?

<p align="center"><img src="assets/evidence.svg" alt="Tag kèm bằng chứng" width="820"></p>

Các dòng bước lấy từ tool call thật của agent. `⚠` là model đoán điều chưa có bước nào chứng minh.

### Ảnh chụp màn hình: khung cùng màu

<p align="center"><img src="assets/demo-boxes-highlight.png" alt="Khung trên ảnh chụp cùng màu với nhóm highlight" width="820"></p>

Nếu agent đã xem ảnh chụp, taki khoanh chỗ mỗi ý xuất hiện. Cần model nhận ảnh. Khung là model đoán, hãy kiểm tra lại.

## Lệnh

| Lệnh | Làm gì |
|---|---|
| `/tag` | chọn session và tag câu trả lời mới nhất |
| `/tag <yêu cầu>` | chạy trên session đã nhớ (highlight, giải thích, dịch, ...) |
| `/tag pick` · `/tag here <yêu cầu>` | đổi session · dùng chat Pi này |
| `/tag add` · `/tag drop` · `/tag solo` | đọc tối đa 5 session cùng lúc (Space để tick) |
| `/tag all <yêu cầu>` | hỏi tất cả |
| `/tag plain [cụm]` | viết lại dễ hiểu, không cần chuột |
| `/tag terms` · `/tag know <từ>` · `/tag forget <từ>` | những từ đã được giải thích |
| `/tag off` · `/tag on` | tắt / bật việc gõ thường đi vào taki |
| `/explain` | chat về đoạn bạn đã copy |
| `/tags` | bật/tắt tag tự động cho câu trả lời của Pi |

## Cần biết

- Mỗi thao tác gọi model Pi đang dùng nên tính vào tài khoản của bạn. Một lần viết lại là hai lượt gọi. Câu trả lời của Pi được tag tự động (`/tags` để tắt).
- Bấm và bôi đen cần chế độ fullscreen mặc định của Pi.
- taki thấy 10 tin nhắn cuối của một session (nhiều session thì mỗi cái 4), tin dài bị cắt.
- Không gửi gì ngược lại agent của bạn.
- Bản viết lại hoặc dấu `✓` có thể sai.

<details>
<summary><b>Tuỳ chọn, skill cho Claude Code, xử lý lỗi</b></summary>

**Tuỳ chọn** (biến môi trường)

| Biến | Làm gì |
|---|---|
| `TAKI_MODEL="provider/id"` | dùng model khác (rẻ hơn) |
| `TAKI_IMAGES=0` | vẽ ảnh chụp bằng chữ |
| `PI_IMAGE_PROTOCOL=kitty` hoặc `iterm2` | ép hiện ảnh thật |
| `TAKI_DEBUG=1` | ghi log vào `/tmp/taki.log` |

**Nhờ từ trong Claude Code** (rồi nói *"dùng pi để highlight câu trả lời cuối"*)

```bash
mkdir -p ~/.claude/skills/taki && cp skills/claude-code/SKILL.md ~/.claude/skills/taki/
echo 'export TAKI_DIR="/duong/dan/toi/taki"' >> ~/.zshrc
```

**Xử lý lỗi**

- Pi không có `/tag`: chạy `pi list`, phải thấy thư mục taki.
- Option+A không làm gì: bôi đen trước, và để ô nhập trống.
- Không thấy ảnh: model phải nhận ảnh; chỉ lấy 3 ảnh PNG/JPEG mới nhất của lượt cuối.
- Cập nhật: `git pull && npm install`, rồi `/reload` trong Pi.

**File:** bộ nhớ ở `~/.taki/memory.json`, ảnh đã khoanh ở `~/.taki/img/` (taki không tự xoá).

**Đã thử trên** macOS, Pi 1.7.0, Herdr trong WezTerm. Bấm và bôi đen được thử bằng chuột giả lập. Chưa thử: ảnh trên terminal khác, Claude Code tự kích hoạt skill. Chưa có skill cho Codex.

**Phát triển:** `npm test` · `npm run typecheck` · `npm run assets` · `npm run demo` (cần `rsvg-convert` và `ffmpeg`).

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
