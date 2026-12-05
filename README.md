# Virtual Oscilloscope / Dao động ký ảo — v4.0.0

**Language / Ngôn ngữ:** [English](#english) · [Tiếng Việt](#tiếng-việt)

![License: GPL v3](https://img.shields.io/badge/license-GPL--3.0-blue.svg)

Demo: https://kusanagiasami.pages.dev/oscilloscope · Source: https://github.com/Pantherasami/virtual-oscilloscope-5

---

## English

A browser-based virtual oscilloscope for **Grade 11 Physics (Oscillations & Waves)** — Group 5 project. Plain HTML5, CSS and JavaScript; no libraries, no installation, free of charge.

### Features

- **Sources:** microphone, audio file (`.wav` / `.mp3`) or built-in test sounds (sine, square, triangle, sawtooth, flute, clarinet, trumpet, guitar, piano, violin, organ, voice /a/) at any note from C3 to C6, the six standard guitar strings, or 100 / 200 / 1000 Hz. Echo cancellation, noise suppression and auto gain are off for the microphone, and it is never routed to the speakers.
- **Waveform u(t)** on a 10 × 8 grid, time axis in **ms**, displacement in relative units, calibrated from the real `sampleRate` (`samples per div = sampleRate × ms/div / 1000`). Time base 1, 2, 5, 10, 20 ms/div; manual or automatic amplitude.
- **Trigger with level and slope** (rising ↑ or falling ↓, default u = 0 ↑; hysteresis + sub-sample interpolation) so the wave stays still. **Auto** keeps running; **Single** waits until the signal crosses the level and then **freezes by itself** on exactly that frame. **Pause / Resume** freezes the frame by hand.
- **Period measurement, your choice:**
  - *Automatic* — fundamental frequency by normalized autocorrelation (NSDF) with parabolic interpolation; f, T = 1000/f, divisions per period, nearest note and cents, and a dashed 1T guide.
  - *Manual* — drag cursors A and B (Pause first is easier), enter the number of cycles n between them: T = Δt/n, f = n/Δt. The 1T guide is hidden so students measure on their own.
- **Measurement cursors:** time cursors A, B (Δt and 1/Δt) and amplitude cursors C, D (ΔU), draggable by mouse, finger or keyboard; they also work while the wave is running.
- **FFT spectrum** view with f₀ and harmonics. **Save PNG** of the graph.
- **Verification table, filled by the machine:** type the reference frequency by hand, press **Run automatic** in the **Verify** tab, and the app records 3–30 measurements by itself (one every 0.4 s, only while the signal is clear; it starts recording first if needed). It shows f_avg ± standard deviation, δ = |f_avg − f_ref| / f_ref × 100 % and a pass/fail verdict against an adjustable threshold (default 5 %). Result card with a **Pass / Not yet** badge; a chip under the readings shows progress and the last verdict and reopens the tab when tapped. Options (mode, runs, threshold) and the detail table are folded away. The previous **manual** mode (press *Log measurement* each time, with the manual-f columns) is still available under *Options*; up to 30 rows, CSV export.
- **Clean main screen, with a ☰ Tools drawer:** the main screen shows the scope, Record/Pause, three big readings (f, T, note), and the *Sound source* and *Scale* boxes beside it. Theme, language and the user guide sit in the top bar. The advanced tools live in a left drawer opened with the **☰ Tools** button (top left), in two tabs: **Trigger & cursors** and **Verify** (the verification table). The other readings are under *Measurement details*. Esc, the Close button or a tap outside closes the drawer. On wide screens (≥ 1000 px) the drawer docks beside the scope and pushes the content, so the scope is never covered; on phones it slides over the screen.
- **In-app user guide:** the **Guide** button in the top bar opens a short manual (quick start, reading the screen, cursors, Single, verification, shortcuts, tips) in the current language.
- **Responsive and foldable-ready:** the layout follows the real viewport width, not the device name — one sticky column on phones and the cover screen of foldables, two columns when unfolded or on tablets/desktop, and scope on top with controls below in half-folded (tabletop) posture. The canvas is redrawn at the screen's real resolution when you fold, unfold or rotate, and measurements are kept. Touch targets are ≥ 44 px; the screen stays awake while measuring (where supported).
- **Keyboard:** Space = Pause/Resume, R = Record/Stop, A = Arm (Single). On the scope: keys 1–5 pick cursor A, B, C, D or the trigger level, arrow keys move it (Shift = big step).
- **File player:** play / pause and a seek bar (like a music site) for `.wav` / `.mp3` sources; the file loops.
- **Speaker volume** slider. It only affects what you hear; the graph is not changed.
- **Vietnamese / English** interface (icon button, top right) and **Light / Dark / FUMO** themes. In FUMO, click the Fumo figure: its sound is drawn on the scope and the scope freezes at the loudest moment.

### Run locally

Browsers allow the microphone only on `localhost` or `https` (on a phone, open the `https://` address). In PowerShell, inside the project folder:

```powershell
python -m http.server 8000
```

Then open http://localhost:8000. Test sounds and audio files also work from `file://`; the Fumo sound is then played without appearing on the graph.

### Quick guide

1. In the **Test · Sound source** box choose a **Source** (microphone, file or test sound) and press **Record**. Allow the microphone if asked.
2. In the **Scale** box pick a **Time base** so that 2–4 periods fit on screen. Keep **Auto amplitude** on, or set the gain by hand.
3. Read f, T and the note, or measure by hand with the cursors (choose *Manual* under "Period measurement", or switch the cursors on in **☰ Tools → Trigger & cursors**).
4. To catch one event (a clap, a pluck): open **☰ Tools → Trigger & cursors**, set **Trigger mode** to *Single*, drag the orange line (or the slider) to a level above the background noise, press **Arm**. The scope freezes by itself when the signal crosses the level; press **Re-arm** for the next one.
5. To check accuracy: open **☰ Tools → Verify**, type the reference frequency (filled in automatically for built-in test sounds), press **Run automatic** and read the Pass / Not yet badge, f_avg, the standard deviation and δ. Open *Detail table* for the rows and **Download CSV**. Under *Options*, switch "How the table is filled" to *Manual* for the old press-each-time mode.
6. For a file: use the play button and the seek bar under the source list.

### Reading the screen

| Item | Meaning |
|---|---|
| f (Hz) / T (ms) | Fundamental frequency and period T = 1000 / f |
| One period on the grid | `T / (ms/div)`, to compare with your own count |
| Trigger | "Locked" = an edge crossing the trigger level (default u = 0 ↑) was found; "Free" = none found, the wave may drift |
| Orange dotted line | Trigger level; the triangle shows rising or falling slope |
| Blue lines A, B / C, D | Time and amplitude cursors; Δt, 1/Δt and ΔU are read at the bottom left and in the "Cursors" card |
| Δt = 1/fs, samples/div | The real sample rate of your device — always check it |

### How it works

Latest 4096 samples → subtract the mean → NSDF for each lag τ → first peak ≥ 0.88 × the highest one (avoids harmonics) → parabolic interpolation → `f = sampleRate / τ`. If the highest peak is below 0.52 the signal counts as non-periodic and "—" is shown. Range: about 40–2500 Hz.

### High-precision measurement (v3.1.0)

*Check* tab → **High-precision measurement**. It records 1–8 s continuously from the running source (microphone, phone microphone, file or test sound), fits a sine by 4-parameter least squares and reports `f ± u` (1σ) with the relative uncertainty in ppm and in %.

| What | How good | Where it comes from |
|---|---|---|
| Repeatability (random error) | about 2×10⁻⁸ (0.000002 %) for a clean tone, 2 s, SNR 40 dB; about 5×10⁻⁸ for 1 s | simulations: 60 runs per case, reported *u* matched the observed scatter |
| Absolute accuracy, **uncalibrated** | typically 10⁻⁵ (tens of ppm) | the device sampling clock, which no algorithm can know |
| Absolute accuracy, **calibrated** | about the uncertainty of your standard (0.1 ppm = 0.00001 %) | enter the standard's frequency under *Reference frequency*, press **Calibrate clock** |

Limits you should know: reaching 0.00001 % (1×10⁻⁷) in absolute terms needs a standard that good (for example a laboratory generator with an oven-controlled or GPS-disciplined clock). A phone tone app or a tuning fork is not good enough, and the result can never be better than the standard. The calibration is valid only for the same device and sampling rate (for the phone microphone it is the phone's clock) and drifts with temperature, so redo it before each session. A drifting source (voice, instruments) is detected and flagged; clipping and low SNR are flagged too.

### Precision tools (v4.0.0)
All in the *Check* tab, under *High-precision measurement*:
- **Report:** every run is added to a table; mean, type A (s/√n) and type B (reference + calibration, or an assumed 30 ppm for the sampling clock if not calibrated) are combined as in the GUM, U = 2·uc (k = 2). Export CSV or copy.
- **Harmonics / THD** and **Save recording (WAV)** use the most recent recording (32-bit float mono, exact samples).
- **Frequency stability:** records 30–120 s, fits 0.5 s segments, plots deviation (ppm) over time and the overlapping-group Allan deviation, and prints the drift in ppm/min.
- **Two tones / beats:** the standard and unknown tones are fitted together in one recording; f = f_ref · f₂/f₁, so the sampling-clock error cancels. Enter the TRUE frequency of the standard in *Reference frequency*. The tones must be more than about 3/T apart.
- **Speed of sound (echo):** clap in front of a wall; v = 2d/Δt from the normalised cross-correlation delay. Accuracy is dominated by how well d is measured.

### Phone microphone, offline use and deployment

- **Phone microphone (new in v3.0.0).** Choose *Phone microphone*, scan the QR code with the phone, tap *Start sending*. The phone streams raw 16-bit samples to the computer through a small Cloudflare Worker + Durable Object relay; nothing is stored. The phone's sending screen follows the computer's theme. The pairing link carries a 128-bit random key after the `#` (never sent to the server), the phone key can only send (not listen), the server keeps only hashes, and a session expires after 3 hours. The graph is hidden while the stream is interrupted, and the app warns about clipping or about microphones that still apply noise suppression / auto gain.
- **Offline / install.** The page is a PWA: it can be installed and the local-microphone and test-sound features work without a network. The phone microphone needs a connection.
- **Deploy (PowerShell, in the project folder):** `npx wrangler dev` to try locally, `npx wrangler deploy` to publish. The Durable Object uses a SQLite-backed class and the Workers Free plan has daily request limits, so check the Usage page of Durable Objects after the first sessions. A purely static host (for example GitHub Pages) still runs everything except the phone microphone.
- QR codes: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase (MIT License), bundled as `qrcode.js`.

### Known limitations

- Quiet or non-periodic sounds (noise, several notes at once) give no frequency.
- Phone microphone: amplitude is relative (not volts or dB SPL) and differs between devices; frequency is limited mainly by the phone's sample clock. Tested on iPhone/Safari (runs normally); foldable layouts were checked in Chrome DevTools emulation, not yet on physical foldables.
- Range about 40–2500 Hz. Quality depends on the microphone; OS-level noise suppression can distort the wave.
- Verified by simulation (error ≤ 0.6 % at 200–1000 Hz) and by scripted UI tests; please also test with real sources on your own devices.
- **Single** freezes up to one screen width (≤ 10 × ms/div) after the event, because it keeps the samples that come after the trigger point to draw a full frame. The trigger level is in the relative `u` unit, so with a very quiet microphone you must set a small level.
- The foldable layouts were tested in Chromium with emulated screen sizes (including an emulated half-folded posture), **not on a real Galaxy Z Fold, Trifold or other foldable**. Half-folded posture needs a browser that supports the CSS `device-posture` feature (recent Chrome on Android); others simply use the normal layouts.

### Project structure

```
LICENSE      GNU GPL v3.0
index.html   user interface
style.css    styling (including the EN/VI icon masks)
script.js    DSP, sample sounds, i18n, drawing, state and DOM
assets/      record.png, pause.png, fumo-small.png, fumo.wav, icon-192.png, icon-512.png
CHANGELOG.md bugs found and fixed in each version
precision.js  high-precision measurement (sine fit, uncertainty, clock calibration)
tools.js      report, THD, WAV, stability, two-tone and echo panels (UI glue)
src/worker.js  Cloudflare Worker + Durable Object (phone microphone relay)
wrangler.jsonc, .assetsignore  Cloudflare deployment settings
remote.js, sender.js, qrcode.js  phone microphone (computer side, phone side, QR code library)
sw.js, manifest.webmanifest  offline use / installable app
```

### Versions

| Version | Content |
|---|---|
| v1.0.0 | Microphone, u(t) graph, frequency by zero-crossing count |
| v1.1.0 | NSDF + parabolic interpolation, ms/div, trigger, Freeze, 1T guide |
| v2.0.0 | Files and test sounds, manual/automatic measurement, verification table, FFT, notes, PNG, EN/VI, themes, volume, seekable player |
| v2.1.0 | Single (auto-stop) trigger with level and slope, automatic verification table (manual mode kept), draggable measurement cursors A–D, ☰ controls drawer, responsive/foldable layout, keyboard shortcuts |
| v2.2.0 | Two-tab drawer (Settings / Verify), three big readings with the rest under "Measurement details", step-by-step verification with a Pass / Not yet result card and a status chip, compact detail table |
| v2.3.0 | Theme/language back in the top bar, Sound source and Scale back beside the scope, ☰ Tools drawer (Trigger & cursors / Verify), in-app user guide |
| v3.0.0 | Phone microphone over a Cloudflare Worker + Durable Object relay (QR pairing, hashed keys, 3 h sessions, interruption/clipping/processing warnings), auto-set ms/div, fullscreen graph, remembered settings, optional follow-system theme, PWA (offline, installable) |
| v3.1.0 | High-precision measurement: sine fit with uncertainty (f ± u), clock calibration against a standard source, drift / clipping / low-SNR warnings |
| v4.0.0 | Report (GUM), harmonics / THD, WAV export, frequency stability (Allan), two-tone ratio / beats, echo speed of sound; Node and Playwright tests |

### License

This project is free software released under the **GNU General Public License v3.0**. You may use, study, share and modify it under the terms of that license; any distributed modified version must also be released under GPL-3.0 with its source code, and must keep the copyright and license notices. The software comes with **no warranty**. See the [`LICENSE`](LICENSE) file or <https://www.gnu.org/licenses/gpl-3.0.html>.

Copyright (C) 2026 Pantherasami.

---

## Tiếng Việt

Dao động ký ảo chạy trên trình duyệt cho môn **Vật lí 11 (Dao động & Sóng)** — Dự án nhóm 5. Viết bằng HTML5, CSS và JavaScript thuần, không cần thư viện, không cần cài đặt, miễn phí.

### Tính năng

- **Nguồn âm:** micro, file âm thanh (`.wav` / `.mp3`) hoặc âm mẫu có sẵn (sine, vuông, tam giác, răng cưa, sáo, clarinet, trumpet, guitar, piano, violin, organ, giọng /a/) ở mọi nốt từ Đô3 đến Đô6, sáu dây guitar chuẩn, hoặc 100 / 200 / 1000 Hz. Micro được tắt khử vọng, khử nhiễu, tự chỉnh âm lượng và không bao giờ nối ra loa.
- **Đồ thị u(t)** lưới 10 × 8, trục thời gian ghi **ms**, li độ theo đơn vị tương đối, quy đổi từ `sampleRate` thực tế (`mẫu/ô = sampleRate × ms/ô / 1000`). Thang 1, 2, 5, 10, 20 ms/ô; biên độ tự động hoặc chỉnh tay.
- **Trigger có mức và sườn** (sườn lên ↑ hoặc xuống ↓, mặc định u = 0 ↑; có hysteresis, nội suy dưới mẫu) để sóng đứng yên. **Tự động (Auto)** chạy liên tục; **Một lần (Single)** chờ tín hiệu cắt mức trigger rồi **tự dừng hình** đúng khung đó. **Tạm dừng / Tiếp tục** để dừng hình bằng tay.
- **Đo chu kì, tùy chọn:**
  - *Tự động* — tần số cơ bản bằng tự tương quan chuẩn hóa (NSDF) và nội suy parabol; hiển thị f, T = 1000/f, số ô một chu kì, nốt nhạc gần nhất kèm cent, vạch gióng 1T.
  - *Đo tay* — kéo hai con trỏ A và B (nên Tạm dừng trước), nhập số chu kì n giữa hai điểm: T = Δt/n, f = n/Δt. Vạch 1T được ẩn để học sinh tự đo.
- **Con trỏ đo:** con trỏ thời gian A, B (Δt và 1/Δt) và con trỏ biên độ C, D (ΔU), kéo bằng chuột, ngón tay hoặc bàn phím; dùng được cả khi sóng đang chạy.
- Chế độ xem **Phổ FFT** (đánh dấu f₀ và họa âm). **Lưu ảnh PNG** đồ thị.
- **Bảng đo kiểm định do máy tự làm:** nhập tay tần số chuẩn rồi bấm **Đo tự động** ở tab **Kiểm định**, máy tự ghi 3–30 lần đo (mỗi 0,4 s, chỉ khi tín hiệu đủ rõ; nếu chưa thu thì tự bắt đầu thu). Hiển thị f_tb ± độ lệch chuẩn, δ = |f_tb − f_chuẩn| / f_chuẩn × 100 % và kết luận Đạt / Chưa đạt theo ngưỡng chỉnh được (mặc định 5 %). Kết quả hiện thành thẻ có huy hiệu **Đạt / Chưa đạt**; một chip dưới các số đo cho biết tiến độ và kết luận gần nhất, bấm vào để mở lại tab. Tùy chọn (cách ghi, số lần, ngưỡng) và bảng chi tiết được thu gọn. Vẫn giữ chế độ **thủ công** như bản cũ (bấm *Ghi lần đo* từng lần, có cột f đo tay) trong mục *Tùy chọn*; tối đa 30 dòng, tải CSV.
- **Màn hình chính gọn, có ngăn kéo ☰ Công cụ đo:** màn hình chính có đồ thị, nút Thu/Tạm dừng, ba số đo lớn (f, T, nốt nhạc) và hai khung *Nguồn âm*, *Thang đo* ngay bên cạnh. Giao diện, ngôn ngữ và hướng dẫn nằm trên thanh đầu trang. Các công cụ nâng cao nằm trong ngăn kéo bên trái mở bằng nút **☰ Công cụ đo** (góc trên bên trái), gồm hai tab: **Trigger & con trỏ** và **Kiểm định** (bảng đo kiểm định). Các giá trị còn lại nằm trong mục *Chi tiết đo*. Đóng ngăn kéo bằng Esc, nút Đóng hoặc bấm ra ngoài. Màn hình rộng (≥ 1000 px) thì ngăn kéo ghim bên cạnh và đẩy nội dung sang phải nên đồ thị không bị che; trên điện thoại ngăn kéo trượt phủ lên màn hình.
- **Hướng dẫn sử dụng trong app:** nút **Hướng dẫn** trên thanh đầu trang mở một bản hướng dẫn ngắn (bắt đầu nhanh, đọc màn hình, con trỏ, Single, kiểm định, phím tắt, mẹo) theo ngôn ngữ đang chọn.
- **Giao diện co giãn, sẵn sàng cho màn hình gập:** bố cục theo bề rộng thật của khung nhìn, không theo tên máy — một cột có đồ thị dính phía trên trên điện thoại và màn hình ngoài của máy gập, hai cột khi mở máy gập hoặc trên máy tính bảng/máy tính, và đồ thị ở trên, điều khiển ở dưới khi gập nửa (tabletop). Canvas vẽ lại theo độ phân giải thật của màn hình mỗi khi gập, mở hay xoay máy, kết quả đo không mất. Vùng bấm ≥ 44 px; màn hình luôn sáng khi đang đo (nếu trình duyệt hỗ trợ).
- **Bàn phím:** Space = Tạm dừng/Tiếp tục, R = Thu/Dừng, A = Sẵn sàng (Single). Trên đồ thị: phím 1–5 chọn con trỏ A, B, C, D hoặc mức trigger, mũi tên để dịch (Shift = bước lớn).
- **Trình phát file:** nút phát / tạm dừng và thanh tua (như web nghe nhạc) cho nguồn `.wav` / `.mp3`; file phát lặp.
- Thanh **âm lượng loa**: chỉ đổi âm thanh nghe được, không đổi đồ thị.
- Giao diện **Tiếng Việt / English** (nút ảnh ở góc trên phải) và ba giao diện **Light / Dark / FUMO**. Ở FUMO, bấm hình Fumo: tiếng hiện lên đồ thị và đồ thị tự dừng đúng lúc tiếng to nhất.

### Chạy thử trên máy

Trình duyệt chỉ cho dùng micro trên `localhost` hoặc `https` (trên điện thoại hãy mở địa chỉ `https://`). Trong PowerShell, tại thư mục dự án:

```powershell
python -m http.server 8000
```

Rồi mở http://localhost:8000. Âm mẫu và file âm thanh dùng được cả khi mở từ `file://`; khi đó tiếng Fumo chỉ phát ra loa, không hiện lên đồ thị.

### Hướng dẫn sử dụng nhanh

1. Ở khung **Test · Nguồn âm**, chọn **Nguồn** (micro, file hoặc âm mẫu) rồi bấm **Thu âm**. Cho phép micro nếu trình duyệt hỏi.
2. Ở khung **Thang đo**, chọn **Thang thời gian** để màn hình có khoảng 2–4 chu kì. Để **Tự động chỉnh biên độ** bật, hoặc chỉnh độ khuếch đại bằng tay.
3. Đọc f, T và nốt nhạc, hoặc đo tay bằng con trỏ (chọn *Đo tay* ở mục "Cách đo chu kỳ", hoặc bật con trỏ ở **☰ Công cụ đo → Trigger & con trỏ**).
4. Muốn bắt một sự kiện (tiếng vỗ tay, một nhát gảy đàn): mở **☰ Công cụ đo → Trigger & con trỏ**, đặt **Chế độ trigger** là *Một lần (Single)*, kéo vạch cam (hoặc thanh trượt) tới mức cao hơn nhiễu nền, bấm **Sẵn sàng**. Đồ thị tự dừng khi tín hiệu cắt mức; bấm **Bắt lại** cho lần sau.
5. Kiểm tra độ chính xác: mở **☰ Công cụ đo → Kiểm định**, nhập tần số chuẩn (âm mẫu có sẵn thì tự điền), bấm **Đo tự động**, đọc huy hiệu Đạt / Chưa đạt, f_tb, độ lệch chuẩn và δ. Mở *Bảng chi tiết* để xem từng dòng và **Tải CSV**. Trong *Tùy chọn*, đổi "Cách ghi bảng đo" sang *Thủ công* để dùng kiểu bấm từng lần như cũ.
6. Với file: dùng nút phát và thanh tua dưới ô chọn nguồn.

### Đọc số liệu trên màn hình

| Mục | Ý nghĩa |
|---|---|
| f (Hz) / T (ms) | Tần số cơ bản và chu kì T = 1000 / f |
| 1 chu kỳ trên lưới | `T / (ms/ô)`, để đối chiếu với số ô bạn tự đếm |
| Trigger | "Đã khóa" = đã tìm được sườn cắt mức trigger (mặc định u = 0 ↑); "Tự do" = chưa tìm được, sóng có thể trôi |
| Vạch cam chấm chấm | Mức trigger; mũi tên tam giác chỉ sườn lên hay xuống |
| Vạch xanh A, B / C, D | Con trỏ thời gian và biên độ; Δt, 1/Δt, ΔU đọc ở góc dưới trái và ở thẻ "Con trỏ đo" |
| Δt = 1/fs, mẫu/ô | Tần số lấy mẫu thực tế của thiết bị — luôn kiểm tra |

### Nguyên lí thuật toán

4096 mẫu mới nhất → trừ giá trị trung bình → NSDF theo độ trễ τ → chọn đỉnh đầu tiên ≥ 0,88 × đỉnh cao nhất (tránh bắt nhầm họa âm) → nội suy parabol → `f = sampleRate / τ`. Nếu đỉnh cao nhất dưới 0,52 thì coi là không tuần hoàn và hiện "—". Phạm vi đo: khoảng 40–2500 Hz.

### Đo chính xác cao (v3.1.0)

Tab *Kiểm định* → **Đo chính xác cao**. Ghi liên tục 1–8 giây từ nguồn đang chạy (micro, micro điện thoại, file hoặc âm mẫu), khớp đường sin bằng bình phương tối thiểu 4 tham số và cho `f ± u` (1σ), kèm độ không đảm bảo tương đối theo ppm và %.

| Nội dung | Mức đạt được | Từ đâu |
|---|---|---|
| Độ lặp lại (sai số ngẫu nhiên) | cỡ 2×10⁻⁸ (0,000002 %) với âm sạch, ghi 2 s, SNR 40 dB; cỡ 5×10⁻⁸ nếu ghi 1 s | mô phỏng: 60 lần mỗi trường hợp, *u* báo ra khớp độ phân tán quan sát được |
| Độ chính xác tuyệt đối, **chưa hiệu chuẩn** | thường cỡ 10⁻⁵ (vài chục ppm) | do đồng hồ lấy mẫu của thiết bị, thuật toán nào cũng không biết được |
| Độ chính xác tuyệt đối, **đã hiệu chuẩn** | cỡ độ không đảm bảo của nguồn chuẩn (0,1 ppm = 0,00001 %) | nhập tần số của nguồn chuẩn vào ô *Tần số chuẩn*, bấm **Hiệu chuẩn đồng hồ** |

Giới hạn cần biết: muốn đạt 0,00001 % (1×10⁻⁷) về giá trị tuyệt đối thì nguồn chuẩn cũng phải tốt cỡ đó (ví dụ máy phát trong phòng thí nghiệm có đồng hồ OCXO hoặc đồng bộ GPS). Ứng dụng phát tần số trên điện thoại hay âm thoa chưa đủ, và kết quả không bao giờ tốt hơn nguồn chuẩn. Hiệu chuẩn chỉ đúng cho đúng thiết bị và tần số lấy mẫu đó (với micro điện thoại thì là đồng hồ của điện thoại) và trôi theo nhiệt độ, nên hãy làm lại trước mỗi buổi đo. Nguồn có tần số trôi (giọng nói, nhạc cụ) được phát hiện và cảnh báo; cắt đỉnh và SNR thấp cũng được cảnh báo.

### Công cụ đo chính xác (v4.0.0)
Đều nằm trong tab *Kiểm định*, ngay dưới *Đo chính xác cao*:
- **Báo cáo:** mỗi lần đo được thêm vào bảng; trung bình, loại A (s/√n) và loại B (nguồn chuẩn + hiệu chuẩn, hoặc giả định đồng hồ 30 ppm nếu chưa hiệu chuẩn) được gộp theo GUM, U = 2·uc (k = 2). Xuất CSV hoặc sao chép.
- **Họa âm / THD** và **Lưu bản ghi WAV** dùng bản ghi gần nhất (float 32 bit, 1 kênh, giữ nguyên từng mẫu).
- **Ổn định tần số:** ghi 30–120 giây, khớp từng đoạn 0,5 s, vẽ độ lệch (ppm) theo thời gian, độ lệch Allan chồng lấn và in độ trôi ppm/phút.
- **Hai âm / phách:** khớp đồng thời âm chuẩn và âm cần đo trong một lần ghi; f = f_chuẩn · f₂/f₁ nên sai số đồng hồ lấy mẫu triệt tiêu. Nhập tần số THẬT của âm chuẩn vào *Tần số chuẩn*. Hai âm phải cách nhau hơn khoảng 3/T.
- **Tốc độ âm (tiếng vang):** vỗ tay trước bức tường; v = 2d/Δt từ độ trễ tương quan chéo chuẩn hoá. Độ chính xác chủ yếu do việc đo d quyết định.

### Micro điện thoại, dùng offline và triển khai

- **Micro điện thoại (mới ở v3.0.0).** Chọn nguồn *Micro điện thoại*, quét mã QR bằng điện thoại, bấm *Bắt đầu gửi*. Điện thoại gửi mẫu 16 bit thô tới máy tính qua một máy chủ trung chuyển nhỏ (Cloudflare Worker + Durable Object); không lưu gì cả. Màn hình gửi trên điện thoại đổi theo giao diện của máy tính. Liên kết ghép đôi chứa khoá ngẫu nhiên 128 bit sau dấu `#` (không gửi tới máy chủ), khoá của điện thoại chỉ gửi được chứ không nghe được, máy chủ chỉ lưu bản băm, và phiên hết hạn sau 3 giờ. Đồ thị tạm ẩn số đo khi luồng bị gián đoạn, và ứng dụng cảnh báo khi tín hiệu bị cắt đỉnh hoặc micro vẫn bật khử ồn/tự chỉnh âm lượng.
- **Offline / cài như ứng dụng.** Trang là PWA: cài được, và phần đo bằng micro của máy cùng âm mẫu chạy được khi không có mạng. Micro điện thoại thì cần mạng.
- **Triển khai (PowerShell, trong thư mục dự án):** `npx wrangler dev` để thử trên máy, `npx wrangler deploy` để phát hành. Durable Object dùng lớp có lưu trữ SQLite, gói Workers Free có hạn mức request mỗi ngày nên hãy xem trang Usage của Durable Objects sau vài buổi đầu. Nếu chỉ thả file lên máy chủ tĩnh (ví dụ GitHub Pages) thì mọi thứ vẫn chạy, trừ micro điện thoại.
- Mã QR: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) của Kazuhiko Arase (giấy phép MIT), đi kèm trong `qrcode.js`.

### Hạn chế đã biết

- Âm quá nhỏ hoặc không tuần hoàn (tiếng ồn, nhiều nốt cùng lúc) không cho ra tần số.
- Micro điện thoại: biên độ là giá trị tương đối (không phải volt hay dB SPL) và khác nhau giữa các máy; sai số tần số chủ yếu do đồng hồ lấy mẫu của điện thoại. Đã thử trên iPhone/Safari (chạy bình thường); bố cục máy gập đã kiểm tra bằng giả lập của Chrome DevTools, chưa thử trên máy gập thật.
- Phạm vi khoảng 40–2500 Hz. Chất lượng phụ thuộc micro; khử nhiễu ở cấp hệ điều hành có thể làm méo sóng.
- Đã kiểm tra bằng mô phỏng (sai số ≤ 0,6 % ở 200–1000 Hz) và bằng kiểm thử giao diện tự động; hãy thử thêm với nguồn thật trên thiết bị của bạn.
- **Single** dừng hình chậm hơn sự kiện tối đa một bề rộng màn hình (≤ 10 × ms/ô), vì phải giữ các mẫu sau điểm trigger để vẽ trọn một khung. Mức trigger tính theo đơn vị tương đối `u`, nên micro rất nhỏ thì phải đặt mức nhỏ.
- Bố cục cho màn hình gập mới được thử trên Chromium với kích thước màn hình giả lập (kể cả tư thế gập nửa giả lập), **chưa thử trên Galaxy Z Fold, Trifold hay máy gập thật**. Tư thế gập nửa cần trình duyệt hỗ trợ tính năng CSS `device-posture` (Chrome mới trên Android); trình duyệt khác sẽ dùng bố cục thường.

### Cấu trúc dự án

```
LICENSE      GNU GPL v3.0
index.html   giao diện
style.css    kiểu dáng (gồm mặt nạ ảnh EN/VI)
script.js    DSP, âm mẫu, đa ngôn ngữ, vẽ đồ thị, trạng thái và DOM
assets/      record.png, pause.png, fumo-small.png, fumo.wav, icon-192.png, icon-512.png
CHANGELOG.md lỗi đã tìm và sửa ở từng phiên bản
precision.js  đo chính xác cao (khớp đường sin, độ không đảm bảo, hiệu chuẩn đồng hồ)
tools.js      báo cáo, THD, WAV, ổn định tần số, hai âm, tiếng vang (phần giao diện)
src/worker.js  Cloudflare Worker + Durable Object (trung chuyển micro điện thoại)
wrangler.jsonc, .assetsignore  cấu hình triển khai Cloudflare
remote.js, sender.js, qrcode.js  micro điện thoại (phía máy tính, phía điện thoại, thư viện mã QR)
sw.js, manifest.webmanifest  dùng offline / cài như ứng dụng
```

### Phiên bản

| Phiên bản | Nội dung |
|---|---|
| v1.0.0 | Thu âm, đồ thị u(t), tần số bằng đếm điểm cắt trục hoành |
| v1.1.0 | NSDF + nội suy parabol, thang ms/ô, trigger, Freeze, vạch 1T |
| v2.0.0 | File và âm mẫu, đo tay/tự động, bảng đo kiểm định, FFT, nốt nhạc, PNG, EN/VI, giao diện, âm lượng, trình phát có thanh tua |
| v2.1.0 | Trigger Single (tự dừng) có mức và sườn, bảng đo kiểm định tự động (giữ chế độ thủ công), con trỏ đo A–D kéo được, ngăn kéo ☰ điều khiển, giao diện co giãn/màn hình gập, phím tắt |
| v2.2.0 | Ngăn kéo 2 tab (Cài đặt / Kiểm định), 3 số đo lớn và phần còn lại trong "Chi tiết đo", kiểm định làm theo từng bước với thẻ kết quả Đạt / Chưa đạt và chip trạng thái, bảng chi tiết gọn |
| v2.3.0 | Giao diện/ngôn ngữ trở lại thanh đầu trang, Nguồn âm và Thang đo trở lại cạnh đồ thị, ngăn kéo ☰ Công cụ đo (Trigger & con trỏ / Kiểm định), hướng dẫn sử dụng trong app |
| v3.0.0 | Micro điện thoại qua máy chủ trung chuyển Cloudflare Worker + Durable Object (ghép đôi bằng QR, khoá băm, phiên 3 giờ, cảnh báo gián đoạn/cắt đỉnh/xử lý âm), chọn ms/ô tự động, đồ thị toàn màn hình, nhớ cài đặt, giao diện tuỳ chọn theo hệ thống, PWA (offline, cài được) |
| v3.1.0 | Đo chính xác cao: khớp đường sin kèm độ không đảm bảo (f ± u), hiệu chuẩn đồng hồ bằng nguồn chuẩn, cảnh báo trôi tần số / cắt đỉnh / SNR thấp |
| v4.0.0 | Báo cáo (GUM), họa âm / THD, xuất WAV, ổn định tần số (Allan), đo tỉ số hai âm / phách, tốc độ âm bằng tiếng vang; kiểm thử Node và Playwright |

### Giấy phép

Dự án là phần mềm tự do, phát hành theo **GNU General Public License v3.0**. Bạn được dùng, nghiên cứu, chia sẻ và sửa đổi theo các điều khoản của giấy phép này; bản sửa đổi khi phát hành lại cũng phải theo GPL-3.0, kèm mã nguồn và giữ nguyên thông báo bản quyền và giấy phép. Phần mềm **không kèm bảo đảm nào**. Xem file [`LICENSE`](LICENSE) hoặc <https://www.gnu.org/licenses/gpl-3.0.html>.

Bản quyền (C) 2026 Pantherasami.
