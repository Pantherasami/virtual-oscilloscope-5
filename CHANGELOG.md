# Changelog

## v4.0.0

### Thêm / Added
- **Báo cáo kết quả đo** (tab Kiểm định): mỗi lần *Đo chính xác cao* được thêm vào báo cáo; trung bình, loại A (s/√n), loại B (nguồn chuẩn và hiệu chuẩn, hoặc giả định 30 ppm khi chưa hiệu chuẩn), U = 2·uc. Xuất CSV (UTF-8 có BOM), sao chép. Báo cáo tự xoá khi đổi thiết bị hoặc tần số lấy mẫu.
- **Họa âm / THD** và **Lưu bản ghi WAV** (float 32 bit, 1 kênh, có chunk `fact`) từ bản ghi gần nhất.
- **Ổn định tần số**: ghi 30/60/120 s theo luồng (không giữ cả bản ghi), khớp từng đoạn 0,5 s, vẽ độ lệch ppm và độ lệch Allan (chỉ điểm có ≥ 4 nhóm), độ trôi ppm/phút.
- **Hai âm / phách**: khớp đồng thời âm chuẩn và âm cần đo, f = f_chuẩn · f₂/f₁, kèm hiệu tần và chu kỳ phách.
- **Tốc độ âm bằng tiếng vang**: v = 2d/Δt, so với lý thuyết theo nhiệt độ, cảnh báo khi tương quan thấp.
- Tệp mới `tools.js` (phần giao diện); `script.js` chỉ thêm 2 điểm nối (`hpLast`, `hpAfterRun`). Mục hướng dẫn, README (VI/EN) cập nhật.

### Kiểm thử / Tests
- `tests/node/toolsglue.js`: DOM giả + nguồn âm tổng hợp cho báo cáo, CSV, THD, WAV (kiểm tra từng trường tiêu đề), ổn định (trôi 2 ppm/phút → đo ra 2,00), hai âm (đồng hồ lệch +23,4 ppm → sai số < 5×10⁻⁷), tiếng vang (342,0 m/s), huỷ khi micro điện thoại gián đoạn. Các test cũ (`ptest`, `ptest2`, `hpglue`) vẫn đạt.
- **Chưa thử trên trình duyệt và thiết bị thật**; bộ Playwright trong `tests/e2e` viết sẵn nhưng chưa chạy.

## v3.1.0

### Thêm / Added
- **Đo chính xác cao** (tab Kiểm định). Ghi liên tục 1–8 giây từ nguồn đang chạy (qua `AnalyserNode`, nên dùng được cho micro, micro điện thoại, file và âm mẫu), khớp đường sin 4 tham số (kiểu IEEE 1057, thu hẹp cửa sổ dần để hội tụ chắc) và cho `f ± u` (1σ). `u` lấy giá trị lớn hơn giữa cận Cramér–Rao (nhiễu trắng) và độ phân tán thực nghiệm giữa 4 đoạn. Cảnh báo tần số trôi, cắt đỉnh, SNR thấp; với micro điện thoại, huỷ phép đo nếu luồng bị gián đoạn.
- **Hiệu chuẩn đồng hồ lấy mẫu** bằng nguồn chuẩn: hệ số `k = f_chuẩn / f_đo` lưu theo thiết bị (máy tính / điện thoại) và tần số lấy mẫu, độ không đảm bảo của nguồn chuẩn (ppm) được cộng vào kết quả. Từ chối hiệu chuẩn nếu số đo lệch chuẩn quá 0,1 % (thường do nhập sai tần số chuẩn).
- Ô *Tần số chuẩn* chấp nhận số thập phân tuỳ ý (`step="any"`). Mục hướng dẫn và README (VI/EN) cập nhật.

### Đã kiểm tra bằng mô phỏng / Verified by simulation (48 kHz, 60 lần mỗi trường hợp)
| Trường hợp | Sai số tương đối (rms) | *u* báo ra (trung bình) |
|---|---|---|
| 440 Hz, 2 s, SNR 40 dB | 1,9×10⁻⁸ | 2,0×10⁻⁸ |
| 440 Hz, 1 s, SNR 40 dB | 4,9×10⁻⁸ | 5,8×10⁻⁸ |
| 440 Hz, 4 s, SNR 40 dB | 7,6×10⁻⁹ | 7,1×10⁻⁹ |
| 440 Hz, 2 s, SNR 25 dB | 1,0×10⁻⁷ | 1,2×10⁻⁷ |
| 1000 Hz, 2 s, SNR 40 dB, hài bậc 3 = 2 % | 9,5×10⁻⁹ | 1,4×10⁻⁸ |
| 100 Hz, 2 s, SNR 40 dB | 9,6×10⁻⁸ | 8,8×10⁻⁸ |
- Đồng hồ lấy mẫu giả lập lệch +23,4 ppm: sai số 2,3×10⁻⁵ khi chưa hiệu chuẩn, 1,2×10⁻⁸ sau khi hiệu chuẩn bằng chuẩn 0,1 ppm (giới hạn bởi chuẩn). Tần số trôi 0,5 Hz trong 2 s được phát hiện.
- Đây là **sai số ngẫu nhiên của bộ ước lượng**; sai số tuyệt đối vẫn bị đồng hồ lấy mẫu thật của thiết bị chi phối (xem README).
- Phần ghép giao diện (ghi, tiến độ, hiệu chuẩn, xoá, các nhánh lỗi) chạy đúng trên môi trường Web Audio giả lập bằng Node. **Chưa thử trên trình duyệt và thiết bị thật.**

## v3.0.0

Bản đầu tiên có **phần máy chủ** (micro điện thoại), nên cách triển khai thay đổi: dùng `npx wrangler deploy` thay vì chỉ thả file tĩnh (máy chủ tĩnh vẫn chạy mọi thứ trừ micro điện thoại). Không bỏ tính năng nào.

### Thêm / Added
- **Micro điện thoại** (nguồn âm mới). Máy tính hiện mã QR; điện thoại quét, bấm *Bắt đầu gửi*; mẫu 16 bit thô đi qua Cloudflare Worker + Durable Object tới máy tính, vào cùng bộ đo và đồ thị như các nguồn khác. Chế độ gửi nằm ngay trong trang chính (mở liên kết có `#p=…`), không có trang riêng.
  - Bảo mật: khoá ngẫu nhiên 128 bit nằm sau dấu `#` (không tới máy chủ, bị xoá khỏi thanh địa chỉ), **hai khoá riêng** (điện thoại chỉ gửi, máy tính mới nghe), máy chủ chỉ lưu SHA-256, khoá gửi qua tin nhắn đầu tiên, kiểm tra Origin, giới hạn gói 64 KB, tối đa 4 máy xem, phiên tự hết hạn sau 3 giờ rồi tạo mã mới. Nút *Sao chép liên kết* và *Tạo mã mới*.
  - Tiện: điện thoại tự nối lại khi mạng chập chờn, xin giữ màn hình sáng, máy mới thay máy cũ, và **màn hình gửi đổi theo giao diện của máy tính** (sáng/tối/FUMO; lúc quét QR và khi đổi giao diện trong lúc đang gửi), không ghi đè giao diện riêng của điện thoại.
- **Bảo vệ độ chính xác** cho micro điện thoại: bộ đệm báo hụt/tràn nên số đo tạm ẩn khi luồng gián đoạn; kiểm tra cấu hình micro thật (khử ồn/AGC có còn bật không) cho cả micro điện thoại và micro máy; cảnh báo cắt đỉnh (clipping); ép 1 kênh.
- **Chọn ms/ô tự động** (nút dưới ô Thang ms/ô, chọn thang để thấy khoảng 2,5 chu kỳ) và thêm hai thang **0,2** và **0,5 ms/ô** cho âm cao.
- **Nút toàn màn hình** cho đồ thị (ẩn nếu trình duyệt không hỗ trợ).
- **Nhớ cài đặt:** thang ms/ô, tự động độ lợi, độ lợi, kiểu xem, nguồn âm (trừ điện thoại và file).
- **Giao diện "System"** (tuỳ chọn, mặc định vẫn là FUMO): theo chế độ sáng/tối của hệ thống.
- **PWA:** cài được như ứng dụng; phần đo bằng micro máy và âm mẫu chạy khi mất mạng (service worker ưu tiên mạng, 4 giây không có thì dùng bản đã lưu; không đụng tới `/ws`).
- Mục hướng dẫn mới trong app (VI/EN) và README (VI/EN).

### Đã kiểm tra / Verified
- Máy chủ trung chuyển chạy thật bằng `wrangler dev`: xác thực (sai khoá, dùng khoá nhận để gửi, gửi trước khi xác thực, gửi trước khi máy tính nhận phòng), chuyển tiếp, thay máy gửi, báo ngắt, hết hạn phiên, `src/` và `wrangler.jsonc` không bị phục vụ công khai.
- Logic bộ đệm (đủ dữ liệu, hụt, nạp lại, tràn, đặt lại) và hàm chọn ms/ô được kiểm thử bằng Node.
- **Đã thử trên iPhone/Safari: chạy bình thường** (kiểm tra thủ công). Chưa chạy lại bộ kiểm thử Chromium (Playwright) của v2.3.0; bố cục máy gập đã kiểm tra bằng giả lập Chrome DevTools; chưa thử trên Firefox và máy gập thật.

## v2.3.0

Tiện hơn cho thao tác hằng ngày. Không bỏ tính năng nào.

### Đổi / Changed
- **Giao diện, ngôn ngữ trở lại thanh đầu trang; Test · Nguồn âm và Thang đo trở lại cột bên cạnh đồ thị** (như trước khi có ngăn kéo), nên chỉnh những thứ hay dùng nhất không cần mở ngăn kéo. Trên điện thoại, hai khung này nằm dưới các số đo và đồ thị vẫn dính phía trên khi cuộn; trên máy tính bảng dọc, hai khung đứng cạnh nhau.
- **Ngăn kéo ☰ đổi tên thành "Công cụ đo"**, còn 2 tab: **Trigger & con trỏ** (Trigger và Con trỏ đo, mở sẵn cả hai) và **Kiểm định**. Bỏ kiểu "mỗi lần mở một nhóm" vì chỉ còn hai nhóm.

### Thêm / Added
- **Hướng dẫn sử dụng trong app:** nút **Hướng dẫn** (?) trên thanh đầu trang mở hộp thoại song ngữ VI/EN gồm 7 mục: bắt đầu nhanh, đọc màn hình, đo bằng con trỏ, bắt một sự kiện (Single), kiểm định độ chính xác, phím tắt, mẹo. Esc, nút Đóng hoặc bấm nền mờ để đóng; phím tắt toàn trang tạm tắt khi hộp đang mở.

### Đã kiểm tra / Verified
- Chromium thật (Playwright): 106 kiểm tra tự động đều đạt (26 đo/bảng/con trỏ, 28 Single, 16 ngăn kéo, 16 tab Kiểm định và chip, 20 thanh đầu trang/Hướng dẫn/bố cục); cảm ứng; bố cục ở 6 cỡ màn hình không tràn ngang.
- **Chưa thử trên máy gập thật, Firefox và Safari.**

## v2.2.0

Bố cục phần đo gọn hơn. Không bỏ tính năng nào: mọi điều khiển, chế độ thủ công và các cột CSV vẫn như v2.1.0.

### Đổi / Changed
- **Ngăn kéo ☰ có 2 tab: Cài đặt | Kiểm định.** Tab Cài đặt giữ 5 nhóm như cũ (Nguồn âm, Thang đo, Trigger, Con trỏ đo, Giao diện & ngôn ngữ); bảng kiểm định chuyển sang tab riêng (trước đó nằm dưới đồ thị).
- **Tab Kiểm định làm theo từng bước:** nhập f chuẩn → bấm nút lớn **Đo tự động** → đọc thẻ kết quả có huy hiệu **Đạt / Chưa đạt**, f_tb ± độ lệch chuẩn, δ. Tùy chọn (cách ghi, số lần, ngưỡng) và **Bảng chi tiết** (có số dòng) thu gọn sẵn; chế độ thủ công vẫn nằm trong Tùy chọn.
- **Màn hình chính chỉ còn 3 số lớn (f, T, nốt nhạc).** Các thẻ phụ (số ô, trigger, con trỏ) chuyển vào mục **Chi tiết đo** thu gọn. Ô nhập n của chế độ Đo tay hiện ngay ở màn hình chính.
- **Chip kiểm định** dưới các số đo: hiện tiến độ ("đang đo 3/5…") rồi kết luận ("Đạt · δ = 0.00%"), bấm vào để mở lại tab Kiểm định.
- Bảng chi tiết dùng bảng gọn có tiêu đề cột xuống dòng, vừa chiều ngang điện thoại, thay cho kiểu thẻ từng dòng ở v2.1.0.
- Tab điều hướng được bằng phím ← →; dòng tiến độ đo chuyển màu trung tính khi đã xong.

### Đã kiểm tra / Verified
- Chromium thật (Playwright): 88 kiểm tra tự động đều đạt (26 đo/bảng/con trỏ, 28 Single, 18 ngăn kéo, 16 tab Kiểm định và chip); cảm ứng; bố cục ở 6 cỡ màn hình không tràn ngang.
- **Chưa thử trên máy gập thật, Firefox và Safari.**

## v2.1.0

### Thêm / Added
- **Trigger Single – tự dừng.** Ô "Chế độ trigger": *Tự động* (như cũ) hoặc *Một lần*. Bấm **Sẵn sàng**; khi tín hiệu cắt mức trigger (sau lúc bấm), đồ thị **tự dừng đúng khung đó** (trigger ở mép trái, giữ đủ mẫu phía sau để vẽ trọn khung). Có trạng thái Đang chờ / Đã bắt trên nhãn trạng thái, HUD và nút (Sẵn sàng → Đang chờ… → Bắt lại), rung nhẹ khi bắt được (nếu thiết bị hỗ trợ). Bấm Sẵn sàng lần nữa để hủy chờ; Tạm dừng khi đang chờ thì hủy chờ.
- **Mức và sườn trigger** cho cả hai chế độ: thanh trượt mức (đơn vị u), chọn sườn lên/xuống, **vạch cam kéo được** trên đồ thị. Mặc định mức 0, sườn lên = hành vi của v2.0.0.
- **Con trỏ đo kéo được**: thời gian A, B (Δt, 1/Δt; ở "Đo tay" thêm n → f = n/Δt) và biên độ C, D (ΔU). Kéo bằng chuột/ngón tay/bút, bấm chỗ trống để đưa vạch gần nhất tới đó, bàn phím (phím 1–5 chọn vạch, mũi tên dịch, Shift = bước lớn). Dùng được cả khi sóng đang chạy; vị trí giữ nguyên khi Tạm dừng/Tiếp tục, gập/mở máy. Thay cho kiểu "bấm 2 điểm khi Freeze" của v2.0.0.
- **Bảng đo kiểm định tự động.** Nhập tay f chuẩn rồi bấm **Đo tự động**: máy tự ghi 3–30 lần (mỗi 0,4 s, chỉ khi tín hiệu đủ rõ), tự bắt đầu thu nếu chưa thu, tạm dừng khi Tạm dừng, báo Hết thời gian sau 20 s nếu tín hiệu không ổn định. Thêm cột độ rõ NSDF, **độ lệch chuẩn** của f_tb, **ngưỡng Đạt chỉnh được** (mặc định 5 %). Chế độ **thủ công** của v2.0.0 giữ nguyên (chọn ở "Cách ghi bảng đo"); cột f đo tay chỉ hiện khi có dữ liệu.
- **Giao diện co giãn / máy gập**: 1 cột + đồ thị và nút dính phía trên (điện thoại, màn hình ngoài máy gập, máy tính bảng dọc), 2 cột khi đủ rộng (máy gập mở, Trifold, máy tính), tư thế gập nửa dùng `device-posture` (đồ thị nửa trên). Canvas vẽ theo kích thước thật × devicePixelRatio, vẽ lại bằng `ResizeObserver` nên gập/mở/xoay không mất trạng thái. Vùng bấm ≥ 44 px trên màn hình cảm ứng, vùng an toàn (`safe-area`), `100dvh`, bảng đo thành thẻ khi hẹp, tôn trọng `prefers-reduced-motion`. Các ô điều khiển thành mục có thể thu gọn.
- **Ngăn kéo điều khiển ☰ (góc trên bên trái, mọi thiết bị).** Màn hình chính chỉ còn đồ thị, Thu/Tạm dừng/Sẵn sàng, thẻ số đo và bảng kiểm định; cài đặt gom vào 5 nhóm (Nguồn âm, Thang đo, Trigger, Con trỏ đo, Giao diện & ngôn ngữ), mỗi lần mở một nhóm. Esc / Đóng / bấm ra ngoài để đóng, focus trả về nút ☰, ngăn kéo đóng thì không focus được (`inert`). Màn hình ≥ 1000 px: ngăn kéo ghim, đẩy nội dung, đồ thị không bị che; nhỏ hơn: trượt phủ lên có nền mờ. Thanh phát/tua file chuyển ra cạnh nút Thu để vẫn dùng được khi ngăn kéo đóng. Nút đổi ngôn ngữ và giao diện chuyển vào ngăn kéo nên thanh tiêu đề trên điện thoại gọn lại, đồ thị lên sát đầu trang.
- **Phím tắt** Space / R / A; **giữ màn hình sáng** khi đang đo (Wake Lock).

### Lỗi đã tìm và sửa trong lúc làm / Bugs found while building
1. Nút "Đo tự động" nằm trong bảng đo đang thu gọn nên không thấy được → bảng đo nay mở sẵn.
2. Vạch mức trigger nằm ngoài màn hình (mức cao hơn biên độ) không kéo được → vạch dính mép như lúc vẽ nên vẫn kéo xuống được.
3. Khi con trỏ A/B cắt vạch mức trigger, ngón tay kéo nhầm vạch trigger → con trỏ A–D được ưu tiên.
4. Ngưỡng nhỏ (vd. 0,0001 %) hiển thị thành "≤ 0%" do làm tròn 2 chữ số → hiển thị 3 chữ số có nghĩa.
5. Nhãn mức trigger đè lên nhãn "t (ms)" → chuyển sang cạnh mũi tên bên trái.
   (Khi làm ngăn kéo) Thẻ số đo bị chia 3 cột làm đồ thị hẹp, thanh tiêu đề chiếm gần nửa màn hình điện thoại → sửa thứ tự CSS, chuyển ngôn ngữ/giao diện vào ngăn kéo.
6. Khung Single đã bắt: biên độ tự chỉnh đo trên phần cuối bộ đệm (sau tiếng) thay vì khung đang hiển thị → nay đo đúng khung bắt đầu từ điểm trigger.

### Đã kiểm tra / Verified
- **Chromium thật (Playwright)**, nguồn âm mẫu, micro giả và file: 72 kiểm tra tự động đều đạt (26 đo/bảng/con trỏ, 28 Single, 18 ngăn kéo) — đo f = 440,0 Hz; đo tự động ghi đủ 5 lần, δ và độ lệch chuẩn, ngưỡng đổi kết luận, CSV; Single bắt đúng điểm cắt u = 0,2 (nội suy khớp ±0,00001) cả sườn lên và xuống, chờ khi mức cao hơn biên độ, bắt đúng một đợt tiếng Fumo thật (trước điểm trigger chưa có sườn nào vượt mức, biên độ tự chỉnh khớp 0,800); kéo A/B/C/D, phím, ΔU = |C−D|/gain; Đo tay f = n/Δt; các tình huống tạm dừng, dừng giữa chừng, hết thời gian; đổi ngôn ngữ; không có lỗi console.
- **Cảm ứng** (CDP): ngón tay kéo vạch A theo đúng vị trí và không cuộn trang; chạm chỗ trống đưa vạch gần nhất tới đó.
- **Gập/mở**: đổi 360×800 ↔ 884×797 khi đang đo và đang dừng hình: vẫn đang đo, dừng hình, vị trí con trỏ và Δt không đổi, canvas vẽ lại đúng kích thước.
- Bố cục ở 360×800, 390×844 (điện thoại), 884×797 (kiểu Z Fold mở), 1080×792 (kiểu Trifold), 768×1024 (máy tính bảng dọc), 990×824 với tư thế gập nửa giả lập: không tràn ngang; kiểm tra bằng ảnh chụp màn hình.
- **Chưa thử trên Galaxy Z Fold / Trifold hay điện thoại thật**, chưa thử Firefox và Safari. Nên chạy thử trên máy thật (HTTPS) trước khi nộp.

## v2.0.0 — bản chính thức / official release

Gộp toàn bộ v2.0.0-beta.1 → beta.4 (xem các mục bên dưới) và thêm:

### Thêm / Added
- **Thanh âm lượng loa** (0–100%, lưu trong trình duyệt). Chỉ đổi âm thanh nghe được, đồ thị lấy tín hiệu trước bộ chỉnh nên không đổi; áp dụng cho âm mẫu, file và tiếng Fumo.
- **Trình phát cho nguồn file `.wav/.mp3`** kiểu web nghe nhạc: nút **Phát / Tạm dừng phát**, **thanh tua** kéo được, hiển thị thời gian `m:ss / m:ss`, file vẫn phát lặp. Kéo thanh chỉ cập nhật số, thả tay mới tua thật; tua khi đang tạm dừng thì giữ nguyên trạng thái dừng; vẫn cập nhật khi đồ thị đang Freeze. Chọn nguồn file tự bật "Phát ra loa" để nghe được.
- Viết lại `README.md` cho đúng v2 (trước đó phần hướng dẫn còn mô tả v1.1.0).

### Đã kiểm tra / Verified
- 67 kiểm tra luồng bằng giả lập (gồm âm lượng 0/50/100%, đồ thị lấy tín hiệu trước nút âm lượng, tua tới 30 s / 15 s, tạm dừng–tiếp tục giữ vị trí, thời gian không chạy khi tạm dừng, thanh tua vẫn chạy khi Freeze). Tần số: 1020 phép thử mô phỏng, sai số lớn nhất ở 200–1000 Hz là 0,58%.
- **Chưa thử trên trình duyệt và thiết bị thật** — nên chạy thử Chrome/Edge, Firefox và một điện thoại (HTTPS) trước khi nộp.

## v2.0.0-beta.4

### Thêm / Added
- **Tùy chọn "Cách đo chu kỳ": Tự động / Đo tay** (ô trong bảng Thang đo, lưu trong trình duyệt).
  - *Tự động*: f, T, số ô và nốt nhạc lấy từ phần mềm (NSDF), có vạch gióng 1T; thẻ "Đo tay" được ẩn.
  - *Đo tay*: Tạm dừng rồi bấm 2 điểm A, B; T = Δt/n, f = n/Δt hiện ở các thẻ chính và thẻ "Đo tay"; ẩn vạch 1T để học sinh tự đo. Bảng đo kiểm định vẫn ghi f phần mềm, và ghi thêm f đo tay khi ở chế độ này.
- **Bấm hình Fumo tự động Freeze** đúng lúc tiếng to nhất (cửa sổ 50 ms có năng lượng lớn nhất), để đồ thị đứng yên và hiện rõ dạng sóng; bấm lại để phát và dừng hình lần nữa, bấm Tiếp tục để thả ra.

### Đã kiểm tra / Verified
- 48 kiểm tra luồng bằng giả lập (gồm Fumo tự Freeze, phát lại, chuyển chế độ đo, tính f/T từ con trỏ: 100 px ↔ 5 ms → 200 Hz, n = 2 → 400 Hz). Chưa thử trên trình duyệt và thiết bị thật.

## v2.0.0-beta.3

### Thêm / Added
- **Nút ngôn ngữ EN/VI dạng ảnh** thay ô chọn: bấm để đổi, lưu trong trình duyệt. Ảnh PNG được dùng làm mặt nạ (mask) nên **đổi màu theo màu chữ của theme** (FUMO đỏ thẫm, Light đen, Dark xanh lá); phần trong suốt = ngôn ngữ đang chọn. Ảnh nhúng dạng data URI (≈ 4 KB mỗi ảnh) nên chạy được cả khi mở `file://`; có `title`/`aria-label` và viền focus khi dùng bàn phím.
- **Bấm hình Fumo → tiếng hiện lên đồ thị.** Tiếng đi qua `AnalyserNode` (trước đó phát bằng thẻ `Audio` nên đồ thị không thấy gì) và vẫn ra loa. Chưa chạy: tự mở đồ thị trống, không xin quyền micro; đang chạy nguồn khác: trộn thêm; đang Freeze: thả ra để thấy tiếng mới; bấm Stop lúc đang giải mã thì không mở lại. Không nạp được file (vd. `file://`): phát âm thanh thường và báo rõ.
- Thông báo lỗi micro dễ hiểu (bị chặn quyền, không có micro, trang không phải HTTPS).

### Lỗi đã tìm và sửa / Bugs found and fixed
1. **Tiếng Fumo không lên đồ thị** vì không đi qua bộ phân tích (xem trên).
2. **Mở bằng `http://` địa chỉ mạng LAN (điện thoại trong lớp) báo lỗi khó hiểu**: `navigator.mediaDevices` không tồn tại nên sinh `TypeError` rồi hiện thông báo thô. Nay báo cần HTTPS/localhost và gợi ý dùng âm mẫu.
3. **Ô "Tần số chuẩn" bị điền `0` sau khi tải lại trang** khi trình duyệt khôi phục lựa chọn nguồn (vd. Sine): `syncSourceUI()` chạy trước khi dựng danh sách cao độ nên đọc giá trị rỗng. Nay dựng danh sách trước; tái hiện bằng giả lập: bản cũ `"0"`, bản mới `"440"`.
4. **Chữ lỗi `#b00020` khó đọc ở theme Dark** (độ tương phản 2,4–2,7 : 1, dưới ngưỡng 4,5 : 1). Nay dùng biến `--err` (Dark: `#ff7a86`, 7,1 : 1).
5. **Tải CSV/PNG có thể không chạy trên Firefox/Safari**: thẻ `<a>` không gắn vào trang và URL bị thu hồi ngay sau `click()`. Nay gắn vào trang, thu hồi sau 1,5 s. *(Sửa theo hành vi đã biết của trình duyệt, chưa thử trên Firefox/Safari thật.)*
6. **iOS/Safari**: `AudioContext.resume()` nay gọi ngay trong cú bấm thay vì chỉ sau khi chờ quyền micro. *(Biện pháp phòng ngừa, chưa thử trên iPhone thật.)*
7. Chú thích `AC_MAXLAG` ghi sai "~23,4 Hz" (giới hạn thật là 40 Hz theo `F_MIN`).

### Đã kiểm tra / Verified
- 1020 phép thử dò tần số (17 tần số 82–2000 Hz × 44,1/48/96/16 kHz × sine, vuông, răng cưa, họa âm 2, họa âm 3 × 3 mức nhiễu, có DC): ở 200–1000 Hz sai số lớn nhất 0,58% (yêu cầu ≤ 5%). 9 ca lệch còn lại đều là 1500 Hz ở 16 kHz, do chính tín hiệu thử bị răng cưa (họa âm vượt tần số Nyquist), không phải lỗi mã.
- 35 kiểm tra luồng bằng giả lập (jsdom + Web Audio giả): đổi ngôn ngữ/theme, Fumo khi chưa chạy / đang Freeze / đang chạy Sine / bấm Stop giữa chừng, lỗi micro, ghi bảng đo, tải CSV và PNG, không có ngoại lệ.
- **Chưa thử trên trình duyệt và thiết bị thật** (kể cả hiển thị nút EN/VI bằng CSS mask; mặt nạ đã được xem thử bằng ảnh dựng lại).

## v2.0.0-beta.2

### Thêm để đáp ứng yêu cầu dự án / Added
- **Giao diện Tiếng Việt / English** (nút chuyển ngôn ngữ, lưu trong trình duyệt).
- **Nguồn từ file âm thanh** `.wav/.mp3`, phát lặp, giải mã theo tần số lấy mẫu thực tế.
- **Trục hoành tính bằng ms** (kèm tiêu đề `t (ms)`), nhãn trục tung `u = ±…` và ghi chú "đơn vị tương đối".
- **Đo tay A–B với số chu kỳ n**: T = Δt/n, f = n/Δt, đọc ngay trên đồ thị và ở thẻ "Đo tay A–B".
- **Bảng đo kiểm định**: f chuẩn (tự điền khi dùng âm mẫu), f phần mềm, f đo tay, δ, f_tb và kết luận Đạt/Chưa đạt (≤ 5%), tối đa 30 dòng, xuất CSV.
- **Chế độ xem Phổ FFT** (đánh dấu f₀ và các họa âm; giữ nguyên khi Freeze).
- **Nhận diện nốt nhạc** gần nhất, kèm độ lệch cent.
- Danh sách cao độ theo bảng tần số chuẩn: 12 nốt quãng 3–5 (tên Đô, Rê, Mi, Fa, Son, La, Si và C–B), Đô6, 6 dây guitar chuẩn, 100/200/1000 Hz.
- Hiển thị Δt = 1/fs và số mẫu/ô để kiểm tra tần số lấy mẫu thực tế.

### Lỗi đã tìm và sửa / Bugs found and fixed
1. **Trigger không khóa và sóng bị vẽ lệch trục khi tín hiệu có thành phần một chiều (DC) lớn hơn biên độ.** Tái hiện: sine 440 Hz biên độ 0,05 cộng DC 0,1 → tần số vẫn đo đúng nhưng trigger luôn "Tự do". Micro thật (nhất là micro điện thoại/USB) thường có DC. Nay bỏ DC trước khi tìm trigger và vẽ.
2. **Thẻ nốt nhạc có thể hiện "-0 cent".** Phát hiện khi chạy thử luồng đầy đủ; nay làm tròn và không hiện dấu âm cho 0.
3. **README ghi độ khuếch đại 0,5×–10×** trong khi chế độ tự động có thể lên tới 50×. Đã cập nhật.

### Đã kiểm tra / Verified
- 576 phép thử dò tần số (mọi âm sắc × nốt × 44,1 và 48 kHz): sai số < 0,5%.
- 90 phép thử với nhiễu, DC, họa âm và biên độ nhỏ ở 200–1000 Hz: sai số lớn nhất 0,29% (yêu cầu ≤ 5%).
- Chạy thử toàn bộ luồng bằng môi trường giả lập: Record, Phổ FFT, Freeze, con trỏ A/B, bảng đo, CSV, đổi ngôn ngữ, mở file, micro và giải phóng tài nguyên, không có ngoại lệ.
- Chưa thử trên trình duyệt và thiết bị thật.

## v2.0.0-beta.1

### Thêm / Added
- Bố cục mới: đồ thị ưu tiên bên trái, bảng Test và Thang đo bên phải (xếp dọc trên điện thoại).
- Viên thuốc phiên bản đổi màu nền và màu chữ theo theme.
- Hình Fumo chỉ hiện ở theme FUMO, đặt cạnh nút Record/Pause; bấm vào sẽ phát `assets/fumo.wav` (easter egg).
- Ô chọn **Tự động chỉnh biên độ**: đỉnh sóng chiếm ~80% nửa chiều cao; khi Freeze giá trị được giữ cố định; thanh trượt chỉ dùng khi tắt tự động.
- Âm mẫu mới: sóng vuông, tam giác, răng cưa, clarinet, trumpet, piano, violin, organ; nốt Do–Si từ Do3 đến Do6 (tên solfège kèm tên C–B).

### Lỗi đã tìm và sửa / Bugs found and fixed
1. **Số ô trên trục hoành bị trục gạch ngang qua (màn hình hẹp).** Độ lệch của nhãn là hằng số 20 px trong khi cỡ chữ được phóng theo màn hình; trên điện thoại chữ lớn hơn nên đè lên trục. Nay độ lệch tính theo cỡ chữ (nhãn `0`, `1…10` và nhãn biên độ dưới).
2. **Lỗi khi đổi thang, kéo thanh trượt, đổi theme hoặc xoay màn hình trong lúc trình duyệt đang hỏi quyền micro.** Trạng thái "đang chạy" được gán trước khi có dữ liệu, nên vòng vẽ đọc bộ đệm rỗng và báo lỗi. Bấm Stop lúc đó còn đóng AudioContext giữa chừng và hiện thông báo lỗi khó hiểu. Nay nguồn được dựng bằng biến cục bộ, chỉ gán vào trạng thái chung khi đã sẵn sàng; nút Record và ô Nguồn bị khóa trong lúc khởi động; nếu thất bại thì luồng micro, oscillator và AudioContext đều được giải phóng.
3. **Danh sách cao độ có hai mục trùng 440 Hz** (một "440 Hz", một "A4"). Gộp thành một mục La4 (A4) – 440 Hz.

### Đã kiểm tra / Verified
- 576 phép thử dò tần số (mọi âm sắc × các nốt Do3–Do6 và 100/200 Hz × 44,1 và 48 kHz): đều sai số dưới 0,5%.
- Chưa thử trên trình duyệt và thiết bị thật.
