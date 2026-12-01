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
| Model nhận được ảnh *(tuỳ chọn)* | ví dụ các model `gpt-5.x` trong Pi | chỉ cho tính năng khung trên ảnh chụp (mục 3, I) |
| Terminal hiển thị được ảnh *(tuỳ chọn)* | Herdr, Kitty, Ghostty, WezTerm, iTerm2 | để thấy ảnh thật; nếu không taki vẽ bản chữ |

### Cài

```bash
git clone https://github.com/tinxai/taki.git
cd taki
npm install
```

Cài vào Pi, để mọi lần mở `pi` mới đều có `/tag`:

```bash
pi install "$PWD"        # chạy trong thư mục taki; gỡ bằng: pi remove "$PWD"
```

Hoặc chỉ thử một phiên, không cài:

```bash
npx pi -e ./src/adapters/pi/extension.ts
```

Nếu Pi mới không có `/tag` thì taki chưa được cài: `pi list` phải hiện thư mục taki.

*(Tuỳ chọn) tính năng khung trên ảnh chụp.* Không cần cài thêm gì ngoài `npm install`, lệnh này cũng cài hai thư viện nhỏ của tính năng (`pngjs`, `jpeg-js`). Nếu bạn đã clone taki trước khi có tính năng này thì cập nhật rồi nạp lại:

```bash
cd taki && git pull && npm install   # rồi gõ /reload trong Pi
```

Để thử, chạy `/tag` trong Pi trên một phiên mà câu trả lời gần nhất đi sau một ảnh chụp (kết quả tool như ảnh chụp trình duyệt hoặc ảnh agent đã đọc, hoặc ảnh bạn dán vào agent đó). Ảnh hiện dưới các tag, mỗi khung có một dòng chú giải `▣ ①` cùng màu, và đúng số ① đó nằm cạnh tag mà nó thuộc về. Nếu không thấy gì:

- Model hiện tại của Pi phải nhận được ảnh. Kiểm tra bằng `/model`; với model chỉ nhận chữ, taki bỏ qua ảnh và bạn vẫn có bằng chứng dạng chữ như thường.
- Chỉ dùng 3 ảnh mới nhất của lượt gần nhất, ảnh lớn hơn khoảng 2 MB bị bỏ qua. Chỉ đọc PNG và JPEG.
- Các file đã vẽ nằm ở `~/.taki/img/` (`<id>.png` là ảnh đầy đủ, `<id>.crop.png` là bản cắt). Mở bằng trình xem nào cũng được, ví dụ `kitten icat ~/.taki/img/<id>.png`.
- Nếu ảnh thô và vỡ thành ô vuông thì terminal chưa được nhận ra là terminal có ảnh và taki đang vẽ bản chữ. Đặt `PI_IMAGE_PROTOCOL=kitty` (hoặc `iterm2`) trước khi chạy Pi để ép dùng ảnh thật.

*(Tuỳ chọn) dùng từ Claude Code.* Chép skill và cho nó biết taki nằm ở đâu:

```bash
mkdir -p ~/.claude/skills/taki && cp skills/claude-code/SKILL.md ~/.claude/skills/taki/
echo 'export TAKI_DIR="/duong/dan/toi/taki"' >> ~/.zshrc   # shell mà Claude Code chạy lệnh phải thấy được biến này
```

Chọn model rẻ hơn cho taki bằng `TAKI_MODEL="provider/id"`. Đặt `TAKI_DEBUG=1` để ghi log debug ra `/tmp/taki.log`.

**Đã test trên:** macOS, Pi 1.7.0, Herdr trong WezTerm. Đọc thành công phiên của Claude Code, Codex và Pi. Khung trên ảnh chụp đã thử với phiên Codex thật (ảnh chụp từ kết quả tool và một ảnh dán), với một transcript Claude Code mẫu và trong Pi; ảnh Kitty trong Herdr do tác giả tự xem, ảnh Kitty ở terminal khác **chưa** test. Skill mới được thử bằng cách chạy trực tiếp lệnh của nó; việc Claude Code tự kích hoạt skill từ một câu nói thì **chưa** test. Chưa có skill cho Codex.

## 3. Các tình huống sử dụng

### Cách dùng, từng bước

Tình huống: bạn làm việc trong Claude Code (hoặc Codex) ở một pane. Câu trả lời của nó dài hoặc có nhiều từ bạn chưa biết. Bạn để taki trong một pane Pi thứ hai ngay bên cạnh.

1. **Đặt hai pane cạnh nhau.** Trái: agent của bạn. Phải: Pi có taki (`pi`, sau khi cài ở trên).
2. **Chọn session và tag.** Trong Pi gõ `/tag` và không gõ gì thêm. Một danh sách các session Claude Code / Codex / Pi gần đây mở ra; chọn session bạn đang làm và câu trả lời của nó, nhấn Enter. taki tag câu trả lời đó: mỗi đoạn có một nhãn màu và một câu lý do (mục A). taki nhớ session này (huy hiệu `TAKI ● LISTENING` cho biết là session nào); `/tag pick` để đổi sau.
3. **Nói điều bạn muốn.** Từ giờ `/tag <yêu cầu>` chạy thẳng trên session đã nhớ, ví dụ `/tag highlight the hard terms` (hoặc *keywords*, *causes*, *decisions*). Các cụm cùng một ý dùng chung một màu, và ý đó giữ màu ở lần yêu cầu sau (mục B, E). Khi huy hiệu đang LISTENING, bạn cũng có thể gõ yêu cầu thẳng mà không cần `/tag`.
4. **Tag lại sau khi agent trả lời.** Gõ `/tag` lần nữa để tag câu trả lời mới nhất.
5. **Bấm vào cụm tô màu** mà bạn chưa hiểu. Câu chứa nó được vẽ lại ngay tại chỗ, màu xanh, không còn cụm đó và giữ nguyên nghĩa. `✓` nghĩa là một bước kiểm tra thứ hai đồng ý. Bấm vào câu mới để trả về câu gốc (mục K).
6. **Bôi đen chữ khác rồi bấm Option+A** (Alt+A trên Linux). Kéo chuột qua đoạn bất kỳ trong Pi; Pi tự copy; Option+A viết lại không còn thuật ngữ, ngay tại chỗ nếu đoạn nằm trong thẻ highlight, nếu không thì thành một thẻ nhỏ (mục L).
7. **Hỏi bằng lời thường** khi cần việc khác: *"explain the latest answer to a beginner"*, *"translate to Vietnamese"*, hoặc `/explain` để mở popup chat về đoạn đã chọn (mục C).

Cần biết trước khi bắt đầu:
- Click và bôi đen cần chế độ fullscreen mặc định của Pi. Ở chế độ `regular` dùng `/tag plain` và copy + Alt+A.
- Trên Mac, Option+A gõ ra "å" ở hầu hết terminal; taki nhận "å" đó làm phím tắt khi ô nhập đang trống. Nếu không có gì xảy ra, kiểm tra bạn đã bôi đen chưa (Option+A đọc clipboard).
- Mỗi lần viết lại là hai lượt gọi nhỏ tới model mà Pi đang dùng (mục "Token").
- taki không làm được: sửa chữ trong chat của Claude Code hay của Pi (chỉ vẽ lại trong thẻ của chính nó), hay chứng minh bản viết lại giữ đúng nghĩa (`✓` là ý kiến của một model thứ hai).
- Nếu Pi mới không có `/tag` thì taki chưa được cài: chạy `pi install "$PWD"` trong thư mục taki rồi kiểm tra `pi list`.


<p align="center"><img src="assets/demo.gif" alt="Demo taki" width="820"></p>

<p align="center"><sub>Clip 100 giây: một câu trả lời khó đọc của Claude Code, rồi mở Pi dùng taki để tag; bấm vào một cụm để viết lại câu tại chỗ; bôi đen chữ bất kỳ rồi bấm Option+A; nhiều phiên, màu giữ nguyên, tag kèm bằng chứng, khung trên ảnh chụp cùng màu, cách cài. <a href="assets/demo.mp4">Video (mp4)</a>. Các thẻ do chính renderer của taki vẽ với dữ liệu mẫu; lời gọi model trong clip là dựng sẵn, không chạy thật. Tạo lại bằng <code>npm run demo</code>.</sub></p>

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

### E. Màu giữ nguyên

Highlight lại sau đó trong cùng một phiên thì cùng một ý vẫn giữ màu cũ. Ở đây `Cache` vẫn xanh dương, `Prefix` vẫn cam, còn ý mới `Latency` lấy một màu còn trống. Số trong vòng tròn ở chú giải chính là "danh tính" của màu, nên ② trong phiên đó luôn là cùng một ý. taki nhớ các ý theo từng phiên trong `~/.taki/memory.json` và báo nhãn của chúng cho model để model dùng lại thay vì đặt tên khác.

<p align="center"><img src="assets/colors.svg" alt="Màu giữ nguyên qua các lần hỏi" width="820"></p>

### F. Thuật ngữ chỉ giải thích một lần

Khi taki giải thích một từ chuyên môn (trong tag hoặc khi "giải thích đoạn này"), nó nhớ từ đó và không định nghĩa lại về sau. `/tag terms` liệt kê các từ, `/tag know <từ>` đánh dấu là đã biết, `/tag forget <từ|all>` để taki giải thích lại. Danh sách này là của bạn, không theo từng phiên.

### G. Nhiều phiên cùng lúc

Dùng khi muốn tóm tắt hoặc so sánh các agent đang chạy ở những pane khác nhau.

| Lệnh | Tác dụng |
|---|---|
| `/tag add` | mở danh sách phiên; **Space** để tick nhiều phiên, **Enter** thêm vào nhóm (tối đa 5) |
| `/tag drop` | bỏ một phiên khỏi nhóm |
| `/tag solo` | quay lại một phiên |
| `/tag all <yêu cầu>` | hỏi cả nhóm; chữ gõ thường cũng làm như vậy khi đã có nhóm |

Huy hiệu trạng thái cho biết đang đọc bao nhiêu phiên. Mỗi phiên đóng góp 4 tin nhắn cuối, và câu trả lời nói rõ mỗi ý đến từ phiên nào. Yêu cầu trống thì ra một đoạn ngắn cho mỗi phiên. Ở chế độ nhóm, taki chỉ làm yêu cầu tự do; tag và highlight vẫn chỉ chạy trên một phiên.

### H. Tag dẫn về bằng chứng

Khi agent nói "đã sửa, test pass", thẻ hiện thêm các bước trong transcript làm chứng cho nó, và báo khi không có bước nào:

<p align="center"><img src="assets/evidence.svg" alt="Tag kèm dòng bằng chứng" width="820"></p>

Các dòng bước (`✎` sửa file, `$` chạy lệnh, `◧` đọc, `⌕` tìm) do **code** dựng từ tool call và output thật. Model chỉ nói số bước nào ứng với đoạn nào, và số nó bịa ra thì bị loại. Dòng `⚠` là cách model đọc phần mà không bước nào cho thấy, nên coi là gợi ý chứ không phải kết luận. taki **không** chấm điểm rủi ro hay phán xét agent làm đúng hay sai; nó chỉ đặt bằng chứng cạnh nhận định để bạn tự đánh giá. Hoạt động với phiên Claude Code, Codex và Pi chọn trong bảng chọn hoặc gửi qua skill (không có với `/tag here` và với tag tự động cho câu trả lời của chính Pi). Chỉ nhìn lượt gần nhất, tối đa 40 tool call cuối.

### I. Khung trên ảnh chụp, cùng màu với chữ

Nếu kết quả của một tool là ảnh (ảnh chụp màn hình agent đã chụp, ảnh nó đã đọc), hoặc bạn đã dán ảnh cho agent, taki gửi ảnh đó cho model cùng với câu trả lời và hỏi từng ý nằm ở đâu trong ảnh. Code vẽ các khung đó lên **một ảnh, nhiều khung**, và **mỗi khung mang màu và số của tag hoặc nhóm highlight mà nó thuộc về**. Nhờ vậy quan hệ nhìn là thấy: ① trong chữ chính là ① trên ảnh.

<p align="center"><img src="assets/demo-boxes-tag.png" alt="Một ảnh chụp với hai khung, số 1 xanh dương quanh ô mật khẩu và dòng lỗi, số 2 cam quanh link Forgot password" width="820"></p>

Ở trên: thẻ tag có hai tag ① và ②. Nhận định của mỗi tag được khoanh bằng màu của nó trên cùng một ảnh chụp (một trang đăng nhập mẫu; các khung là kết quả model trả về trong một lần chạy thật ở Pi).

Highlight cũng vậy. Các cụm của một ý dùng chung màu trong chữ (như mục B), và chỗ ý đó xuất hiện trong ảnh được khoanh bằng khung màu đó:

<p align="center"><img src="assets/demo-boxes-highlight.png" alt="Ảnh chụp có khung số 1 xanh dương và số 3 xanh lá, khớp với các nhóm highlight" width="820"></p>

Ở đây nhóm "Password error" (xanh dương) và "Forgot password" (xanh lá) được khoanh bằng màu của chúng; nhóm "Tests pass" không có khung vì trong ảnh không có gì cho thấy ý đó, điều này là bình thường.

- **Khung là phỏng đoán của model.** Code loại các khung bất khả thi (bị đảo ngược, mảnh hơn 0,5% ảnh, phủ hơn 60% ảnh, nằm ở bước không có ảnh), nhưng không biết được khung có nằm đúng phần tử hay không. Hãy đối chiếu khung với nhận định trước khi tin.
- **Cần model nhận được ảnh.** taki kiểm tra điều này từ danh sách model của Pi, nếu không thì không gửi ảnh (bạn vẫn có phần chữ). Ảnh được thu nhỏ còn rộng 900 px và chỉ dùng 3 ảnh mới nhất của lượt gần nhất.
- **Ảnh thật cần terminal hỗ trợ.** Pi vẽ ảnh bằng giao thức Kitty hoặc iTerm2 (Herdr, Kitty, Ghostty, WezTerm, iTerm2). Ở nơi Pi không nhận ra giao thức nào (ví dụ trong tmux), taki vẽ một bản cắt phóng to quanh các khung bằng ký tự nửa ô (`▀`, 2 điểm ảnh mỗi ô, 256 màu, tối đa 18 dòng), viền cùng màu. Khá thô nhưng đọc được. Ảnh PNG đầy đủ đã vẽ khung và bản cắt luôn được lưu ở `~/.taki/img/` để bạn tự mở (ví dụ bằng `kitten icat`). `TAKI_IMAGES=0` ép dùng cách vẽ bằng ký tự.
- Việc vẽ dùng hai thư viện JS thuần nhỏ là `pngjs` và `jpeg-js`, được cài kèm gói.

### J. Nhờ Pi từ trong Claude Code

Nói *"dùng pi để highlight từ khoá trong câu trả lời gần nhất"*. Skill thả một yêu cầu vào `~/.taki/inbox`, Pi nhặt lên và hiện kết quả ở pane của nó.

### K. Bấm vào một cụm: câu chứa nó được viết lại ngay tại chỗ, không còn thuật ngữ

<p align="center"><img src="assets/demo-plain.gif" alt="Bấm vào một cụm, hoặc bôi đen chữ rồi bấm Option+A: câu được viết lại tại chỗ" width="820"></p>

<p align="center"><sub>26 giây: bấm vào một cụm đã tô (K), rồi bôi đen một đoạn bất kỳ và bấm Option+A (L). <a href="assets/demo-plain.mp4">Video (mp4)</a>. Dữ liệu mẫu, lời gọi model được dựng sẵn.</sub></p>


Trong thẻ highlight, bấm chuột trái vào một cụm đã tô màu (ở chế độ fullscreen mặc định của Pi). Câu chứa cụm đó được vẽ lại **ngay trong đoạn văn**, chữ nghiêng màu xanh, bằng từ thường và không còn cụm ấy. Một lượt gọi model thứ hai kiểm tra nghĩa có được giữ không, và câu kết thúc bằng `✓`. Bấm vào câu đã viết lại để trả về câu gốc. Không có thẻ mới, không có popup.

```
trước:   The cached data remains available only for a limited TTL (time to live) before it expires.
bấm TTL
sau:     The cached data remains available only for a limited amount of time before it expires. ✓
```

Nếu câu không giữ được nghĩa khi bỏ cụm đó, câu gốc được giữ và thêm `⚠ cannot say it without "…": lý do`; nếu bước kiểm tra không đồng ý, câu mới có màu cam kèm `⚠ meaning may differ`. Trong lúc model làm việc, câu mờ đi kèm `…`.

- Không dùng chuột (chế độ `regular` của Pi, hoặc terminal không gửi click): `/tag plain` mở danh sách các cụm đã tô, `/tag plain cache hit` chọn thẳng (gõ một phần của cụm là đủ). Chọn một câu đã viết lại thì câu gốc quay về.
- Nó chạy trên thẻ highlight gần nhất, nên chạy `/tag highlight …` trước. Mỗi lần bấm tốn hai lượt gọi model nhỏ. Bản viết lại chỉ nằm trong bộ nhớ: nạp lại Pi thì thấy lại câu gốc.
- Bản viết lại là của model; bước kiểm tra là ý kiến thứ hai của cùng loại model, không phải chứng minh.
- Ý tưởng do một giáo sư gợi ý.

### L. Bôi đen bất kỳ đoạn nào: nó được viết lại không còn thuật ngữ

Chạy trên **bất kỳ đoạn nào bạn bôi đen**, không chỉ các cụm highlight chọn (K là click vào cụm đã tô; L là bạn tự chọn). Kéo chuột qua một đoạn; khi nhả chuột Pi tự copy vào clipboard (mặc định `fullscreenCopyOnSelect` của Pi). Rồi bấm **Alt+A** (trên Mac là **Option+A**; taki cũng nhận ký tự "å" mà phím này gõ ra, nhưng chỉ khi ô nhập đang trống). Mọi thuật ngữ trong đoạn được nói lại bằng từ thường, giữ nguyên nghĩa, và một lượt gọi model thứ hai kiểm tra (`✓`).

- Nếu đoạn nằm trong thẻ highlight gần nhất, nó được vẽ lại **ngay tại chỗ**, giống hệt K, và bấm vào để hoàn tác. Chọn qua nhiều dòng bị ngắt vẫn được.
- Nếu đoạn đến từ chỗ khác (câu trả lời của Pi, output của tool), phần chữ đó do Pi quản lý và extension không sửa được, nên taki thêm một thẻ nhỏ có câu gốc và bản dễ hiểu.
- Muốn trò chuyện về đoạn đã chọn? `/explain` mở popup chat về chữ trong clipboard, lấy câu trả lời gần nhất làm ngữ cảnh.
- Pi phải ở chế độ fullscreen thì mới bôi đen bằng chuột (mặc định). Ở chế độ `regular`, bôi đen bằng terminal như thường, copy, rồi bấm Alt+A.
- Extension không nhận được sự kiện chuột trong Pi, nên taki không hiện gợi ý ngay sau khi bôi đen; bạn tự bấm Alt+A.
- Alt+A đọc thứ đang có trong clipboard lúc đó và chỉ gửi cho model khi bạn bấm.
- Đoạn chọn bắt đầu hoặc kết thúc giữa câu thì được viết lại nguyên như vậy, nên chỗ nối với chữ xung quanh có thể đọc hơi lạ.
- Chi phí: mỗi lần viết lại là hai lượt gọi nhỏ tới model của bạn (xem "Token" bên dưới).

### Token

Việc viết lại (K và L) và mọi thứ khác taki làm đều gọi model mà Pi đang dùng, qua tài khoản Pi của chính bạn, giống như hỏi Pi trực tiếp. Mỗi lần viết lại là hai lượt gọi ngắn: viết lại và kiểm tra nghĩa. Chúng tách khỏi cuộc trò chuyện với Pi nên không vào ngữ cảnh của nó, và bộ đếm ở footer của Pi không đổi trong lúc mình test. Nhà cung cấp vẫn tính chúng. Đặt `TAKI_MODEL="provider/id"` để taki dùng model rẻ hơn.

### Lệnh (trong Pi)

| Lệnh | Tác dụng |
|---|---|
| `/tag` | chọn phiên (được nhớ), rồi nói muốn làm gì. Để trống = tag câu trả lời gần nhất |
| `/tag <yêu cầu>` | chạy ngay trên phiên đã nhớ |
| `/tag pick` | đổi phiên |
| `/tag here …` | dùng phiên Pi hiện tại |
| `/tag add` · `/tag drop` · `/tag solo` · `/tag all …` | đọc nhiều phiên cùng lúc (xem G) |
| `/tag plain [cụm]` | câu chứa cụm đã tô, viết lại không còn thuật ngữ (xem K) |
| `/tag terms` · `/tag know …` · `/tag forget …` | danh sách thuật ngữ đã giải thích (xem F) |
| `/tag on` · `/tag off` | chế độ nghe: chữ gõ thường đi vào taki, hoặc quay lại Pi (bắt đầu bằng `!` luôn đi vào Pi) |
| **Alt+A** (Mac: Option+A) | viết lại đoạn bạn bôi đen, không còn thuật ngữ (xem L) |
| `/explain [chữ]` | popup chat về đoạn đã chọn hoặc đã copy |
| `/tags` | bật/tắt tag tự động cho câu trả lời của chính Pi; `/tags now` tag câu cuối |
| `Alt+T` | mở ô nhập *(chưa test; terminal phải gửi được phím Alt)* |

### Cần biết

- Mỗi hành động tốn **một lượt gọi model**. Câu trả lời của chính Pi cũng được tag tự động; tắt bằng `/tags`.
- taki nhìn thấy **10 tin nhắn cuối** của một phiên, mỗi tin cắt ở 5000 ký tự. Với nhiều phiên thì mỗi phiên **4 tin nhắn** và tổng được giới hạn, nên thêm phiên nghĩa là mỗi phiên bớt chi tiết.
- Những gì taki nhớ (màu theo phiên, thuật ngữ đã giải thích) nằm trong `~/.taki/memory.json`. Xoá file để bắt đầu lại.
- Khi skill chọn "phiên Claude Code của chính mình", nó lấy file phiên được ghi gần nhất. Nếu bạn chạy nhiều phiên Claude Code cùng lúc thì có thể chọn nhầm.
- Ảnh đã vẽ khung được dồn lại trong `~/.taki/img/` (taki không tự xoá); xoá thư mục này lúc nào cũng được.
- Kết quả chỉ hiện trong Pi, không được đưa ngược vào ngữ cảnh của agent.

## Việc có thể làm tiếp

Chưa làm, và hiện chưa cần:

- **Chọn chữ trong pane tmux (copy mode) rồi hiện popup chat.** Hiện `/explain` chạy trong Pi: copy chữ trước rồi gõ lệnh. Chọn chữ thẳng trong tmux và mở popup chat biết ngữ cảnh cuộc trò chuyện là một hướng có thể làm tiếp. [tmux-llm](https://github.com/hynek-urban/tmux-llm) làm bản một lượt (trả lời trong popup, không hỏi tiếp, không có ngữ cảnh cuộc trò chuyện).


## 4. Trích dẫn, tham khảo, tác giả

**Trích dẫn**

```bibtex
@software{nguyen2026taki,
  author  = {Nguyen, Tin},
  title   = {taki: tag, highlight and explain your coding agent's chat},
  year    = {2026},
  version = {0.4.0},
  url     = {https://github.com/tinxai/taki}
}
```

Bản đọc được bằng máy nằm ở [`CITATION.cff`](CITATION.cff).

**Tham khảo**

- Pi coding agent, package và extension: <https://pi.dev>
- Mario Zechner, *What I learned building an opinionated and minimal coding agent* (2025): <https://www.mariozechner.at/posts/2025-11-30-pi-coding-agent/>
- Hook của Claude Code (đã cân nhắc cho phía Claude Code): <https://code.claude.com/docs/en/hooks>
- Herdr, trình quản lý workspace terminal cho coding agent: <https://herdr.dev>
- Highlighted chain of thought, trang dự án đứng sau ý tưởng tô cùng một màu cho các cụm cùng nghĩa: <https://highlightedchainofthought.github.io/>

**Dự án liên quan**

- [tmux-llm](https://github.com/hynek-urban/tmux-llm): chọn chữ trong tmux và nhận câu trả lời của LLM trong popup.
- [Watcher](https://watcher.apolloresearch.ai/blog/monitor-coding-agents/) (Apollo Research): chấm điểm rủi ro từng tool call của Claude Code hoặc Codex và có thể chặn. Hướng của nó là an toàn; taki hướng tới làm cho đoạn chat dễ đọc.
- [auditable](https://github.com/yzhao062/auditable): thư viện Python gồm các phương pháp kiểm tra cấu hình agent, phát hiện run thất bại và bước sai. Đây là công cụ nghiên cứu đọc trace như dữ liệu; taki đặt bằng chứng cạnh nhận định cho người đọc và không phán xét.

**Tác giả**

Tin Nguyen · [tinxai.github.io](https://tinxai.github.io/) · GitHub [@tinxai](https://github.com/tinxai)

**Giấy phép**

[MIT](LICENSE)
