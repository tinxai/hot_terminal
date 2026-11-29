<p align="center"><img src="assets/logo.svg" alt="taki" width="420"></p>

<p align="center">
  <b>Gắn nhãn, tô màu và giải thích đoạn chat của coding agent.</b><br>
  <a href="README.md">English</a> · Tiếng Việt
</p>

---

## 1. taki dùng để làm gì?

Coding agent hay trả lời thành những khối chữ dài. Khó thấy đoạn nào là câu trả lời, đoạn nào là cảnh báo, và những từ nào cùng một nghĩa.

**taki thêm một lớp dễ đọc lên đoạn chat m đang có:**

| | Kết quả |
|---|---|
| **Tag** | Mỗi đoạn quan trọng có một nhãn màu (`✓ Answer`, `✗ Watch out`, `▸ How to apply`, `◆ Your call`) và một câu giải thích vì sao đoạn đó đáng chú ý. |
| **Highlight** | Từ khoá được tô màu trong văn bản. **Những cụm cùng nghĩa dùng chung một màu**, nên m theo dõi được một ý xuyên suốt câu trả lời. |
| **Hỏi** | Gõ điều m muốn: *"giải thích đoạn gần nhất"*, *"viết lại tự nhiên hơn"*, *"dịch ra tiếng Việt"*. |
| **Nhớ phiên** | Chọn một phiên chat một lần, taki nhớ. Huy hiệu trạng thái luôn cho biết đang dùng phiên nào. |

taki đọc chat của **Claude Code, Codex hoặc Pi** (chỉ đọc) và hiển thị kết quả trong một **pane [Pi](https://pi.dev)**. Vì sao là Pi? Pi cho extension vẽ card màu trong terminal. Tụi mình đã thử in màu thử trong kết quả công cụ của Claude Code và không thấy màu, nên phần hiển thị có màu nằm ở Pi, cạnh agent của m.

<p align="center"><img src="assets/flow.svg" alt="Agent của m → hộp thư → pane Pi chạy taki" width="780"></p>

## 2. Cài đặt

### Yêu cầu

| Cần | Phiên bản | Lý do |
|---|---|---|
| Node.js | 22.19 trở lên | Pi yêu cầu |
| [Pi coding agent](https://pi.dev) | 1.7.0 (`@earendil-works/pi-coding-agent`) | taki chạy như một extension của Pi |
| Một model đã đăng nhập trong Pi | bất kỳ | taki gọi model đó để tag và trả lời (không cần API key riêng) |
| Claude Code *(tuỳ chọn)* | bất kỳ | chỉ để dùng skill "nhờ Pi từ Claude Code" |
| Terminal chia pane *(tuỳ chọn)* | Herdr, tmux, ... | để Pi nằm cạnh agent |

### Cài

```bash
git clone https://github.com/tinxai/taki.git
cd taki
npm install
```

Chạy Pi có nạp taki:

```bash
npx pi -e ./src/adapters/pi/extension.ts
```

*(Tuỳ chọn) cài lâu dài.* Docs của Pi nói thư mục local cài được bằng `pi install ./taki`. Tác giả **chưa thử** cách này.

*(Tuỳ chọn) dùng từ Claude Code.* Chép skill và cho nó biết taki nằm ở đâu:

```bash
mkdir -p ~/.claude/skills/taki && cp skills/claude-code/SKILL.md ~/.claude/skills/taki/
echo 'export TAKI_DIR="/duong/dan/toi/taki"' >> ~/.zshrc   # shell mà Claude Code chạy lệnh phải thấy được biến này
```

Chọn model rẻ hơn cho taki bằng `TAKI_MODEL="provider/id"`. Đặt `TAKI_DEBUG=1` để ghi log debug ra `/tmp/taki.log`.

**Đã test trên:** macOS, Pi 1.7.0. Đọc thành công phiên của Claude Code, Codex và Pi. Skill mới được thử bằng cách chạy trực tiếp lệnh của nó; việc Claude Code tự kích hoạt skill từ một câu nói thì **chưa** test. Chưa có skill cho Codex.

## 3. Các tình huống sử dụng

### A. Lướt nhanh câu trả lời dài: tag

Gõ `/tag` trong Pi, chọn một phiên rồi Enter. Để trống yêu cầu thì taki tag câu trả lời gần nhất.

<p align="center"><img src="assets/tags.svg" alt="Tag từng đoạn" width="820"></p>

### B. Theo dõi một ý: highlight

*"highlight từ khoá, cụm cùng nghĩa dùng chung một màu"*

Ở đây `cache`, `Prompt caching` và `cache hit rate` cùng màu xanh dương; `prefix`, `static prefix` và `system prompt` cùng màu cam. Model chỉ chọn cụm và nhóm. **Việc tô màu do code làm trên văn bản gốc**, và cụm nào model bịa ra thì bị loại.

<p align="center"><img src="assets/highlight.svg" alt="Highlight có màu" width="820"></p>

### C. Hỏi bất cứ điều gì về đoạn chat gần đây

Khi đã chọn phiên, chỉ cần gõ:

- `giải thích câu trả lời gần nhất cho người mới`
- `viết lại câu trả lời cuối cho tự nhiên`
- `dịch câu trả lời cuối sang tiếng Việt`
- `tóm tắt trong ba câu`

### D. Luôn biết trạng thái

<p align="center"><img src="assets/states.svg" alt="Huy hiệu trạng thái" width="820"></p>

### E. Nhờ Pi từ trong Claude Code

Nói *"dùng pi để highlight từ khoá trong câu trả lời gần nhất"*. Skill thả một yêu cầu vào `~/.taki/inbox`, Pi nhặt lên và hiện kết quả ở pane của nó.

### Lệnh (trong Pi)

| Lệnh | Tác dụng |
|---|---|
| `/tag` | chọn phiên (được nhớ), rồi nói muốn làm gì. Để trống = tag câu trả lời gần nhất |
| `/tag <yêu cầu>` | chạy ngay trên phiên đã nhớ |
| `/tag pick` | đổi phiên |
| `/tag here …` | dùng phiên Pi hiện tại |
| `/tag on` · `/tag off` | chế độ nghe: chữ gõ thường đi vào taki, hoặc quay lại Pi (bắt đầu bằng `!` luôn đi vào Pi) |
| `/explain [chữ]` | popup chat về đoạn đã chọn (copy trước) |
| `/tags` | bật/tắt tag tự động cho câu trả lời của chính Pi; `/tags now` tag câu cuối |
| `Alt+T` | mở ô nhập *(chưa test; terminal phải gửi được phím Alt)* |

### Cần biết

- Mỗi hành động tốn **một lượt gọi model**. Câu trả lời của chính Pi cũng được tag tự động; tắt bằng `/tags`.
- taki nhìn thấy **10 tin nhắn cuối** của một phiên, mỗi tin cắt ở 5000 ký tự.
- Khi skill chọn "phiên Claude Code của chính mình", nó lấy file phiên được ghi gần nhất. Nếu m chạy nhiều phiên Claude Code cùng lúc thì có thể chọn nhầm.
- Kết quả chỉ hiện trong Pi, không được đưa ngược vào ngữ cảnh của agent.

## Việc có thể làm tiếp

Chưa làm, và hiện chưa cần:

- **Chọn chữ trong pane tmux (copy mode) rồi hiện popup chat.** Hiện `/explain` chạy trong Pi: copy chữ trước rồi gõ lệnh. Chọn chữ thẳng trong tmux và mở popup chat biết ngữ cảnh cuộc trò chuyện là một hướng có thể làm tiếp. [tmux-llm](https://github.com/hynek-urban/tmux-llm) làm bản một lượt (trả lời trong popup, không hỏi tiếp, không có ngữ cảnh cuộc trò chuyện).
- **Đọc nhiều phiên cùng lúc.** Chọn nhiều hơn một phiên (ví dụ các agent đang chạy ở những pane khác nhau) và tóm tắt chung để suy nghĩ xuyên suốt. Hiện taki chỉ đọc một phiên đã nhớ. Cần thêm chọn nhiều phiên trong bảng chọn và giới hạn dung lượng mỗi phiên, vì mỗi phiên thêm vào là thêm chữ cho model phải đọc.

## 4. Trích dẫn, tham khảo, tác giả

**Trích dẫn**

```bibtex
@software{nguyen2026taki,
  author  = {Nguyen, Tin},
  title   = {taki: tag, highlight and explain your coding agent's chat},
  year    = {2026},
  version = {0.1.0},
  url     = {https://github.com/tinxai/taki}
}
```

Bản đọc được bằng máy nằm ở [`CITATION.cff`](CITATION.cff).

**Tham khảo**

- Pi coding agent, package và extension: <https://pi.dev>
- Mario Zechner, *What I learned building an opinionated and minimal coding agent* (2025): <https://www.mariozechner.at/posts/2025-11-30-pi-coding-agent/>
- Hook của Claude Code (đã cân nhắc cho phía Claude Code): <https://code.claude.com/docs/en/hooks>
- Herdr, trình quản lý workspace terminal cho coding agent: <https://herdr.dev>

**Dự án liên quan**

- [tmux-llm](https://github.com/hynek-urban/tmux-llm): chọn chữ trong tmux và nhận câu trả lời của LLM trong popup.
- [Watcher](https://watcher.apolloresearch.ai/blog/monitor-coding-agents.html) (Apollo Research): một model theo dõi transcript phiên của coding agent.

**Tác giả**

Tin Nguyen · GitHub [@tinxai](https://github.com/tinxai)

**Giấy phép**

[MIT](LICENSE)
