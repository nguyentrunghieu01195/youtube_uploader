# YouTube Uploader Web

Trang đăng video thủ công. Trình duyệt gửi MP4 trực tiếp đến YouTube bằng phiên tải có thể tiếp tục. Ảnh bìa, danh sách phát và quyền riêng tư được áp dụng sau khi YouTube nhận tệp. Trình duyệt dùng quyền Google trong phiên hiện tại.

## Đưa lên Vercel

1. Tạo dự án Vercel và dùng thư mục này làm **Root Directory**. Chọn **Framework Preset → Other**. Lệnh build và thư mục đầu ra có sẵn trong `vercel.json`.
2. Trong Google Cloud, bật **YouTube Data API v3**. Tạo hoặc dùng OAuth Client loại **Web application**. Thêm chính xác địa chỉ HTTPS của website Vercel, ví dụ `https://ten-du-an.vercel.app`, vào **Authorized JavaScript origins**. Bước này dùng cửa sổ Google và không cần cấu hình URL callback. Nếu ứng dụng OAuth ở chế độ Testing, thêm tài khoản quản lý kênh vào **Test users**.
3. Trong Vercel, thêm biến môi trường `GOOGLE_CLIENT_ID` bằng Client ID công khai rồi triển khai lại. Chỉ cần Client ID. Giữ Client Secret và tệp đăng nhập của ứng dụng chạy trên máy trong cấu hình riêng.
4. Mở website và bấm **Kết nối thêm kênh**. Lặp lại cho mỗi kênh muốn sử dụng. Khi Google hỏi, chọn đúng tài khoản và kênh tương ứng.

## Video trên kênh

Sau khi chọn kênh, mở **Video trên kênh**. Danh sách xếp thời gian giảm dần, dùng lịch công khai cho video đã hẹn, thời gian công khai cho video công khai và thời gian tải lên cho video còn lại. Dùng **Làm mới** để cập nhật thay đổi từ YouTube Studio.

## Đăng video

1. Chọn **Kênh nhận video** trong các kênh đã cấp quyền. Danh sách phát được lấy từ kênh đã chọn. Phiên kết nối nằm trong tab hiện tại, nên khi tải lại trang bạn cần kết nối lại.
2. Chọn MP4, định dạng ngang hoặc Short, tệp `THONG-TIN-DANG.md` và ảnh bìa tùy chọn. Ảnh PNG hoặc JPEG tối đa 2 MB. Tệp TXT thông thường được nhập vào mô tả.
3. Rà tiêu đề, mô tả, thẻ, danh sách phát và quyền riêng tư. Mặc định là **Giải trí**, **Không dành cho trẻ em** và **Khai báo nội dung AI: Có**.
4. Xác nhận tải. Giữ tab mở đến khi YouTube nhận xong tệp và ứng dụng báo hoàn tất. Nếu gián đoạn, bấm **Tiếp tục** trong tab. Nếu Google hết phiên, kết nối lại đúng kênh trước khi tiếp tục. Khi chọn lịch công khai, YouTube sẽ giữ và chạy lịch sau khi ứng dụng xác nhận thành công.

Để kiểm tra, chạy `npm test` và `npm run build`. Có thể phục vụ thử thư mục `dist` bằng một web server tĩnh. Thêm origin cục bộ vào OAuth Client nếu cần thử Google trên máy.

Tài liệu [đăng nhập Google trên web](https://developers.google.com/identity/oauth2/web/guides/use-token-model) và [tải video YouTube theo từng phần](https://developers.google.com/youtube/data/guides/using_resumable_upload_protocol).
