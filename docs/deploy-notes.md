# Nhật ký deploy và cách tìm lỗi

Ghi lại lần deploy đầu tiên, ngày 2026-12-24: đã làm gì, vướng ở đâu, sửa thế nào.
Các lệnh đã chạy, kèm giải thích từng tham số, ở [mục 7](#7-các-lệnh-đã-chạy-và-ý-nghĩa).
Các bước chuẩn nằm ở [deploy.md](deploy.md), [b2-setup.md](b2-setup.md) và [bunny-setup.md](bunny-setup.md).

Repo này public. **Không ghi IP, email, tên bucket, mật khẩu hay key vào đây.** Các giá trị thật cất trong trình quản lý mật khẩu (xem mục 5).

## 1. Web đang chạy thế nào

| Phần | Nằm ở đâu | Hỏng thì thấy gì |
|---|---|---|
| Web, database, HTTPS | VPS Vultr Singapore, 2 GB RAM, Ubuntu 26.04, Docker Compose | Không mở được trang |
| DNS | Cloudflare (tên miền mua ở Mắt Bão, nameserver trỏ sang Cloudflare) | Không tìm thấy tên miền |
| Ảnh truyện | Bucket public trên B2, xem qua `img.<domain>` của Cloudflare | Trang mở được nhưng mất ảnh |
| Ảnh gốc lúc tải lên | Bucket private trên B2, trình duyệt gửi thẳng lên | Đăng chương bị lỗi |
| Video | Bunny Stream | Trang mở được nhưng video không phát |
| Backup database | Bucket thứ ba trên B2, key riêng, không có quyền xoá | Không thấy gì, phải tự kiểm tra |

## 2. Những gì đã làm, theo thứ tự

1. **Đo mạng trước khi cài** (script ở mục 4). VPS đầu tiên, của nhà cung cấp khác, không kết nối được tới B2, Bunny và Docker Hub, GitHub chỉ được 2/10. Chưa rõ nguyên nhân nên đổi VPS. VPS mới đạt 10/10.
2. **Firewall:** `ufw` chỉ mở 22, 80, 443 (tcp) và 443 (udp).
3. **SSH:** chỉ nhận key, đã tắt mật khẩu. Có key của máy Mac và máy Windows. Không cài `fail2ban`, vì không còn mật khẩu để dò.
4. **Swap:** VPS có sẵn 6 GB, không phải tạo thêm. Giờ hệ thống là UTC.
5. **Docker** từ kho apt chính thức, rồi clone repo vào `/srv/own-space`.
6. **DNS trên Cloudflare:** đổi nameserver ở Mắt Bão, rồi tạo 2 bản ghi:
   - `A @` tới IP của VPS, **DNS only** (mây xám).
   - `CNAME img` tới host của B2 (dạng `f004.backblazeb2.com`), **Proxied** (mây cam).
7. **Ảnh qua Cloudflare:** SSL/TLS để Full (strict), và một URL Rewrite Rule: khi Hostname là `img.<domain>`, đổi Path (loại **Dynamic**) thành `concat("/file/<public bucket>", http.request.uri.path)`.
8. **File `.env` trên VPS:** chép 10 giá trị B2 và Bunny từ `.env` ở máy cá nhân qua SSH. Mật khẩu database và `SESSION_SECRET` tạo mới bằng `openssl`.
9. **Bucket backup:** private, mã hoá SSE-B2, tự xoá sau 30 ngày, kèm key riêng chỉ có quyền ghi và đọc.
10. **Build, migrate, khởi động** (deploy.md mục 5), từ commit `400e453`.
11. **Tạo tài khoản** ADMIN và READER (deploy.md, Quick commands).
12. **CORS của B2:** cho phép `https://<domain>`. `localhost` không còn được phép.

## 3. Lỗi đã gặp và cách sửa

| Hiện tượng | Nguyên nhân | Cách sửa |
|---|---|---|
| `Permission denied (publickey)` khi SSH | VPS chỉ nhận key, máy này chưa có key được chấp nhận | Từ máy đang vào được, thêm public key vào `~/.ssh/authorized_keys`, dùng `>>`, không dùng `>`. Không còn máy nào vào được thì dùng **View Console** trên Vultr |
| `Identity file $HOME\... not accessible` | Đang gõ trong cmd, `$HOME` chỉ dùng được trong PowerShell | Ghi đường dẫn đầy đủ tới file key |
| `dc: command not found` | `dc` là hàm tự đặt, mất khi mở phiên SSH mới | Chạy lại 2 dòng đầu của Quick commands trong deploy.md |
| `B2_MASTER_KEY is not set` khi chạy script CORS | Lúc nhập, key bị trống | Nhập lại, và kiểm tra key không trống trước khi chạy script |
| `Could not resolve host` ngay sau khi đổi DNS, dù DNS đã đúng | Máy cá nhân còn nhớ kết quả cũ | Đợi, hoặc thử bằng `curl --doh-url https://dns.google/dns-query <url>` |
| `img.<domain>` không kết nối được HTTPS ngay sau khi chuyển DNS | Có lẽ Cloudflare chưa cấp xong chứng chỉ; lần kiểm tra sau thì đã chạy | Đợi rồi thử lại |
| `img.<domain>` trả 404 **không có** dòng `File with such name does not exist` | URL Rewrite Rule chưa chạy | Kiểm tra rule đã Deploy, và Path để Dynamic |

Một bẫy nên biết khi tắt mật khẩu SSH: đặt cấu hình trong `/etc/ssh/sshd_config.d/00-hardening.conf`, không sửa thẳng `sshd_config`. SSH dùng giá trị đọc được đầu tiên, nên một file khác trong thư mục đó có thể ghi đè. Xem giá trị đang dùng bằng `sshd -T | grep passwordauthentication`.

## 4. Khi web có lỗi, kiểm tra theo thứ tự này

**Bước 1. Web còn sống không?** (máy nào cũng chạy được)

```bash
curl -s https://<domain>/health
```

`{"status":"ok"}` nghĩa là DNS, HTTPS và app đều chạy. Khi đó sang bước 3.

**Bước 2. Không có trả lời:** vào VPS, chạy 2 dòng đầu của Quick commands, rồi:

```bash
dc ps                               # app và db phải là healthy
dc logs --tail 50 app caddy
free -h; df -h /                    # hết RAM hoặc đầy ổ đĩa?
```

- App dừng ngay với `Invalid environment variables`: thông báo ghi rõ biến nào trong `.env` bị thiếu hoặc sai.
- Caddy báo lỗi chứng chỉ: xem bản ghi `A` có đúng IP và để **DNS only** không, cổng 80 và 443 có mở không.
- Build dừng với `Killed` hoặc `exit code: 137`: thiếu RAM.

**Bước 3. Web chạy nhưng một phần bị lỗi:**

| Lỗi | Kiểm tra |
|---|---|
| Mất ảnh | Mở `https://img.<domain>/khong-co.webp`. Đúng thì phải thấy `File with such name does not exist`. Lỗi 403 có thể do chạm giới hạn chi phí B2 (b2-setup.md mục 9) |
| Tải ảnh lên bị lỗi | Chạy lệnh CORS bên dưới: `200` là được phép, `403` là bị chặn. Bị chặn thì chạy lại script CORS (b2-setup.md mục 3) |
| Chương báo "Failed" sau khi bấm "Process" | `dc logs app \| grep '"level":"error"'` |
| Video không phát, báo 403 | Bunny, Security, Allowed domains có `<domain>` không |
| Video mãi ở "Processing" | Bunny, API, Webhook URL có đúng `https://<domain>/api/bunny-webhook` không. Bấm "Refresh status" để cập nhật ngay |
| Không đăng nhập được, báo thử quá nhiều lần | Đợi 15 phút. Quên mật khẩu thì chạy lại lệnh tạo tài khoản với cùng email |

```bash
curl -s -o /dev/null -w '%{http_code}\n' -X OPTIONS \
  -H "Origin: https://<domain>" \
  -H "Access-Control-Request-Method: PUT" \
  -H "Access-Control-Request-Headers: content-type" \
  <B2_ENDPOINT>/<private bucket>/uploads/check
```

**Bước 4. Nghi mạng của VPS:** chạy đoạn này trong VPS. Mỗi dòng phải là 10/10; mã 401, 403, 404 vẫn là kết nối được, chỉ `000` là không.

```bash
check() {
  ok=0
  for i in 1 2 3 4 5 6 7 8 9 10; do
    code=$(curl -s -o /dev/null -m 5 -w '%{http_code}' "https://$1")
    [ "$code" != "000" ] && ok=$((ok+1))
  done
  echo "$ok/10  $1  (HTTP $code)"
}
for h in s3.us-west-004.backblazeb2.com api.backblazeb2.com \
  video.bunnycdn.com player.mediadelivery.net \
  registry-1.docker.io/v2/ auth.docker.io download.docker.com \
  github.com registry.npmjs.org fonts.googleapis.com fonts.gstatic.com \
  binaries.prisma.sh acme-v02.api.letsencrypt.org/directory; do
  check "$h" &
done; wait
```

**Lỗi xuất hiện ngay sau khi cập nhật:** quay về bản trước theo mục 7.12.

**Job `deploy` trên GitHub báo đỏ:** xem bảng kết quả ở mục 7.14.

## 5. Làm lại trên VPS mới

B2, Bunny và Cloudflare giữ nguyên nếu vẫn dùng tên miền cũ. Chỉ cần:

1. Tạo VPS, thêm SSH key ngay lúc tạo, rồi đo mạng (mục 4, bước 4). Không đạt thì đổi VPS, đừng cài gì.
2. Làm deploy.md mục 1, 2 và 4. Dùng lại `.env` đã cất; nếu mất thì tạo lại theo mục 7.5 và 7.6.
3. Đổi bản ghi `A` trên Cloudflare sang IP mới.
4. Làm deploy.md mục 5, rồi khôi phục database từ bản backup mới nhất (mục 7). Tài khoản nằm trong database nên không phải tạo lại.
5. Đặt lại lịch backup trong `crontab`, vì lịch này không nằm trong repo.
6. Làm lại deploy tự động (mục 7.14, bước 2 đến 5 và bước 7), vì IP, `authorized_keys` và host key đều đã đổi. Đặt `AUTO_DEPLOY` thành `off` cho đến khi VPS mới chạy được.
7. Kiểm tra web mới xong rồi mới huỷ VPS cũ.

Nếu đổi **tên miền**, phải sửa thêm: `DOMAIN`, `APP_ORIGIN`, `NEXT_PUBLIC_CDN_URL` trong `.env` rồi **build lại**, CORS của B2, Allowed domains và Webhook URL của Bunny, và rule `img` trên Cloudflare.

Cần có trong trình quản lý mật khẩu:

- Nguyên file `/srv/own-space/.env` (backup không gồm file này)
- IP của VPS, và đường dẫn tới SSH key trên từng máy
- Tên 3 bucket B2, và master key của B2
- Tài khoản ADMIN. Mật khẩu của bạn bè không cần lưu: tạo lại được trên trang People
- Đăng nhập Vultr, Cloudflare, Mắt Bão, Backblaze, Bunny

## 6. Còn phải làm

**Trạng thái ngày 2026-12-25:** Phase 6 đã xong. Chỉ còn hai việc dọn dẹp của chủ trang ở mục 6.8, không ảnh hưởng đến web đang chạy.

Làm theo thứ tự dưới đây. Chỉ tick khi có kết quả thật.

**Để mở session mới**, dán câu này:

```text
Tiếp tục Phase 6. Đọc PLAN.md và mục 6 của docs/deploy-notes.md, rồi hướng dẫn tôi
từng bước từ việc đầu tiên chưa tick. Tôi tự chạy lệnh trên VPS và gửi kết quả.
```

Session mới sẽ cần: domain, IP của VPS, đường dẫn SSH key (trong trình quản lý mật khẩu). Các lệnh `dc` bên dưới cần 2 dòng đầu của Quick commands trong deploy.md.

### 6.1. Bunny

- [x] Stream, thư viện video, **Security, Allowed domains:** thêm `<domain>`, không có `https://`. Tạm giữ `localhost`.
- [x] Cùng thư viện, **API, Webhook URL:** `https://<domain>/api/bunny-webhook`

### 6.2. Đăng thử (tài khoản ADMIN, chỉ dùng tác phẩm của mình)

- [x] **Chương 3 trang.** Thêm thể loại, thêm truyện (cần độ tuổi và ghi chú bản quyền), ảnh bìa, thêm chương, chọn 3 ảnh, **Process**, **Publish** chương rồi **Publish** truyện.
  Đạt khi: ảnh bìa và đủ 3 trang hiện ra ở trang đọc, ảnh tải từ `img.<domain>`.
- [x] **Video 10 đến 30 giây.** Thêm danh mục, thêm video, tải tệp lên, đợi rồi **Publish**. Không bấm "Refresh status".
  Đạt khi: tự chuyển sang **Ready** và phát được. Muốn biết webhook có tới không, xem Bunny xử lý xong lúc nào: web phải đổi trạng thái sớm hơn nhiều so với 60 giây sau đó.

Nếu lỗi: xem mục 4, bước 3.

### 6.3. Xem trên điện thoại

- [x] Tắt Wi-Fi, dùng 4G, đăng nhập bằng READER, đọc chương và xem video ở trên.
  Đạt khi: chủ trang thấy tốc độ chấp nhận được. Đây là điều kiện để xong Phase 6.

### 6.4. Khoá lại Bunny

- [x] Xoá `localhost` khỏi Allowed domains, rồi kiểm tra video vẫn phát trên web.
- [x] Trang khác không phát được video. Lấy link của khung phát video (F12, tìm `player.mediadelivery.net`), rồi chạy trong Git Bash:

  ```bash
  curl -s -o /dev/null -w '%{http_code}\n' -H 'Referer: https://example.com/' '<link khung phát>'
  ```

  Đạt khi: ra `403`. Thử lại với `Referer: https://<domain>/` thì phải ra `200`.

### 6.5. Backup

Trên VPS, trong `/srv/own-space`. Nên làm sau 6.2 để database đã có dữ liệu.

- [x] `deploy/backup.sh`. Đạt khi: dòng cuối có `"event":"backup.done"`.
- [x] `deploy/restore-check.sh`. Đạt khi: dòng cuối là `Restore check passed`, không có `DIFFERENT`.
- [x] Đặt lịch 03:00 sáng giờ Việt Nam: chạy `crontab -e`, thêm dòng ở deploy.md mục 7, rồi xem lại bằng `crontab -l`.
- [x] Sáng hôm sau: `tail -3 backups/backup.log` phải có `backup.done` của đêm đó.

### 6.6. Giới hạn chi phí

- [x] **B2:** Caps & Alerts, đặt mức cho từng loại (b2-setup.md mục 9), rồi điền số đã chọn vào bảng ở đó. Email nhận cảnh báo phải là email hay đọc.
- [x] **Bunny:** tắt Auto-Recharge, giữ số dư nhỏ, và xem pull zone có mục **Limits** không (bunny-setup.md mục 9).

### 6.7. Kiểm tra tự động

- [x] Chạy từ máy cá nhân, trong Git Bash, ở thư mục code. Chỉ đọc, không đăng gì. Cần có sẵn một truyện có chương và một video đã đăng.

  ```bash
  read -rp "Email READER: " PROD_READER_EMAIL; read -rsp "Mat khau READER: " PROD_READER_PASSWORD; echo
  read -rp "Email ADMIN: " PROD_ADMIN_EMAIL; read -rsp "Mat khau ADMIN: " PROD_ADMIN_PASSWORD; echo
  export PROD_READER_EMAIL PROD_READER_PASSWORD PROD_ADMIN_EMAIL PROD_ADMIN_PASSWORD
  PROD_URL=https://<domain> pnpm e2e:prod
  ```

  READER là tài khoản bất kỳ chưa bị khoá hay xoá, ví dụ một tài khoản tạo riêng cho việc này trên trang People.

  Dán từng dòng `read` một và trả lời xong mới dán dòng tiếp theo. Đạt khi: mọi test đều qua.

### 6.8. Dọn dẹp

- [x] Đo lại mạng của VPS vào buổi tối (mục 4, bước 4), vì mạng quốc tế thường chậm hơn vào giờ đó.
- [ ] Cất `/srv/own-space/.env` vào trình quản lý mật khẩu, rồi xoá các file tạm trên VPS: `rm /root/providers.env /root/make-env.sh /root/setup-backup.py`
- [ ] Huỷ VPS cũ, sau khi đã xoá `.env` và `/root/providers.env` trên đó (nếu có).

### 6.9. Kết thúc Phase 6

- [x] Chạy `pnpm check`, rồi tick các mục Phase 6 trong `PLAN.md` theo kết quả thật.
- [ ] Push và merge nhánh `phase-6-launch` vào `main`, rồi `git pull` trên VPS. Nếu chỉ đổi tài liệu thì không cần build lại.

## 7. Các lệnh đã chạy và ý nghĩa

Đầu mỗi khối ghi rõ chạy ở đâu: **[Windows]** là cmd trên máy cá nhân, **[Mac]** là Terminal, **[VPS]** là sau khi đã SSH vào. Chữ trong `<...>` là chỗ phải thay.

### Ký hiệu hay gặp

| Ký hiệu | Nghĩa |
|---|---|
| `A \| B` | Đưa kết quả của A cho B xử lý tiếp |
| `A && B` | Chỉ chạy B khi A thành công |
| `A; B` | Chạy B dù A có lỗi |
| `> file` | Ghi vào file, **xoá nội dung cũ** |
| `>> file` | Ghi thêm vào cuối file, giữ nội dung cũ |
| `2>&1` | Gộp thông báo lỗi vào chung với kết quả |
| `cat > file <<'EOF' ... EOF` | Tạo file với nội dung nằm giữa hai chữ `EOF` |
| `$TEN` | Lấy giá trị của biến `TEN` |
| `$(lệnh)` | Thay bằng kết quả của lệnh đó |
| `\` ở cuối dòng | Lệnh còn tiếp ở dòng sau |

### 7.1. SSH key và đăng nhập

**[Windows]** Tạo key, rồi vào VPS:

```bat
ssh-keygen -t ed25519 -f C:\Users\<user>\.ssh\ownspace
ssh -i C:\Users\<user>\.ssh\ownspace root@<VPS IP>
```

| Tham số | Nghĩa |
|---|---|
| `-t ed25519` | Loại key |
| `-f <đường dẫn>` | Nơi lưu. Tạo ra 2 file: `ownspace` (bí mật, không đưa cho ai) và `ownspace.pub` (công khai, đưa lên VPS) |
| `-i <đường dẫn>` | Dùng key nào để đăng nhập |
| `root@<VPS IP>` | Tên người dùng và địa chỉ máy |

**[Mac]** Thêm public key của máy khác vào VPS, từ một máy đang vào được:

```bash
ssh root@<VPS IP> "printf '\n%s\n' '<nội dung file .pub>' >> ~/.ssh/authorized_keys; ssh-keygen -lf ~/.ssh/authorized_keys"
```

- `authorized_keys`: danh sách key được vào, mỗi dòng một key.
- `ssh-keygen -lf`: liệt kê (`-l`) các key trong file (`-f`).

**[VPS]** Tắt đăng nhập bằng mật khẩu. Chỉ làm khi đã vào được bằng key:

```bash
cat > /etc/ssh/sshd_config.d/00-hardening.conf <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
EOF
sshd -t && systemctl reload ssh
sshd -T | grep -E '^(passwordauthentication|permitrootlogin)'
```

| Phần | Nghĩa |
|---|---|
| `PasswordAuthentication no` | Không nhận mật khẩu |
| `KbdInteractiveAuthentication no` | Tắt luôn kiểu hỏi đáp, vì nó cũng có thể nhận mật khẩu |
| `PermitRootLogin prohibit-password` | `root` chỉ được vào bằng key |
| `sshd -t` | Kiểm tra cấu hình có lỗi không, chưa áp dụng |
| `systemctl reload ssh` | Nạp cấu hình mới, không ngắt phiên đang mở |
| `sshd -T` | In cấu hình đang có hiệu lực |

### 7.2. Firewall

**[VPS]**

```bash
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable
ufw status verbose
```

| Phần | Nghĩa |
|---|---|
| `default deny incoming` | Chặn mọi kết nối từ ngoài vào, trừ cổng được mở |
| `default allow outgoing` | Cho VPS kết nối ra ngoài |
| `22/tcp` | SSH |
| `80/tcp` | HTTP: để chuyển sang HTTPS và để lấy chứng chỉ |
| `443/tcp`, `443/udp` | HTTPS. Bản `udp` dùng cho HTTP/3 |
| `--force enable` | Bật firewall, không hỏi lại |

### 7.3. Swap và giờ hệ thống

**[VPS]** Chỉ tạo swap khi `swapon --show` không in ra gì. VPS hiện tại đã có sẵn nên không phải tạo:

```bash
swapon --show; free -h; df -h /; date
fallocate -l 4G /swapfile
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

| Phần | Nghĩa |
|---|---|
| `free -h`, `df -h /` | Xem RAM và ổ đĩa. `-h` là hiện đơn vị dễ đọc |
| `fallocate -l 4G` | Tạo file 4 GB |
| `chmod 600` | Chỉ chủ file được đọc và ghi |
| `mkswap`, `swapon` | Định dạng file thành swap, rồi bật |
| `/etc/fstab` | Tự bật lại swap sau khi khởi động máy |

### 7.4. Docker và code

**[VPS]** Cài từ kho chính thức của Docker:

```bash
apt update
apt install -y ca-certificates curl git
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
cat > /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "$VERSION_CODENAME")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
apt update
apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
docker compose version
git clone https://github.com/vdt040499/own_space.git /srv/own-space
```

| Phần | Nghĩa |
|---|---|
| `apt install -y` | Cài gói, tự trả lời "yes" |
| `install -m 0755 -d` | Tạo thư mục với quyền `0755` (ai cũng đọc được, chỉ chủ ghi được) |
| `curl -fsSL ... -o file` | Tải về file. `-f`: báo lỗi nếu máy chủ trả lỗi. `-s`: không hiện tiến trình. `-S`: vẫn hiện lỗi. `-L`: đi theo chuyển hướng |
| `docker.asc`, `Signed-By` | Chữ ký để `apt` biết gói đúng là của Docker |
| `Suites`, `Architectures` | Tên bản Ubuntu và loại CPU, tự lấy từ máy |
| `git clone <repo> <thư mục>` | Tải code về thư mục đó |

### 7.5. File `.env`

**[Windows]** Gửi 10 giá trị B2 và Bunny từ `.env` ở máy cá nhân lên VPS:

```bat
cd C:\Users\<user>\Documents\comic-video-site
findstr /B "B2_ BUNNY_" .env | ssh -i C:\Users\<user>\.ssh\ownspace root@<VPS IP> "umask 077; tr -d '\r' > /root/providers.env; grep -cE '^(B2|BUNNY)_' /root/providers.env"
```

| Phần | Nghĩa |
|---|---|
| `findstr /B "B2_ BUNNY_"` | Lấy các dòng **bắt đầu** (`/B`) bằng `B2_` hoặc `BUNNY_` |
| `umask 077` | File tạo ra chỉ chủ đọc được |
| `tr -d '\r'` | Bỏ ký tự xuống dòng kiểu Windows, nếu không giá trị sẽ bị sai |
| `grep -cE '<mẫu>'` | Đếm (`-c`) số dòng khớp mẫu. Phải ra `10` |

**[VPS]** Tạo `.env`. Script hỏi tên miền và 2 email, tự tạo mật khẩu database và `SESSION_SECRET`:

```bash
bash /srv/own-space/deploy/make-env.sh
```

Lần đầu chạy bằng một bản tạm của script này, sau đó mới đưa vào repo. Bản trong repo đã thử với dữ liệu giả.

**Các biến trong `.env`.** Cột "Build lại" cho biết đổi xong có phải `dc build app tools` không. Các biến còn lại chỉ cần `dc up -d`.

| Biến | Nghĩa | Bí mật | Build lại |
|---|---|---|---|
| `DOMAIN` | Tên miền, không có `https://`. Caddy dùng để lấy chứng chỉ | | |
| `ACME_EMAIL` | Email để Let's Encrypt liên hệ về chứng chỉ | | |
| `POSTGRES_USER`, `POSTGRES_DB` | Tên người dùng và tên database | | |
| `POSTGRES_PASSWORD` | Mật khẩu database. Chỉ có tác dụng lúc tạo database lần đầu, sửa sau đó không đổi được mật khẩu | có | |
| `DATABASE_URL` | Địa chỉ để app nối tới database, gồm cả mật khẩu trên. `db` là tên service trong Docker | có | |
| `SESSION_SECRET` | Khoá bảo vệ phiên đăng nhập | có | |
| `APP_ORIGIN` | Địa chỉ đầy đủ của web, có `https://` | | có |
| `CONTACT_EMAIL` | Email hiện trên trang điều khoản | | |
| `STORAGE_DRIVER`, `VIDEO_DRIVER` | Nơi lưu ảnh và video. Trên VPS phải là `b2` và `bunny` | | |
| `B2_ENDPOINT` | Địa chỉ máy chủ B2 | | có |
| `B2_REGION` | Vùng của B2 | | |
| `B2_KEY_ID`, `B2_APPLICATION_KEY` | Key của web để đọc và ghi ảnh | có | |
| `B2_PRIVATE_BUCKET`, `B2_PUBLIC_BUCKET` | Bucket ảnh gốc và bucket ảnh đã xử lý | | |
| `NEXT_PUBLIC_CDN_URL` | Địa chỉ xem ảnh, `https://img.<domain>` | | có |
| `BUNNY_LIBRARY_ID` | Mã thư viện video | | |
| `BUNNY_API_KEY` | Key để tạo và quản lý video | có | |
| `BUNNY_WEBHOOK_SECRET` | Để kiểm tra webhook đúng là của Bunny | có | |
| `BUNNY_TOKEN_KEY` | Để ký đường dẫn phát video, mỗi link hết hạn sau 6 giờ | có | |
| `VIDEO_RECHECK_SECONDS` | Bao lâu hỏi lại Bunny một lần. Trống là 60 giây | | |
| `B2_BACKUP_BUCKET` | Bucket chứa backup | | |
| `B2_BACKUP_KEY_ID`, `B2_BACKUP_APPLICATION_KEY` | Key riêng của bucket backup | có | |
| `APP_IMAGE_TAG` | Bản web đang chạy, đặt theo mã commit | | |

### 7.6. Bucket backup

**[VPS]** Chạy một lần. Script hỏi master key B2, tạo bucket và key riêng, rồi ghi vào `.env`:

```bash
python3 /srv/own-space/deploy/setup-backup-bucket.py
```

- **Master keyID và applicationKey:** khoá chủ của tài khoản B2, ở Backblaze, mục Application Keys. Giống tên đăng nhập và mật khẩu. `applicationKey` chỉ hiện một lần lúc tạo. Tạo master key mới thì master key cũ hết hiệu lực, web không bị ảnh hưởng.
- Bucket: private, mã hoá SSE-B2, file trong `db/` bị xoá sau 30 ngày.
- Key: chỉ có `writeFiles` và `readFiles`, không xoá được backup cũ.

Script này cũng từ bản tạm mà ra. Khác biệt duy nhất về kết quả là phần đầu của tên bucket.

### 7.7. Build và chạy web

**[VPS]**

```bash
cd /srv/own-space
dc() { docker compose -f docker-compose.prod.yml "$@"; }
dc config -q && echo CONFIG_OK
dc build app tools
dc up -d db && dc run --rm tools pnpm exec prisma migrate deploy && dc up -d
dc ps
curl -s https://<domain>/health
```

| Phần | Nghĩa |
|---|---|
| `dc() { ... "$@"; }` | Đặt tên ngắn cho lệnh dài. `"$@"` là mọi thứ gõ sau `dc` |
| `-f docker-compose.prod.yml` | Dùng file cấu hình của bản production |
| `config -q` | Kiểm tra cấu hình và `.env`, chỉ báo khi có lỗi |
| `build app tools` | Tạo image cho web (`app`) và cho các lệnh quản trị (`tools`) |
| `up -d` | Khởi động, chạy nền (`-d`) |
| `run --rm tools <lệnh>` | Chạy một lệnh trong container `tools`, xong thì xoá container (`--rm`) |
| `prisma migrate deploy` | Tạo hoặc cập nhật các bảng trong database |
| `ps` | Xem trạng thái. `healthy` là đang chạy tốt |

### 7.8. Tài khoản

**[VPS]** Lệnh này chỉ dùng cho tài khoản ADMIN. Chạy lại với cùng email để đổi mật khẩu, kể cả khi quên mật khẩu cũ:

```bash
dc run --rm tools pnpm user:upsert --role ADMIN --email <email> --name "<tên>" --allow-production
```

| Tham số | Nghĩa |
|---|---|
| `--role` | `ADMIN` được đăng và sửa. `READER` chỉ đọc |
| `--email` | Dùng để đăng nhập |
| `--name` | Tên của tài khoản |
| `--allow-production` | Xác nhận chạy trên web thật. Thiếu thì lệnh từ chối |

Mật khẩu lệnh hỏi là mật khẩu mới do mình đặt cho tài khoản đó, tối thiểu 12 ký tự.

**[Web]** Tài khoản của bạn bè tạo ở **Admin > People**, làm được trên điện thoại: thêm người, tạo mật khẩu mới, khoá, xoá. Web tự tạo mật khẩu và chỉ hiện một lần. Bấm **Copy login details** rồi gửi riêng cho người đó.

**Chuyển từ tài khoản chung sang tài khoản riêng** (làm một lần, khi deploy Phase 9):

1. Deploy như bình thường. Không ai bị đăng xuất. Lúc này mọi tài khoản READER đang có được đánh dấu là dùng chung (`Shared`), nên **không tạo tài khoản cho bạn bè trước lần deploy này**.
2. Vào People, thêm một tài khoản cho mỗi người và gửi thông tin đăng nhập.
3. Mỗi người đăng xuất rồi đăng nhập bằng tài khoản riêng, trên mọi thiết bị đang dùng. Lịch sử đọc trên thiết bị đó đi theo.
4. Khi tài khoản chung hiện `0 devices`, hoặc đến ngày mình chọn, xoá nó trên trang People.

### 7.9. CORS của B2

**[VPS]** Cho phép trình duyệt tải ảnh từ web lên bucket private. Dán cả khối:

```bash
(
cd /srv/own-space
B2_MASTER_KEY_ID=; B2_MASTER_KEY=
while [ -z "$B2_MASTER_KEY_ID" ]; do read -rp "Master keyID: " B2_MASTER_KEY_ID; done
while [ -z "$B2_MASTER_KEY" ]; do read -rsp "Master applicationKey: " B2_MASTER_KEY; echo; done
export B2_MASTER_KEY_ID B2_MASTER_KEY
docker compose -f docker-compose.prod.yml run --rm -e B2_MASTER_KEY_ID -e B2_MASTER_KEY tools pnpm tsx scripts/b2-set-cors.ts https://<domain>
)
```

| Phần | Nghĩa |
|---|---|
| `( ... )` | Chạy trong phiên con, nên master key tự mất khi xong |
| `read -r -p "..."` | Hỏi và lưu câu trả lời vào biến. `-s`: không hiện chữ đang gõ |
| `while [ -z "$X" ]` | Hỏi lại khi còn trống |
| `export`, `-e TEN` | Đưa biến vào container |
| `https://<domain>` cuối lệnh | Trang được phép tải lên. Lệnh **thay toàn bộ** danh sách cũ, nên phải ghi đủ mọi địa chỉ cần dùng |

### 7.10. Kiểm tra từ bên ngoài

**[Mac hoặc Git Bash trên Windows]**

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://<domain>/admin
curl -s --doh-url https://dns.google/dns-query https://img.<domain>/khong-co.webp
curl -s "https://dns.google/resolve?name=<domain>&type=NS"
```

| Tham số | Nghĩa |
|---|---|
| `-o /dev/null` | Bỏ nội dung trả về |
| `-w '%{http_code}\n'` | Chỉ in mã HTTP. `/admin` khi chưa đăng nhập phải là `307` (chuyển sang trang đăng nhập) |
| `--doh-url` | Hỏi DNS của Google, bỏ qua DNS cũ mà máy đang nhớ |
| `type=NS` | Hỏi nameserver. Có thể đổi thành `A` để xem IP |
| `-m 5` (trong script đo mạng) | Bỏ cuộc sau 5 giây |

Các mã hay gặp: `200` được, `307` hoặc `308` chuyển trang, `401` chưa xác thực, `403` bị từ chối, `404` không có, `000` không kết nối được.

### 7.11. Sao lưu, rồi cập nhật web lên bản mới

Từ 2026-12-28 web tự cập nhật (mục 7.14). Mục này dùng khi đã tắt deploy tự động, hoặc muốn tự chạy và xem từng bước.

Làm sau khi code mới đã nằm trong `main` trên GitHub và CI đạt.

**[Mac]** Quên IP của VPS thì xem lại lệnh SSH đã gõ, hoặc xem trang của server trên Vultr:

```bash
grep -o 'ssh .*root@.*' ~/.zsh_history | sort -u
ssh root@<VPS IP>
```

**[VPS]** Xem đang chạy bản nào, sao lưu, thử khôi phục và xem ổ đĩa. Các lệnh này không đổi gì trên web:

```bash
cd /srv/own-space
grep '^APP_IMAGE_TAG=' .env
deploy/backup.sh
deploy/restore-check.sh
df -h /
```

| Lệnh | Đạt khi |
|---|---|
| `grep '^APP_IMAGE_TAG=' .env` | In ra mã của bản đang chạy. **Ghi lại mã này**, cần nó để quay về bản cũ |
| `deploy/backup.sh` | Dòng cuối có `"event":"backup.done"` |
| `deploy/restore-check.sh` | Dòng cuối là `Restore check passed`, không có `DIFFERENT`. Chạy ngay sau khi sao lưu |
| `df -h /` | Cột `Avail` còn ít nhất vài GB, vì build cần chỗ trống. Script giữ 3 image mới nhất và xoá image cũ hơn |

**[VPS]** Cập nhật:

```bash
deploy/update.sh
```

- Script lấy `main` mới nhất, tự sao lưu nếu database có thay đổi, build, cập nhật database, chuyển sang bản mới rồi kiểm tra `/health`.
- Web cũ vẫn chạy trong lúc build. Build hoặc cập nhật database bị lỗi thì web cũ vẫn chạy tiếp.
- Đừng đóng Terminal khi đang chạy.
- Đạt khi: dòng cuối là `Done: the site runs <mã bản mới>`.
- Chỉ đổi tài liệu thì script báo `Nothing to update` và không build.

Sau đó mở web: đăng nhập, mở một truyện, một video và trang **Admin**.

### 7.12. Quay về bản cũ

**[VPS]** Dùng khi bản mới chạy nhưng có lỗi. Không cần build lại:

```bash
cd /srv/own-space
docker image ls own-space-app
sed -i 's/^APP_IMAGE_TAG=.*/APP_IMAGE_TAG=<mã bản cũ>/' .env
docker compose -f docker-compose.prod.yml up -d app
```

| Phần | Nghĩa |
|---|---|
| `docker image ls own-space-app` | Liệt kê các bản còn giữ (3 bản mới nhất). Cột `TAG` là mã của từng bản |
| `sed -i 's/A/B/' file` | Thay A bằng B ngay trong file |
| `up -d app` | Chạy lại app bằng bản ghi trong `.env` |

Database vẫn ở dạng mới. Nếu lần cập nhật chỉ **thêm** bảng hoặc cột thì thường không sao. Nếu nó xoá hay đổi thứ đang có, hoặc dữ liệu bị hỏng, phải khôi phục thêm database (mục 7.13).

### 7.13. Khôi phục database từ bản sao lưu

**[VPS]** Chỉ dùng khi mất hoặc hỏng dữ liệu. Mọi thứ thêm vào web **sau** bản sao lưu sẽ không còn hiện ra. Nếu cần cả bản web cũ, sửa `APP_IMAGE_TAG` trước (mục 7.12) nhưng chưa chạy `up -d app`, và ở cuối thay `dc start app` bằng `dc up -d app`.

Chạy từng lệnh, chỉ đi tiếp khi lệnh trước không báo lỗi:

```bash
cd /srv/own-space
dc() { docker compose -f docker-compose.prod.yml "$@"; }
ls -lt backups/*.dump | head
dc stop app
dc exec -T db sh -c 'createdb -U "$POSTGRES_USER" restored'
dc exec -T db sh -c 'pg_restore --exit-on-error --no-owner -U "$POSTGRES_USER" -d restored' < backups/<file>.dump
dc exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres -c "ALTER DATABASE \"$POSTGRES_DB\" RENAME TO before_restore" -c "ALTER DATABASE restored RENAME TO \"$POSTGRES_DB\""'
dc start app
```

| Phần | Nghĩa |
|---|---|
| `dc stop app` | Dừng web, để không ai ghi vào database lúc đang đổi |
| `createdb ... restored` | Tạo một database trống tên `restored` |
| `pg_restore ... < file` | Đưa bản sao lưu vào database đó. `--exit-on-error`: dừng ngay khi có lỗi |
| `ALTER DATABASE ... RENAME` | Đổi tên hai database cho nhau. Dữ liệu cũ vẫn còn, tên là `before_restore` |

Không khôi phục đè lên database đang dùng: các bảng mới còn sót lại sẽ làm lần cập nhật sau bị lỗi.

### 7.14. Deploy tự động từ GitHub

Đã bật ngày 2026-12-28. Từ đó, **push hay merge vào `main` là web thật tự cập nhật**, từ máy nào cũng vậy. Bản tiếng Anh ở deploy.md mục 8.

```text
push vào main → check, db, docker đều xanh → job deploy gửi mã commit qua SSH
→ VPS chạy deploy/remote-update.sh → deploy/update.sh cập nhật web
```

**Bước 1. [VPS]** Đưa script mới lên bằng tay một lần, sau khi đã merge vào `main`:

```bash
cd /srv/own-space
deploy/update.sh
deploy/remote-update.sh
```

Lệnh cuối phải ra `REFUSED: send one full commit hash`, vì chưa nhận được mã commit nào.

**Bước 2. [Windows]** Tạo key chỉ dùng cho GitHub, rồi in phần public:

```bat
ssh-keygen -t ed25519 -N "" -C github-deploy -f C:\Users\<user>\.ssh\github-deploy
type C:\Users\<user>\.ssh\github-deploy.pub
```

| Tham số | Nghĩa |
|---|---|
| `-N ""` | Không đặt mật khẩu cho key, vì GitHub không tự gõ được |
| `-C github-deploy` | Ghi chú ở cuối key, để sau này biết key này của ai |

Fingerprint và hình vẽ hiện ra lúc tạo key không cần dùng. Cái cần copy là dòng `ssh-ed25519 AAAA... github-deploy` của lệnh `type`.

**Bước 3. [VPS]** Thêm key kèm phần giới hạn. Giữ cửa sổ này mở cho đến khi thử xong ở bước 4:

```bash
cp /root/.ssh/authorized_keys /root/.ssh/authorized_keys.bak
printf '\n%s\n' 'restrict,command="/srv/own-space/deploy/remote-update.sh" <nội dung file .pub>' >> /root/.ssh/authorized_keys
tail -n 1 /root/.ssh/authorized_keys
```

| Phần | Nghĩa |
|---|---|
| `command="..."` | Key này chỉ chạy được đúng script đó, dù bên gọi gửi lệnh gì. **Thiếu phần này thì key mở được toàn bộ VPS** |
| `restrict` | Tắt thêm terminal và chuyển tiếp cổng |
| `>>` | Ghi thêm. Dùng `>` sẽ xoá các key đang có |

**Bước 4. [Windows]** Thử key. Cả hai lệnh phải ra `REFUSED: send one full commit hash`:

```bat
ssh -i C:\Users\<user>\.ssh\github-deploy -o IdentitiesOnly=yes root@<VPS IP>
ssh -i C:\Users\<user>\.ssh\github-deploy -o IdentitiesOnly=yes root@<VPS IP> id
```

Dòng `PTY allocation request failed` là bình thường. Nếu mở được shell hoặc in ra `uid=0(root)` thì key chưa bị khoá: xem lại bước 3.

**Bước 5. [GitHub]** Settings, Environments, tạo environment `production`. Ở **Deployment branches and tags** chọn **Selected branches and tags** và thêm `main`. Rồi thêm 3 mục vào **Environment secrets** (không phải variables, vì variables không được che trong log):

| Secret | Giá trị |
|---|---|
| `DEPLOY_HOST` | IP của VPS |
| `DEPLOY_KNOWN_HOSTS` | Dòng in ra khi chạy trên VPS: `echo "<VPS IP> $(cut -d ' ' -f 1,2 /etc/ssh/ssh_host_ed25519_key.pub)"` |
| `DEPLOY_SSH_KEY` | Cả file key bí mật. Copy trên Windows: `clip < C:\Users\<user>\.ssh\github-deploy` |

**Bước 6. [GitHub]** Settings, Secrets and variables, Actions, Variables: thêm **repository variable** `AUTO_DEPLOY` có giá trị `on`. Đặt trong environment thì job `deploy` không thấy.

**Bước 7. [GitHub]** Actions, mở lần chạy CI mới nhất của `main`, **Re-run all jobs**, rồi xem dòng cuối của job `deploy`. Lần đầu ra `OK: 7794a31 unchanged`: kết nối đúng, và VPS đã có sẵn commit đó.

**Bước 8. [Windows]** Khi đã chạy được thì xoá key khỏi máy, vì GitHub đã giữ. Không xoá nhầm key `ownspace`:

```bat
del C:\Users\<user>\.ssh\github-deploy C:\Users\<user>\.ssh\github-deploy.pub
echo. | clip
```

**Đọc kết quả của job `deploy`:**

| Dòng cuối | Nghĩa |
|---|---|
| `OK: ... deployed` | Web đang chạy bản mới |
| `OK: ... unchanged` | Chỉ đổi tài liệu, CI hoặc script trong `deploy/`, hoặc web đã chạy bản này. Web không khởi động lại |
| `OK: ... skipped` | VPS đã có commit mới hơn |
| `FAILED: ...` | Cập nhật lỗi. Đọc log trên VPS, xem ngay bên dưới |
| `Permission denied (publickey)`, `error in libcrypto` | `DEPLOY_SSH_KEY` sai hoặc bị thiếu dòng |
| `Host key verification failed` | `DEPLOY_KNOWN_HOSTS` sai, hoặc VPS đã được cài lại |
| Job hiện **Skipped** | `AUTO_DEPLOY` không phải `on`, không phải nhánh `main`, hoặc một job CI bị lỗi |

**[VPS]** Log đầy đủ chỉ nằm trên VPS, vì log trên GitHub ai cũng đọc được:

```bash
ls -t /var/log/own-space/*.log | head -1 | xargs cat
```

**Khi dùng cần nhớ:**

- Đừng merge lúc đang xử lý chương truyện: app khởi động lại, chương đó thành `FAILED` và phải bấm **Retry**.
- Quay về bản cũ (mục 7.12) xong thì revert cả commit lỗi trên `main`, nếu không lần push sau sẽ đưa nó lên lại.
- Tạm dừng: đổi `AUTO_DEPLOY` thành `off`. Cập nhật bằng tay (mục 7.11) vẫn dùng được.
- Key bị lộ: xoá dòng `github-deploy` trong `authorized_keys` trên VPS, rồi làm lại từ bước 2.
