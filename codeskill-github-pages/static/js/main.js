/* ==========================================================================
   Codeskill Python LMS — Shared Client Application (static/js/main.js)
   Hợp nhất tính năng từ file demo & file web, tập trung Lập trình Python cơ bản,
   tạm bỏ màn hình bắt buộc đăng nhập ở chế độ demo.
   ========================================================================== */
(function () {
  'use strict';

  /* =========================================================
     1. Helpers & Bảo mật Output (esc + CSRF)
     ========================================================= */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function loadLS(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function saveLS(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignore */ }
  }

  function getCookie(name) {
    var parts = document.cookie ? document.cookie.split('; ') : [];
    for (var i = 0; i < parts.length; i++) {
      var idx = parts[i].indexOf('=');
      if (idx === -1) continue;
      if (parts[i].slice(0, idx) === name) {
        try { return decodeURIComponent(parts[i].slice(idx + 1)); } catch (e) { return parts[i].slice(idx + 1); }
      }
    }
    return '';
  }

  var cachedCsrf = '';
  function ensureCsrfToken() {
    var fromCookie = getCookie('csrf_token');
    if (fromCookie) {
      cachedCsrf = fromCookie;
      return Promise.resolve(fromCookie);
    }
    if (cachedCsrf) return Promise.resolve(cachedCsrf);
    return fetch('/api/auth/csrf', { credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        cachedCsrf = d.csrfToken || getCookie('csrf_token') || '';
        return cachedCsrf;
      })
      .catch(function () { return ''; });
  }

  function apiFetch(path, options) {
    options = options || {};
    var method = (options.method || 'GET').toUpperCase();
    var needsCsrf = method !== 'GET' && method !== 'HEAD';

    var prep = needsCsrf ? ensureCsrfToken() : Promise.resolve('');
    return prep.then(function (csrfToken) {
      var headers = { 'Content-Type': 'application/json' };
      if (needsCsrf && csrfToken) headers['X-CSRF-Token'] = csrfToken;

      return fetch(path, {
        method: method,
        credentials: 'same-origin',
        headers: headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) {
            var err = new Error(data.message || ('Lỗi ' + res.status));
            err.status = res.status;
            throw err;
          }
          return data;
        });
      });
    });
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 3400);
  }

  /* Hộp thoại xác nhận dùng chung: bắt buộc xác nhận lần nữa trước mọi thao tác thêm/sửa/xóa. */
  function confirmDialog(options) {
    options = options || {};
    var rows = options.rows || [];
    return new Promise(function (resolve) {
      var wrap = document.createElement('div');
      wrap.className = 'modal';
      wrap.innerHTML =
        '<div class="modal-backdrop" data-confirm-cancel></div>' +
        '<div class="modal-card confirm-card" role="dialog" aria-modal="true" aria-labelledby="confirmDialogTitle">' +
          '<div class="kicker">Bảng xác nhận thao tác</div>' +
          '<h2 id="confirmDialogTitle">' + esc(options.title || 'Bạn chắc chắn muốn thực hiện thao tác này?') + '</h2>' +
          (options.message ? '<p class="small muted" style="margin:8px 0 0">' + esc(options.message) + '</p>' : '') +
          (rows.length
            ? '<table class="confirm-table" style="margin-top:14px"><tbody>' +
                rows.map(function (row) {
                  return '<tr><th>' + esc(row[0]) + '</th><td>' + esc(row[1]) + '</td></tr>';
                }).join('') +
              '</tbody></table>'
            : '') +
          '<div class="btn-row" style="justify-content:flex-end;margin-top:18px">' +
            '<button type="button" class="btn btn-ghost" data-confirm-cancel>Hủy</button>' +
            '<button type="button" class="btn ' + (options.danger ? 'btn-danger' : 'btn-primary') + '" data-confirm-ok>' + esc(options.confirmText || 'Xác nhận') + '</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(wrap);

      var okBtn = $('[data-confirm-ok]', wrap);
      if (okBtn) okBtn.focus();

      function close(result) {
        document.removeEventListener('keydown', onKey);
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
        resolve(result);
      }
      function onKey(e) { if (e.key === 'Escape') close(false); }
      document.addEventListener('keydown', onKey);
      $$('[data-confirm-cancel]', wrap).forEach(function (el) {
        el.addEventListener('click', function () { close(false); });
      });
      okBtn.addEventListener('click', function () { close(true); });
    });
  }

  function relativeTime(iso) {
    if (!iso) return 'vừa xong';
    var time = new Date(iso).getTime();
    if (!time) return String(iso);
    var mins = Math.floor(Math.max(0, Date.now() - time) / 60000);
    if (mins < 1) return 'vừa xong';
    if (mins < 60) return mins + ' phút trước';
    var hrs = Math.floor(mins / 60);
    if (hrs < 24) return hrs + ' giờ trước';
    return Math.floor(hrs / 24) + ' ngày trước';
  }

  function initials(name) {
    var parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    var a = parts[0].charAt(0);
    var b = parts.length > 1 ? parts[parts.length - 1].charAt(0) : '';
    return (a + b).toUpperCase();
  }

  /* =========================================================
     2. Dữ liệu mặc định — Lập trình Python cơ bản
     ========================================================= */
  var DEFAULT_DB = {
    siteConfig: {
      badge: 'Python Cơ Bản · Học & Chấm bài tự động',
      heroTitle: 'Làm chủ Tư duy Lập trình Python ngay trên Trình duyệt',
      heroSubtitle: 'Nền tảng LMS chuyên biệt cho môn Nhập môn Lập trình Python: Bài giảng tương tác, giải thích từng dòng, IDE chuẩn VS Code và Chấm bài tự động.',
      announcement: '📢 Tuần 6: Mở bài tập thực hành Vòng lặp & Danh sách (List) Python. Hạn nộp: 23:59 Chủ Nhật.',
      featuredTitle: 'Khoá học & Chuyên đề nổi bật',
      featured: ['py-basic', 'py-loop', 'py-list'],
      sections: [
        { key: 'banner', label: 'Banner chính', on: true },
        { key: 'featured', label: 'Chuyên đề nổi bật', on: true },
        { key: 'stats', label: 'Con số ấn tượng', on: true },
        { key: 'cta', label: 'Kêu gọi thực hành', on: true }
      ]
    },
    systemConfig: {
      primaryLanguage: 'python',
      allowedLanguages: ['python'],
      topics: ['Biến & Kiểu dữ liệu', 'Câu lệnh điều kiện', 'Vòng lặp for / while', 'Hàm (def)', 'Danh sách (List) & Chuỗi'],
      difficulties: ['Dễ', 'Trung bình', 'Khó'],
      pythonTimeoutMs: 1000,
      allowGuestPreview: true
    },
    users: [
      { id: 'sv01', fullName: 'Nguyễn Minh Khoa', email: 'khoa.nm24@sv.edu.vn', majorClass: 'CNTT-K48A', role: 'student', status: 'active', streak: 12, xp: 1450, progress: 83, doneCount: 5, totalCount: 6, lastActive: 'Đang học' },
      { id: 'sv02', fullName: 'Lê Thu Hà', email: 'ha.lt24@sv.edu.vn', majorClass: 'CNTT-K48B', role: 'student', status: 'active', streak: 8, xp: 1120, progress: 67, doneCount: 4, totalCount: 6, lastActive: '15 phút trước' },
      { id: 'sv03', fullName: 'Trần Bảo Long', email: 'long.tb24@sv.edu.vn', majorClass: 'CNTT-K48A', role: 'student', status: 'risk', streak: 2, xp: 420, progress: 33, doneCount: 2, totalCount: 6, lastActive: '2 ngày trước' },
      { id: 'sv04', fullName: 'Phạm Gia Hân', email: 'han.pg24@sv.edu.vn', majorClass: 'CNTT-K48C', role: 'student', status: 'idle', streak: 0, xp: 260, progress: 17, doneCount: 1, totalCount: 6, lastActive: '5 ngày trước' },
      { id: 'gv01', fullName: 'TS. Trần Minh Khoa', email: 'khoa.tm@gv.edu.vn', department: 'Bộ môn Kỹ thuật Phần mềm', role: 'teacher', status: 'active' },
      { id: 'gv02', fullName: 'ThS. Nguyễn Lan Anh', email: 'anh.nl@gv.edu.vn', department: 'Bộ môn Khoa học Máy tính', role: 'teacher', status: 'pending' },
      { id: 'ad01', fullName: 'Quản trị Hệ thống', email: 'admin@codeskill.local', role: 'admin', status: 'active' }
    ],
    lessons: [
      {
        id: 'les-1',
        chapter: 'Chương 1 · Làm quen Python',
        title: 'Bài 1 · Biến, kiểu dữ liệu & print()',
        topic: 'Biến & Kiểu dữ liệu',
        theme: 'standard',
        isPublic: true,
        duration: '20 phút',
        complexity: 'O(1) thời gian · O(1) bộ nhớ',
        tips: 'Đặt tên biến theo kiểu snake_case (ví dụ: diem_tb) và dùng f-string f"{x}" để in kết quả rõ ràng.',
        summary: 'Làm quen cú pháp Python không cần dấu chấm phẩy, kiểu int/float/str/bool và lệnh print().',
        theory: 'Trong Python, bạn không cần khai báo kiểu dữ liệu trước khi tạo biến. Thụt lề (4 dấu cách) thay cho cặp ngoặc nhọn { } để xác định khối lệnh.',
        exampleCode: 'ten = "Minh Khoa"\ndiem_toan = 8.5\ndiem_tin = 9.0\ntb = (diem_toan + diem_tin) / 2\nprint(f"{ten} dat diem TB: {tb}")',
        exampleOutput: 'Minh Khoa dat diem TB: 8.75',
        lineByLine: [
          { line: 1, code: 'ten = "Minh Khoa"', explain: 'Tạo biến chuỗi (str) lưu tên sinh viên.', state: 'ten = "Minh Khoa"' },
          { line: 2, code: 'diem_toan = 8.5', explain: 'Tạo biến số thực (float) lưu điểm Toán.', state: 'diem_toan = 8.5' },
          { line: 3, code: 'diem_tin = 9.0', explain: 'Tạo biến số thực lưu điểm Tin.', state: 'diem_tin = 9.0' },
          { line: 4, code: 'tb = (diem_toan + diem_tin) / 2', explain: 'Tính trung bình cộng bằng phép chia /.', state: 'tb = 8.75' },
          { line: 5, code: 'print(f"{ten} dat diem TB: {tb}")', explain: 'Dùng f-string để chèn biến trực tiếp vào chuỗi khi in.', state: 'Output: 8.75' }
        ],
        quiz: {
          question: 'Phép chia lấy phần nguyên trong Python dùng toán tử nào?',
          options: ['/', '//', '%', '**'],
          answerIndex: 1
        }
      },
      {
        id: 'les-2',
        chapter: 'Chương 2 · Rẽ nhánh & Vòng lặp',
        title: 'Bài 2 · Điều kiện if / elif / else',
        topic: 'Câu lệnh điều kiện',
        theme: 'standard',
        isPublic: true,
        duration: '25 phút',
        complexity: 'O(1) thời gian · O(1) bộ nhớ',
        tips: 'Luôn kiểm tra thứ tự các nhánh elif từ điều kiện hẹp đến rộng và thụt lề thống nhất 4 khoảng trắng.',
        summary: 'Cho chương trình Python biết rẽ nhánh dựa trên biểu thức logic True / False.',
        theory: 'Python dùng if, elif, else kết hợp toán tử so sánh (==, !=, >, <) và toán tử logic (and, or, not).',
        exampleCode: 'n = 14\nif n % 2 == 0:\n    print("So chan")\nelse:\n    print("So le")',
        exampleOutput: 'So chan',
        lineByLine: [
          { line: 1, code: 'n = 14', explain: 'Gán giá trị 14 cho biến n.', state: 'n = 14' },
          { line: 2, code: 'if n % 2 == 0:', explain: 'Kiểm tra số dư n chia 2 có bằng 0 hay không.', state: '14 % 2 == 0 -> True' },
          { line: 3, code: '    print("So chan")', explain: 'Khối lệnh thụt lề chạy khi điều kiện đúng.', state: 'Output: So chan' }
        ],
        quiz: {
          question: 'Giá trị đúng/sai trong Python được viết như thế nào?',
          options: ['true / false', 'True / False', 'TRUE / FALSE', '1 / 0'],
          answerIndex: 1
        }
      },
      {
        id: 'les-3',
        chapter: 'Chương 2 · Rẽ nhánh & Vòng lặp',
        title: 'Bài 3 · Vòng lặp for, range() & Tư duy tích lũy',
        topic: 'Vòng lặp for / while',
        theme: 'rpg',
        isPublic: true,
        duration: '25 phút',
        complexity: 'O(n) thời gian · O(1) bộ nhớ phụ',
        tips: 'Dùng range(2, n + 1, 2) để nhảy bước 2 qua các số chẵn giúp giảm một nửa số lần lặp và tránh nhánh if thừa.',
        summary: 'Sử dụng vòng lặp for trong Python để duyệt từng phần tử và tính tổng tích lũy.',
        theory: 'Vòng lặp for...in trong Python đọc rất tự nhiên: duyệt qua từng phần tử của danh sách hoặc dãy range(start, stop, step). Biến tích lũy được khởi tạo trước vòng lặp.',
        exampleCode: 'def tong_chan(danh_sach):\n    tong = 0\n    for so in danh_sach:\n        if so % 2 == 0:\n            tong += so\n    return tong\n\nprint(tong_chan([1, 2, 3, 4, 5, 6]))',
        exampleOutput: '12',
        lineByLine: [
          { line: 1, code: 'def tong_chan(danh_sach):', explain: 'Định nghĩa hàm tong_chan nhận vào danh sách số.', state: 'danh_sach = [1..6]' },
          { line: 2, code: '    tong = 0', explain: 'Khởi tạo biến tích lũy tong = 0 trước vòng lặp.', state: 'tong = 0' },
          { line: 3, code: '    for so in danh_sach:', explain: 'Duyệt lần lượt từng phần tử so trong danh_sach.', state: 'so = 1, 2, ..., 6' },
          { line: 4, code: '        if so % 2 == 0:', explain: 'Kiểm tra phần tử hiện tại có chia hết cho 2.', state: 'so % 2 == 0' },
          { line: 5, code: '            tong += so', explain: 'Cộng dồn số chẵn vào biến tong.', state: 'tong = 2 -> 6 -> 12' },
          { line: 6, code: '    return tong', explain: 'Trả kết quả tổng cuối cùng ra ngoài hàm.', state: 'Return: 12' }
        ],
        quiz: {
          question: 'Hàm range(1, 5) sinh ra dãy số nào trong Python?',
          options: ['1, 2, 3, 4', '1, 2, 3, 4, 5', '0, 1, 2, 3, 4', '1, 3, 5'],
          answerIndex: 0
        }
      },
      {
        id: 'les-4',
        chapter: 'Chương 3 · Hàm & Danh sách',
        title: 'Bài 4 · Hàm (def) & Danh sách (List)',
        topic: 'Hàm (def)',
        theme: 'standard',
        isPublic: false,
        duration: '30 phút',
        complexity: 'O(n log n) nếu dùng sorted()',
        tips: 'Không quên kiểm tra danh sách rỗng len(nums) == 0 trước khi truy cập phần tử nums[0].',
        summary: 'Đóng gói logic thành hàm tái sử dụng và xử lý List với append(), len(), sorted().',
        theory: 'Hàm giúp chia nhỏ bài toán lớn thành các khối độc lập. List là cấu trúc dữ liệu linh hoạt nhất trong Python cơ bản.',
        exampleCode: 'def tinh_giai_thua(n):\n    kq = 1\n    for i in range(1, n + 1):\n        kq *= i\n    return kq\n\nprint(tinh_giai_thua(5))',
        exampleOutput: '120',
        lineByLine: [
          { line: 1, code: 'def tinh_giai_thua(n):', explain: 'Khai báo hàm nhận tham số nguyên n.', state: 'n = 5' },
          { line: 2, code: '    kq = 1', explain: 'Khởi tạo kết quả bằng 1 (phần tử trung hòa phép nhân).', state: 'kq = 1' },
          { line: 3, code: '    for i in range(1, n + 1):', explain: 'Duyệt i từ 1 đến n.', state: 'i = 1..5' },
          { line: 4, code: '        kq *= i', explain: 'Nhân dồn i vào kq.', state: 'kq = 120' },
          { line: 5, code: '    return kq', explain: 'Trả về kết quả 120.', state: 'Return: 120' }
        ],
        quiz: {
          question: 'Chỉ số phần tử đầu tiên của một List trong Python là bao nhiêu?',
          options: ['0', '1', '-1', 'Tùy ý'],
          answerIndex: 0
        }
      }
    ],
    assignments: [
      {
        id: 'py1',
        title: 'Tính tổng các số chẵn từ 1 đến N',
        topic: 'Vòng lặp for / while',
        difficulty: 'Dễ',
        language: 'python',
        fnName: 'solve',
        isPublic: true,
        struggleRate: 18,
        statement: 'Viết hàm solve(n) nhận vào số nguyên dương n và trả về tổng tất cả các số nguyên dương chẵn nhỏ hơn hoặc bằng n.',
        sampleIo: 'solve(10) -> 30',
        starterCode: 'def solve(n):\n    total = 0\n    for i in range(2, n + 1, 2):\n        total += i\n    return total\n\nprint(solve(10))',
        testCases: [
          { name: 'n = 10', args: [10], input: 'n = 10', expected: 30, visible: true },
          { name: 'n = 5', args: [5], input: 'n = 5', expected: 6, visible: true },
          { name: 'n = 1', args: [1], input: 'n = 1', expected: 0, visible: true },
          { name: 'Trường hợp biên n = 100', args: [100], input: 'n = 100', expected: 2550, visible: false }
        ]
      },
      {
        id: 'py2',
        title: 'Tổng các số chẵn trong danh sách',
        topic: 'Danh sách (List) & Chuỗi',
        difficulty: 'Dễ',
        language: 'python',
        fnName: 'sum_even',
        isPublic: true,
        struggleRate: 28,
        statement: 'Viết hàm sum_even(nums) nhận vào một danh sách (list) số nguyên và trả về tổng các số chẵn. Nếu không có số chẵn nào, trả về 0.',
        sampleIo: 'sum_even([1, 2, 3, 4, 5]) -> 6',
        starterCode: 'def sum_even(nums):\n    tong = 0\n    for so in nums:\n        if so % 2 == 0:\n            tong += so\n    return tong\n\nprint(sum_even([1, 2, 3, 4, 5]))',
        testCases: [
          { name: 'Danh sách cơ bản', args: [[1, 2, 3, 4, 5]], input: '[1, 2, 3, 4, 5]', expected: 6, visible: true },
          { name: 'Danh sách rỗng', args: [[]], input: '[]', expected: 0, visible: true },
          { name: 'Có số âm', args: [[-2, 7, 8, 10]], input: '[-2, 7, 8, 10]', expected: 16, visible: true },
          { name: 'Trường hợp biên', args: [[0, -4, 5]], input: '[0, -4, 5]', expected: -4, visible: false }
        ]
      },
      {
        id: 'py3',
        title: 'Kiểm tra số nguyên tố (Python)',
        topic: 'Hàm (def)',
        difficulty: 'Trung bình',
        language: 'python',
        fnName: 'is_prime',
        isPublic: true,
        struggleRate: 46,
        statement: 'Viết hàm is_prime(n) trả về True nếu n là số nguyên tố, ngược lại trả về False.',
        sampleIo: 'is_prime(17) -> True',
        starterCode: 'def is_prime(n):\n    if n < 2:\n        return False\n    i = 2\n    while i * i <= n:\n        if n % i == 0:\n            return False\n        i += 1\n    return True\n\nprint(is_prime(17))',
        testCases: [
          { name: 'Số nguyên tố 17', args: [17], input: 'n = 17', expected: true, visible: true },
          { name: 'n = 1', args: [1], input: 'n = 1', expected: false, visible: true },
          { name: 'Hợp số 9', args: [9], input: 'n = 9', expected: false, visible: true },
          { name: 'Số chẵn nguyên tố 2', args: [2], input: 'n = 2', expected: true, visible: false }
        ]
      },
      {
        id: 'py4',
        title: 'Tìm phần tử lớn thứ hai trong List',
        topic: 'Danh sách (List) & Chuỗi',
        difficulty: 'Khó',
        language: 'python',
        fnName: 'second_max',
        isPublic: false,
        struggleRate: 64,
        statement: 'Cho danh sách số nguyên nums. Viết hàm second_max(nums) trả về giá trị lớn thứ hai khác giá trị lớn nhất; nếu không tồn tại trả về -1.',
        sampleIo: 'second_max([5, 9, 2, 9, 7]) -> 7',
        starterCode: 'def second_max(nums):\n    unique = sorted(set(nums), reverse=True)\n    if len(unique) < 2:\n        return -1\n    return unique[1]\n\nprint(second_max([5, 9, 2, 9, 7]))',
        testCases: [
          { name: 'Danh sách có trùng', args: [[5, 9, 2, 9, 7]], input: '[5, 9, 2, 9, 7]', expected: 7, visible: true },
          { name: 'Tất cả bằng nhau', args: [[3, 3, 3]], input: '[3, 3, 3]', expected: -1, visible: true },
          { name: 'Một phần tử', args: [[10]], input: '[10]', expected: -1, visible: false }
        ]
      },
      {
        id: 'py5',
        title: 'Đếm số nguyên âm trong danh sách',
        topic: 'Danh sách (List) & Chuỗi',
        difficulty: 'Dễ',
        language: 'python',
        fnName: 'count_negative',
        isPublic: true,
        struggleRate: 22,
        statement: 'Viết hàm count_negative(nums) nhận vào danh sách số nguyên và trả về số lượng phần tử nhỏ hơn 0.',
        sampleIo: 'count_negative([-2, 7, 8, -10]) -> 2',
        starterCode: 'def count_negative(nums):\n    dem = 0\n    for so in nums:\n        if so < 0:\n            dem += 1\n    return dem\n\nprint(count_negative([-2, 7, 8, -10]))',
        testCases: [
          { name: 'Danh sách cơ bản', args: [[-2, 7, 8, -10]], input: '[-2, 7, 8, -10]', expected: 2, visible: true },
          { name: 'Không có số âm', args: [[1, 2, 3]], input: '[1, 2, 3]', expected: 0, visible: true },
          { name: 'Danh sách rỗng', args: [[]], input: '[]', expected: 0, visible: false }
        ]
      }
    ],
    submissions: [
      {
        id: 101,
        studentName: 'Nguyễn Minh Khoa',
        studentEmail: 'khoa.nm24@sv.edu.vn',
        problemId: 'py1',
        assignmentTitle: 'Tính tổng các số chẵn từ 1 đến N',
        language: 'python',
        score: 100,
        passed: 4,
        total: 4,
        status: 'graded',
        pasteAlert: false,
        createdAt: new Date(Date.now() - 10 * 60000).toISOString(),
        code: 'def solve(n):\n    return sum(range(2, n + 1, 2))',
        results: [
          { name: 'n = 10', passed: true, input: 'n = 10', expected: '30', got: '30', visible: true },
          { name: 'n = 5', passed: true, input: 'n = 5', expected: '6', got: '6', visible: true },
          { name: 'n = 1', passed: true, input: 'n = 1', expected: '0', got: '0', visible: true },
          { name: 'Test ẩn 4', passed: true, visible: false }
        ],
        feedback: [{ id: 1, teacherName: 'TS. Trần Minh Khoa', comment: 'Cách dùng range bước nhảy 2 rất gọn và tối ưu O(n).', createdAt: new Date(Date.now() - 6 * 60000).toISOString() }]
      },
      {
        id: 102,
        studentName: 'Lê Thu Hà',
        studentEmail: 'ha.lt24@sv.edu.vn',
        problemId: 'py3',
        assignmentTitle: 'Kiểm tra số nguyên tố (Python)',
        language: 'python',
        score: 50,
        passed: 2,
        total: 4,
        status: 'graded',
        pasteAlert: false,
        createdAt: new Date(Date.now() - 35 * 60000).toISOString(),
        code: 'def is_prime(n):\n    for i in range(2, n):\n        if n % i == 0:\n            return False\n    return True',
        results: [
          { name: 'Số nguyên tố 17', passed: true, input: 'n = 17', expected: 'true', got: 'true', visible: true },
          { name: 'n = 1', passed: false, input: 'n = 1', expected: 'false', got: 'true', visible: true },
          { name: 'Hợp số 9', passed: true, input: 'n = 9', expected: 'false', got: 'false', visible: true },
          { name: 'Test ẩn 4', passed: false, visible: false }
        ],
        feedback: []
      },
      {
        id: 103,
        studentName: 'Trần Bảo Long',
        studentEmail: 'long.tb24@sv.edu.vn',
        problemId: 'py2',
        assignmentTitle: 'Tổng các số chẵn trong danh sách',
        language: 'python',
        score: 75,
        passed: 3,
        total: 4,
        status: 'graded',
        pasteAlert: false,
        createdAt: new Date(Date.now() - 80 * 60000).toISOString(),
        code: 'def sum_even(nums):\n    return sum(n for n in nums if n % 2 == 0)',
        results: [
          { name: 'Danh sách cơ bản', passed: true, input: '[1, 2, 3, 4, 5]', expected: '6', got: '6', visible: true },
          { name: 'Danh sách rỗng', passed: true, input: '[]', expected: '0', got: '0', visible: true },
          { name: 'Có số âm', passed: true, input: '[-2, 7, 8, 10]', expected: '16', got: '16', visible: true },
          { name: 'Test ẩn 4', passed: false, visible: false }
        ],
        feedback: []
      }
    ],
    questions: [
      {
        id: 'q-1',
        author: 'Nguyễn Minh Khoa',
        lesson: 'Bài 3 · Vòng lặp for, range() & Tư duy tích lũy',
        text: 'Thưa thầy, khi nào trong Python nên dùng vòng lặp while thay cho for ạ?',
        reply: 'Khi chưa biết trước số lần lặp (ví dụ lặp đến khi người dùng nhập 0), em nên dùng while; còn duyệt list hoặc dãy số xác định thì dùng for.'
      }
    ],
    topicFeedback: [
      { id: 1, topicName: 'Xử lý chuỗi & Slicing trong Python', description: 'Mong muốn có thêm bài tập tách từ, chuẩn hóa họ tên tiếng Việt.', authorName: 'Nguyễn Minh Khoa', status: 'planned', createdAt: new Date(Date.now() - 86400000).toISOString() },
      { id: 2, topicName: 'Từ điển (Dictionary) đếm tần suất', description: 'Thêm ví dụ ứng dụng dict đếm số lần xuất hiện của từ.', authorName: 'Lê Thu Hà', status: 'pending', createdAt: new Date(Date.now() - 3600000 * 5).toISOString() }
    ],
    schedules: [
      { id: 'sch-1', title: 'Thực hành Lab 03: Vòng lặp & List Python', date: 'Thứ 4, 14:00 - 16:30', room: 'Phòng máy B204 / Zoom ID: 892 110 442' },
      { id: 'sch-2', title: 'Ôn tập Python & Giải đáp đồ án', date: 'Thứ 6, 20:00 - 21:00', room: 'Online Google Meet' }
    ],
    notifications: [
      { id: 'n1', title: 'Giảng viên đã nhận xét bài nộp #101', detail: 'TS. Trần Minh Khoa: "Cách dùng range bước nhảy 2 rất gọn và tối ưu O(n)."', time: '6 phút trước', unread: true },
      { id: 'n2', title: 'Hạn nộp Bài 3 · Vòng lặp Python', detail: 'Còn 4 giờ trước khi đóng cổng nộp bài Lab 03.', time: '2 giờ trước', unread: true },
      { id: 'n3', title: 'Cập nhật kho bài tập', detail: 'Đã thêm 5 bài tập Python cơ bản với bộ chấm tự động.', time: '1 ngày trước', unread: false }
    ],
    notes: 'Ghi chú học Python:\n- Dùng sum_even / snake_case cho tên hàm.\n- Kiểm tra trường hợp list rỗng [] và số âm.\n- Dùng f-string để in kết quả rõ ràng.',
    // Ngân hàng trắc nghiệm 10 câu theo từng chương (giảng viên có thể chỉnh trong dashboard).
    quizzes: {
      'Chương 1 · Làm quen Python': [
        { q: 'Kiểu dữ liệu của giá trị 8.5 trong Python là gì?', options: ['int', 'float', 'str', 'bool'], answer: 1 },
        { q: 'Lệnh nào dùng để in kết quả ra màn hình?', options: ['echo()', 'print()', 'write()', 'printf()'], answer: 1 },
        { q: 'Cách khai báo biến tên ten với giá trị "An" đúng cú pháp?', options: ['string ten = "An"', 'ten = "An"', 'var ten: "An"', 'ten := "An"'], answer: 1 },
        { q: 'Toán tử nào dùng để nối hai chuỗi?', options: ['+', '&', '.', '*'], answer: 0 },
        { q: 'Cú pháp f-string nào đúng để in biến x?', options: ['"{x}"', 'f"{x}"', 'print(f{x})', '"{x}".format'], answer: 1 },
        { q: 'Python có bắt buộc khai báo kiểu dữ liệu khi tạo biến không?', options: ['Có', 'Không', 'Chỉ với số', 'Chỉ với chuỗi'], answer: 1 },
        { q: 'Toán tử nào lấy phần dư của phép chia?', options: ['/', '//', '%', '**'], answer: 2 },
        { q: 'True và False thuộc kiểu dữ liệu nào?', options: ['int', 'str', 'bool', 'float'], answer: 2 },
        { q: 'Cách chuyển chuỗi "5" thành số nguyên?', options: ['str("5")', 'int("5")', 'float("5")', 'num("5")'], answer: 1 },
        { q: 'Khối lệnh trong Python được xác định bằng gì?', options: ['Dấu ngoặc nhọn { }', 'Thụt lề', 'Dấu chấm phẩy', 'Từ khóa end'], answer: 1 }
      ],
      'Chương 2 · Rẽ nhánh & Vòng lặp': [
        { q: 'Câu lệnh if trong Python kết thúc bằng dấu gì?', options: [';', ':', '{', '}'], answer: 1 },
        { q: 'elif được dùng khi nào?', options: ['Khi cần nhiều nhánh điều kiện', 'Khi kết thúc chương trình', 'Khi khai báo hàm', 'Khi in kết quả'], answer: 0 },
        { q: 'Khối else chạy khi nào?', options: ['Khi điều kiện if đúng', 'Khi điều kiện if sai', 'Luôn luôn chạy', 'Không bao giờ chạy'], answer: 1 },
        { q: 'range(1, 5) sinh ra dãy số nào?', options: ['1, 2, 3, 4', '1, 2, 3, 4, 5', '0, 1, 2, 3, 4', '1, 3, 5'], answer: 0 },
        { q: 'Vòng lặp while tiếp tục lặp khi nào?', options: ['Khi điều kiện sai', 'Khi điều kiện đúng', 'Chỉ lặp 1 lần', 'Khi có break'], answer: 1 },
        { q: 'Từ khóa break có tác dụng gì?', options: ['Thoát khỏi vòng lặp', 'Bỏ qua lần lặp hiện tại', 'Kết thúc chương trình', 'Tạm dừng 1 giây'], answer: 0 },
        { q: 'Từ khóa continue có tác dụng gì?', options: ['Thoát vòng lặp', 'Bỏ qua phần còn lại của lần lặp hiện tại', 'Dừng chương trình', 'Quay lại đầu chương'], answer: 1 },
        { q: 'Toán tử == dùng để làm gì?', options: ['Gán giá trị', 'So sánh bằng nhau', 'So sánh khác nhau', 'Tính lũy thừa'], answer: 1 },
        { q: 'Biểu thức a and b cho kết quả True khi nào?', options: ['Một trong hai đúng', 'Cả hai cùng đúng', 'Cả hai cùng sai', 'Luôn đúng'], answer: 1 },
        { q: 'Tổng các số từ 1 đến 5 bằng bao nhiêu?', options: ['10', '12', '15', '20'], answer: 2 }
      ],
      'Chương 3 · Hàm & Danh sách': [
        { q: 'Từ khóa nào dùng để định nghĩa hàm?', options: ['function', 'def', 'fn', 'func'], answer: 1 },
        { q: 'Lệnh return dùng để làm gì?', options: ['In ra màn hình', 'Trả giá trị ra khỏi hàm', 'Dừng chương trình', 'Khai báo biến'], answer: 1 },
        { q: 'Hàm append() của list dùng để làm gì?', options: ['Thêm phần tử vào cuối list', 'Xóa phần tử đầu', 'Sắp xếp list', 'Đảo ngược list'], answer: 0 },
        { q: 'len([1, 2, 3]) trả về gì?', options: ['2', '3', '4', '1'], answer: 1 },
        { q: 'Chỉ số của phần tử đầu tiên trong list là bao nhiêu?', options: ['0', '1', '-1', 'Tùy ý'], answer: 0 },
        { q: 'Hàm sorted() trả về gì?', options: ['List mới đã sắp xếp', 'None', 'Số phần tử', 'List rỗng'], answer: 0 },
        { q: 'Cách viết list rỗng trong Python?', options: ['[]', '{}', '()', 'list'], answer: 0 },
        { q: 'Tham số của hàm là gì?', options: ['Giá trị trả về', 'Đầu vào của hàm', 'Tên file', 'Biến toàn cục'], answer: 1 },
        { q: 'nums[-1] trả về phần tử nào?', options: ['Phần tử đầu tiên', 'Phần tử cuối cùng', 'Phần tử thứ 2', 'Lỗi cú pháp'], answer: 1 },
        { q: 'Hàm không có lệnh return trả về gì?', options: ['0', 'None', 'Chuỗi rỗng', 'False'], answer: 1 }
      ]
    },
    // Kết quả trắc nghiệm ĐẦU TIÊN đạt >= 5/10 của từng chương; đạt rồi thì khóa làm lại.
    quizResults: {},
    quizAttempts: {},
    // Tiến độ đọc chương: số phút đã đọc + các bài đã đọc lý thuyết.
    readingProgress: {},
    chapterSettings: { minutesTarget: 10 },
    doneLessons: ['les-1', 'les-2']
  };

  var DB_STORAGE_KEY = 'codeskill_python_lms_v2';
  // Demo: giữ tối đa 50 bài nộp mới nhất mỗi sinh viên, giống chính sách phía server.
  var DEMO_SUBMISSIONS_PER_USER = 50;
  var db = loadLS(DB_STORAGE_KEY, null);
  if (!db || !Array.isArray(db.lessons) || !Array.isArray(db.assignments)) {
    db = JSON.parse(JSON.stringify(DEFAULT_DB));
    saveLS(DB_STORAGE_KEY, db);
  }

  // Đồng bộ giữa các tab/cửa sổ: lưu localStorage + phát tín hiệu cho tab khác nạp lại.
  var dbChannel = (typeof BroadcastChannel !== 'undefined') ? new BroadcastChannel('codeskill_lms_sync') : null;
  var dbBroadcastTimer = null;

  function pruneDemoSubmissions() {
    var counts = {};
    db.submissions = (db.submissions || []).slice().sort(function (a, b) {
      return Number(b.id) - Number(a.id);
    }).filter(function (sub) {
      var key = sub.studentEmail || sub.studentName || 'unknown';
      counts[key] = (counts[key] || 0) + 1;
      return counts[key] <= DEMO_SUBMISSIONS_PER_USER;
    });
  }

  function saveDB() {
    saveLS(DB_STORAGE_KEY, db);
    if (!dbChannel) return;
    clearTimeout(dbBroadcastTimer);
    dbBroadcastTimer = setTimeout(function () {
      dbChannel.postMessage({ type: 'db-changed', at: Date.now() });
    }, 250);
  }

  function reloadDbFromSync(message) {
    var fresh = loadLS(DB_STORAGE_KEY, null);
    if (!fresh || !Array.isArray(fresh.lessons) || !Array.isArray(fresh.assignments)) return;
    db = fresh;
    renderPage();
    toast(message || 'Dữ liệu vừa được đồng bộ.');
  }

  if (dbChannel) {
    dbChannel.addEventListener('message', function (e) {
      if (e.data && e.data.type === 'db-changed') reloadDbFromSync('Dữ liệu vừa được đồng bộ từ cửa sổ khác.');
    });
  }
  window.addEventListener('storage', function (e) {
    if (e.key === DB_STORAGE_KEY) reloadDbFromSync('Dữ liệu vừa được đồng bộ từ tab khác.');
  });

  // Chuyển hoàn toàn sang Python: dọn dữ liệu C++ còn nằm trong localStorage của bản cũ.
  (function migrateToPythonOnly() {
    var changed = false;
    db.assignments = (db.assignments || []).filter(function (a) {
      if (a.language === 'cpp') { changed = true; return false; }
      a.language = 'python';
      return true;
    });
    db.submissions = (db.submissions || []).filter(function (s) {
      if (s.language === 'cpp') { changed = true; return false; }
      return true;
    });
    if (db.systemConfig) {
      if (db.systemConfig.primaryLanguage !== 'python') { db.systemConfig.primaryLanguage = 'python'; changed = true; }
      if (!Array.isArray(db.systemConfig.allowedLanguages) || db.systemConfig.allowedLanguages.join('|') !== 'python') {
        db.systemConfig.allowedLanguages = ['python'];
        changed = true;
      }
      if ('cppTimeoutMs' in db.systemConfig) { delete db.systemConfig.cppTimeoutMs; changed = true; }
    }
    if (changed) saveDB();
  })();

  // Bổ sung dữ liệu cho bản demo cũ: trắc nghiệm chương, tiến độ đọc, trò chơi, điểm danh.
  (function migrateNewFeatures() {
    var changed = false;
    if (!db.quizzes || typeof db.quizzes !== 'object') { db.quizzes = JSON.parse(JSON.stringify(DEFAULT_DB.quizzes)); changed = true; }
    if (!db.quizResults || typeof db.quizResults !== 'object') { db.quizResults = {}; changed = true; }
    if (!db.quizAttempts || typeof db.quizAttempts !== 'object') { db.quizAttempts = {}; changed = true; }
    if (!db.readingProgress || typeof db.readingProgress !== 'object') { db.readingProgress = {}; changed = true; }
    Object.keys(db.readingProgress).forEach(function (chapter) {
      var info = db.readingProgress[chapter];
      if (!info || typeof info !== 'object') { db.readingProgress[chapter] = { seconds: 0, readLessons: [], scroll: {} }; changed = true; return; }
      if (!Array.isArray(info.readLessons)) { info.readLessons = []; changed = true; }
      if (!info.scroll || typeof info.scroll !== 'object') { info.scroll = {}; changed = true; }
      if (info.minutes && !info.seconds) { info.seconds = Number(info.minutes) * 60; changed = true; }
      if (!Number(info.seconds)) { info.seconds = 0; changed = true; }
    });
    if (!db.chapterSettings || !Number(db.chapterSettings.minutesTarget)) { db.chapterSettings = { minutesTarget: 10 }; changed = true; }
    if (!Array.isArray(db.gameScores)) { db.gameScores = []; changed = true; }
    if (!Array.isArray(db.attendanceSessions)) { db.attendanceSessions = []; changed = true; }
    if (!Array.isArray(db.attendanceRecords)) { db.attendanceRecords = []; changed = true; }
    if (db.submissions.length > DEMO_SUBMISSIONS_PER_USER) { pruneDemoSubmissions(); changed = true; }
    if (changed) saveDB();
  })();

  // Cập nhật dây chuyền để dữ liệu liên quan không bị lệch khi sửa/xóa.
  function syncSubmissionsForAssignment(item) {
    (db.submissions || []).forEach(function (s) {
      if (s.problemId === item.id) {
        s.assignmentTitle = item.title;
        s.language = item.language || 'python';
      }
    });
  }

  function cascadeDeleteAssignment(id) {
    db.assignments = db.assignments.filter(function (x) { return x.id !== id; });
    db.submissions = (db.submissions || []).filter(function (s) { return s.problemId !== id; });
    if (state.selectedAssignmentId === id) {
      state.selectedAssignmentId = db.assignments[0] ? db.assignments[0].id : null;
      saveLS('codeskill_selected_assignment', state.selectedAssignmentId);
      initEditorCodeFromSelection();
    }
    if (!db.submissions.some(function (s) { return s.id === state.selectedSubmissionId; })) {
      state.selectedSubmissionId = db.submissions[0] ? db.submissions[0].id : null;
    }
  }

  function cascadeDeleteUser(u) {
    db.users = db.users.filter(function (x) { return x.id !== u.id; });
    db.submissions = (db.submissions || []).filter(function (s) {
      return !((s.studentEmail && s.studentEmail === u.email) || (s.studentName && s.studentName === u.fullName));
    });
    db.questions = (db.questions || []).filter(function (q) { return q.author !== u.fullName; });
    if (!db.submissions.some(function (s) { return s.id === state.selectedSubmissionId; })) {
      state.selectedSubmissionId = db.submissions[0] ? db.submissions[0].id : null;
    }
  }

  var state = {
    role: loadLS('codeskill_demo_role', 'student'), // Bỏ đăng nhập bắt buộc: chọn nhanh vai trò demo
    selectedLessonId: loadLS('codeskill_selected_lesson', 'les-3'),
    activeDebugStep: 0,
    selectedAssignmentId: loadLS('codeskill_selected_assignment', 'py2'),
    ideTheme: loadLS('codeskill_ide_theme', 'dark'),
    ideActiveFile: 'solution',
    ideCode: '',
    ideOutput: 'Sẵn sàng thực thi Python 3. Nhấn "Chạy Code & Test" để kiểm tra.',
    ideTestResults: [],
    idePasteWarning: false,
    searchQuery: '',
    diffFilter: 'Tất cả',
    studentFilter: 'all',
    studentSearch: '',
    studentSort: 'name',
    selectedSubmissionId: db.submissions[0] ? db.submissions[0].id : null,
    adminTheme: loadLS('codeskill_admin_theme', 'default'),
    eventTheme: loadLS('codeskill_event_theme', null),
    classTheme: loadLS('codeskill_class_theme', 'default'),
    classColors: loadLS('codeskill_class_colors', {}),
    statsStudentId: null,
    classFilter: 'all',
    quizChapter: loadLS('codeskill_quiz_chapter', ''),
    gameIndex: 0,
    gameScore: 0,
    gameCorrect: 0,
    gameAnswered: false,
    gameStarted: false,
    gameQuestions: [],
    pathSearch: '',
    pathChapter: 'all',
    pathStatus: 'all',
    previewStudentId: loadLS('codeskill_preview_student', ''),
    tpSearch: '',
    tpTopic: 'all',
    tpDiff: 'all',
    tpPublic: 'all',
    tAttNo: 'all',
    tAttDate: '',
    gradeSearch: '',
    gradeStudent: 'all',
    gradeAssignment: 'all',
    gradeFlag: 'all',
    tcSearch: '',
    tcFilter: 'all',
    quizBankChapter: '',
    quizBankEditIndex: -1,
    treeBoardExpanded: false,
    analysisSearch: '',
    analysisTopic: 'all',
    analysisDiff: 'all',
    analysisSort: 'struggle',
    settings: loadLS('codeskill_settings', { fontSize: 13, tabSize: 4, autoSave: true, remindDeadline: true })
  };

  var readingTimer = null;

  function getSelectedAssignment() {
    return db.assignments.find(function (a) { return a.id === state.selectedAssignmentId; }) || db.assignments[0];
  }

  function initEditorCodeFromSelection() {
    var ass = getSelectedAssignment();
    if (!ass) return;
    var savedMap = loadLS('codeskill_code_by_problem', {});
    state.ideCode = typeof savedMap[ass.id] === 'string' && savedMap[ass.id] ? savedMap[ass.id] : ass.starterCode;
  }
  initEditorCodeFromSelection();

  function currentUserForRole() {
    if (state.role === 'guest') return { id: 'guest', fullName: 'Khách tham quan', email: 'guest@public', role: 'guest' };
    if (state.role === 'teacher') return db.users.find(function (u) { return u.role === 'teacher'; }) || { fullName: 'TS. Trần Minh Khoa', email: 'khoa.tm@gv.edu.vn', role: 'teacher' };
    if (state.role === 'admin') return db.users.find(function (u) { return u.role === 'admin'; }) || { fullName: 'Quản trị Hệ thống', email: 'admin@codeskill.local', role: 'admin' };
    if (state.previewStudentId) {
      var previewUser = db.users.find(function (u) { return u.id === state.previewStudentId && u.role === 'student'; });
      if (previewUser) return previewUser;
    }
    return db.users.find(function (u) { return u.role === 'student'; }) || { fullName: 'Nguyễn Minh Khoa', email: 'khoa.nm24@sv.edu.vn', majorClass: 'CNTT-K48A', role: 'student', streak: 12, xp: 1450 };
  }

  var ROLE_LABELS = { guest: 'Khách', student: 'Sinh viên', teacher: 'Giảng viên', admin: 'Quản trị viên' };

  /* ---------------- Lộ trình, trắc nghiệm chương & tiến độ đọc ---------------- */
  function orderedChapters() {
    var list = [];
    db.lessons.forEach(function (les) {
      var name = les.chapter || 'Chương bổ sung';
      if (list.indexOf(name) === -1) list.push(name);
    });
    return list;
  }

  function quizForChapter(chapter) {
    var quiz = db.quizzes && db.quizzes[chapter];
    return Array.isArray(quiz) && quiz.length ? quiz : null;
  }

  function quizResultFor(chapter) {
    return (db.quizResults || {})[chapter] || null;
  }

  // Chương mở khi tất cả chương trước đã đạt trắc nghiệm (>= 5/10).
  function isChapterUnlocked(chapter) {
    var list = orderedChapters();
    var idx = list.indexOf(chapter);
    if (idx <= 0) return true;
    for (var i = 0; i < idx; i++) {
      if (quizForChapter(list[i]) && !quizResultFor(list[i])) return false;
    }
    return true;
  }

  function readingTarget() {
    var value = Number(db.chapterSettings && db.chapterSettings.minutesTarget);
    return value > 0 ? value : 10;
  }

  function readingFor(chapter) {
    var all = db.readingProgress || (db.readingProgress = {});
    if (!all[chapter]) all[chapter] = { seconds: 0, readLessons: [], scroll: {} };
    if (!Array.isArray(all[chapter].readLessons)) all[chapter].readLessons = [];
    if (!all[chapter].scroll) all[chapter].scroll = {};
    if (!Number(all[chapter].seconds)) all[chapter].seconds = 0;
    return all[chapter];
  }

  function readingSeconds(chapter) {
    return Number(readingFor(chapter).seconds) || 0;
  }

  function readingMinutes(chapter) {
    return Math.round((readingSeconds(chapter) / 60) * 10) / 10;
  }

  function lessonScrollPercent(chapter, lessonId) {
    var info = readingFor(chapter);
    if (info.readLessons.indexOf(lessonId) !== -1) return 100;
    return Math.max(0, Math.min(100, Number(info.scroll[lessonId]) || 0));
  }

  // % đọc chương = trung bình độ sâu cuộn trang của từng bài trong chương.
  function readingPercent(chapter) {
    var lessons = db.lessons.filter(function (l) { return (l.chapter || 'Chương bổ sung') === chapter; });
    if (!lessons.length) return 0;
    var sum = lessons.reduce(function (acc, l) { return acc + lessonScrollPercent(chapter, l.id); }, 0);
    return Math.min(100, Math.round(sum / lessons.length));
  }

  // Chỉ lưu tạm, không phát tín hiệu đồng bộ liên tục mỗi vài giây.
  function persistReadingQuiet() {
    saveLS(DB_STORAGE_KEY, db);
  }

  function addReadingSeconds(chapter, seconds) {
    var target = readingTarget();
    var info = readingFor(chapter);
    var cap = target * 60;
    if (info.seconds >= cap) return false;
    info.seconds = Math.min(cap, info.seconds + (seconds || 5));
    persistReadingQuiet();
    return true;
  }

  function setLessonScroll(lesson, percent) {
    var chapter = lesson.chapter || 'Chương bổ sung';
    var info = readingFor(chapter);
    var next = Math.max(0, Math.min(100, Math.round(percent)));
    var prev = Number(info.scroll[lesson.id]) || 0;
    if (next > prev) {
      info.scroll[lesson.id] = next;
      if (next >= 90 && info.readLessons.indexOf(lesson.id) === -1) {
        info.readLessons.push(lesson.id);
        saveDB();
        return true;
      }
      persistReadingQuiet();
    }
    return false;
  }

  function markLessonRead(lesson) {
    var chapter = lesson.chapter || 'Chương bổ sung';
    var info = readingFor(chapter);
    info.scroll[lesson.id] = 100;
    if (info.readLessons.indexOf(lesson.id) === -1) {
      info.readLessons.push(lesson.id);
      saveDB();
    }
  }

  /* ---------------- Cây streak hằng ngày ---------------- */
  function treeInfoFor(user) {
    var streak = Number(user && user.streak) || 0;
    var bonus = Number(user && user.treeBonus) || 0;
    var score = streak + bonus;
    var lessons = db.lessons || [];
    var allRead = lessons.length > 0 && lessons.every(function (l) {
      return lessonScrollPercent(l.chapter || 'Chương bổ sung', l.id) >= 90;
    });
    var fruit = allRead || score >= 40;
    var stage = score >= 25 ? 4 : score >= 14 ? 3 : score >= 7 ? 2 : score >= 3 ? 1 : 0;
    var labels = ['Hạt giống', 'Mầm non', 'Cây nhỏ', 'Cây lớn', 'Cây trưởng thành'];
    return {
      streak: streak,
      bonus: bonus,
      score: score,
      stage: stage,
      fruit: fruit,
      label: fruit ? 'Cây ra quả' : labels[stage],
      percent: Math.min(100, Math.round((score / 40) * 100)),
      allRead: allRead
    };
  }

  var TREE_VFX = { src: 'vfxtree/sprouting-magic-tree-v1-9a557766.png', w: 148, h: 148, cols: 9, count: 73, fps: 30, loop: false, holdFrame: 50 };
  var VFX_AURA = { src: 'vfx-merry/festive-christmas-aura-v1-ce9565ea.png', w: 112, h: 96, cols: 8, count: 60, fps: 30, loop: true };
  var VFX_SNOW = { src: 'vfx-tuyetroi/winter-snowfall-v2-aa570929.png', w: 112, h: 96, cols: 8, count: 60, fps: 30, loop: true };
  var VFX_TET = { src: 'vfx-newyeaar/lunar-new-year-blossom-burst-v1-9086f197.png', w: 220, h: 200, cols: 8, count: 58, fps: 30, loop: false };

  function playSprite(el, cfg, opts) {
    if (!el) return;
    opts = opts || {};
    var rows = Math.ceil(cfg.count / cfg.cols);
    el.style.backgroundImage = 'url("' + cfg.src + '")';
    el.style.backgroundSize = (cfg.cols * 100) + '% ' + (rows * 100) + '%';
    var raf = null;
    var startTime = 0;
    var frame = 0;
    function draw(i) {
      var col = i % cfg.cols;
      var row = Math.floor(i / cfg.cols);
      el.style.backgroundPosition = (cfg.cols > 1 ? (col / (cfg.cols - 1)) * 100 : 0) + '% ' + (rows > 1 ? (row / (rows - 1)) * 100 : 0) + '%';
    }
    function stop() { if (raf) cancelAnimationFrame(raf); raf = null; }
    function tick(now) {
      if (!startTime) startTime = now;
      var elapsed = (now - startTime) / 1000;
      var idx = Math.floor(elapsed * cfg.fps);
      if (cfg.loop) {
        idx = idx % cfg.count;
        draw(idx);
        raf = requestAnimationFrame(tick);
        return;
      }
      if (idx >= cfg.count) {
        draw(cfg.holdFrame != null ? cfg.holdFrame : cfg.count - 1);
        raf = null;
        if (opts.onEnd) opts.onEnd(el);
        return;
      }
      draw(idx);
      raf = requestAnimationFrame(tick);
    }
    el._vfxPlay = function () {
      stop();
      startTime = 0;
      frame = 0;
      el.classList.remove('is-vfx-done');
      draw(0);
      raf = requestAnimationFrame(tick);
    };
    el._vfxPlay();
  }

  function mountTreeVfx(root) {
    // Cây luôn giữ ở khung cây trưởng thành và chỉ đung đưa bằng CSS.
    // Không phát lại toàn bộ hiệu ứng mọc cây để tránh cảnh cây biến mất rồi hiện lại.
    $$('[data-vfx-aura]', root).forEach(function (el) { playSprite(el, VFX_AURA); });
    $$('[data-vfx-snow]', root).forEach(function (el) { playSprite(el, VFX_SNOW); });
    $$('[data-vfx-tet]', root).forEach(function (el) {
      playSprite(el, VFX_TET, { onEnd: function (node) { node.classList.add('is-vfx-done'); } });
    });
  }

  function replayTreeVfx(scene) {
    if (!scene) return;
    var tet = $('[data-vfx-tet]', scene);
    if (tet && tet._vfxPlay) tet._vfxPlay();
  }

  function treeSeason() {
    var m = new Date().getMonth() + 1;
    if (m >= 2 && m <= 4) return 'spring';
    if (m >= 5 && m <= 7) return 'summer';
    if (m >= 8 && m <= 10) return 'autumn';
    return 'winter';
  }

  function treeDaypart() {
    var h = new Date().getHours();
    if (h >= 5 && h < 10) return 'dawn';
    if (h >= 10 && h < 17) return 'day';
    if (h >= 17 && h < 19) return 'dusk';
    return 'night';
  }

  function treeArt(info) {
    var snow = '';
    for (var s = 1; s <= 8; s++) snow += '<span class="snowflake snow-' + s + '"></span>';
    var ornaments = '';
    for (var o = 1; o <= 5; o++) ornaments += '<span class="xmas-ornament xmas-' + o + '"></span>';
    var blossoms = '';
    for (var b = 1; b <= 5; b++) blossoms += '<span class="tet-blossom tet-' + b + '"></span>';
    return '<div class="tree-scene tree-vfx-scene season-' + treeSeason() + ' daypart-' + treeDaypart() + ' tree-stage-' + info.stage + (info.fruit ? ' has-fruit' : '') + '" data-tree-art>' +
      '<span class="vfx-overlay vfx-aura" data-vfx-aura aria-hidden="true"></span>' +
      '<span class="tree-vfx" data-vfx-tree aria-hidden="true"></span>' +
      '<span class="vfx-overlay vfx-snowfall" data-vfx-snow aria-hidden="true"></span>' +
      '<span class="vfx-overlay vfx-tet" data-vfx-tet aria-hidden="true"></span>' +
      (info.fruit ? '<span class="tree-fruit-badge" aria-label="Cây ra quả">🍎</span>' : '') +
      '<span class="tree-snow">' + snow + '</span>' +
      '<span class="xmas-decor"><span class="xmas-star">★</span>' + ornaments + '</span>' +
      '<span class="tet-decor"><span class="couplet couplet-left">An Khang</span><span class="couplet couplet-right">Thịnh Vượng</span><span class="tet-lantern">🏮</span>' + blossoms + '</span>' +
      '<span class="midautumn-decor"><span class="midautumn-moon">🌕</span><span class="midautumn-lantern">🏮</span><span class="autumn-spark autumn-spark-1">✦</span><span class="autumn-spark autumn-spark-2">✦</span><span class="autumn-spark autumn-spark-3">✦</span></span>' +
      '<span class="national-decor"><span class="national-star">★</span><span class="national-spark national-spark-1">✦</span><span class="national-spark national-spark-2">✦</span><span class="national-spark national-spark-3">✦</span><span class="national-spark national-spark-4">✦</span></span>' +
      '<span class="teacher-decor"><span>🌷</span><span>🌸</span><span class="teacher-petal teacher-petal-1">🌸</span><span class="teacher-petal teacher-petal-2">🌷</span><span class="teacher-petal teacher-petal-3">🌸</span></span>' +
    '</div>';
  }

  function treeThemeGreetingHtml() {
    return '<div class="tree-greeting">' +
      '<span class="tg tg-default">Học đều mỗi ngày, cây lớn mỗi ngày.</span>' +
      '<span class="tg tg-christmas">🎄 Giáng sinh an lành — tuyết rơi trên cây streak.</span>' +
      '<span class="tg tg-tet">🧧 Chúc Mừng Năm Mới — An khang thịnh vượng, học giỏi cả năm.</span>' +
      '<span class="tg tg-midautumn">🏮 Trung thu đoàn viên — rước đèn ôn bài nhé!</span>' +
      '<span class="tg tg-nationalday">🇻🇳 Quốc khánh 2/9 — tự hào và chăm chỉ học tập.</span>' +
      '<span class="tg tg-teachersday">🌷 20/11 — cảm ơn thầy cô, cố gắng học thật tốt.</span>' +
    '</div>';
  }

  function treeTopbarHtml(user) {
    var info = treeInfoFor(user);
    return '<button type="button" class="topbar-tree" id="topbarTreeBtn" title="Chuỗi ' + info.streak + ' ngày · ' + esc(info.label) + ' — bấm để rung cây">' +
      '<span class="tree-mini-wrap">' + treeArt(info) + '</span>' +
      '<span class="topbar-tree-text"><strong>' + info.streak + '</strong><span>ngày streak</span></span>' +
    '</button>';
  }

  function shakeTree(scene) {
    if (!scene) return;
    scene.classList.remove('is-shaking');
    void scene.offsetWidth;
    scene.classList.add('is-shaking');
    var drops = [];
    for (var i = 0; i < 5; i++) {
      var leaf = document.createElement('span');
      leaf.className = 'leaf-fly';
      leaf.style.left = (18 + Math.random() * 64) + '%';
      leaf.style.animationDelay = (Math.random() * 0.2) + 's';
      scene.appendChild(leaf);
      drops.push(leaf);
    }
    setTimeout(function () {
      scene.classList.remove('is-shaking');
      drops.forEach(function (el) { if (el.parentNode) el.parentNode.removeChild(el); });
    }, 900);
  }

  function bindTreeInteractions(root) {
    $$('[data-shake-tree]', root).forEach(function (el) {
      el.addEventListener('click', function () {
        var scene = $('.tree-scene', el) || el;
        shakeTree(scene);
        replayTreeVfx(scene);
        var msgs = ['🍃 Cây rung nhẹ, lá rơi lả tả!', '🌿 Cây vui vì bạn chăm chỉ quá!', '🍎 Cây khỏe lắm, cố gắng giữ chuỗi nhé!'];
        toast(msgs[Math.floor(Math.random() * msgs.length)]);
      });
    });
    $$('[data-water-tree]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var scene = $('.tree-scene', btn.closest('.today-streak'));
        if (scene) {
          scene.classList.add('is-watered');
          setTimeout(function () { scene.classList.remove('is-watered'); }, 1200);
        }
        toast('💧 Đã tưới cây. Streak chỉ tăng khi bạn học đều mỗi ngày nhé!');
      });
    });
  }

  function gameLeaderboard() {
    var best = {};
    (db.gameScores || []).forEach(function (row) {
      var key = row.studentId || row.studentName;
      if (!best[key] || row.score > best[key].score) best[key] = row;
    });
    return Object.keys(best).map(function (k) { return best[k]; }).sort(function (a, b) { return b.score - a.score; });
  }

  function attendanceFor(sessionId, studentId) {
    return (db.attendanceRecords || []).some(function (r) {
      return r.sessionId === sessionId && r.studentId === studentId;
    });
  }

  function activeAttendanceSessions() {
    var nowMs = Date.now();
    return (db.attendanceSessions || []).filter(function (s) { return new Date(s.endsAt).getTime() > nowMs; });
  }

  var ROLE_LABELS = { guest: 'Khách', student: 'Sinh viên', teacher: 'Giảng viên', admin: 'Quản trị viên' };

  // Gói chủ đề theo mùa: quản trị viên áp cho khung ngoài, giảng viên áp cho khung lớp học.
  var THEME_PACKS = {
    default: { label: 'Mặc định', emoji: '🎓' },
    christmas: { label: 'Giáng sinh', emoji: '🎄' },
    tet: { label: 'Tết Nguyên Đán', emoji: '🧧' },
    midautumn: { label: 'Trung thu', emoji: '🏮' },
    nationalday: { label: 'Quốc khánh', emoji: '🇻🇳' },
    teachersday: { label: 'Ngày Nhà giáo 20/11', emoji: '🌷' }
  };

  // Các gói dùng cho chủ đề sự kiện tạm (có ngày bắt đầu / kết thúc).
  var EVENT_THEME_KEYS = ['christmas', 'tet', 'midautumn', 'nationalday', 'teachersday'];

  function themeOptionsHtml(selected, keys) {
    return (keys || Object.keys(THEME_PACKS)).map(function (key) {
      var pack = THEME_PACKS[key];
      return '<option value="' + key + '"' + (selected === key ? ' selected' : '') + '>' + pack.emoji + ' ' + esc(pack.label) + '</option>';
    }).join('');
  }

  function parseDateOnly(value) {
    if (!value) return null;
    var d = new Date(value + 'T00:00:00');
    return isNaN(d.getTime()) ? null : d;
  }

  function eventThemeRange() {
    var ev = state.eventTheme;
    if (!ev || EVENT_THEME_KEYS.indexOf(ev.key) === -1) return null;
    var start = parseDateOnly(ev.start);
    var end = parseDateOnly(ev.end);
    if (!start || !end || end < start) return null;
    end.setHours(23, 59, 59, 999);
    return { key: ev.key, start: start, end: end };
  }

  function activeEventTheme() {
    var range = eventThemeRange();
    if (!range) return null;
    var now = new Date();
    return now >= range.start && now <= range.end ? range.key : null;
  }

  function toDateInputValue(date) {
    var y = date.getFullYear();
    var m = String(date.getMonth() + 1).padStart(2, '0');
    var d = String(date.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function eventThemeStatus() {
    if (!state.eventTheme) return { cls: '', text: 'Chưa cấu hình chủ đề sự kiện.' };
    var range = eventThemeRange();
    if (!range) return { cls: 'warn', text: 'Lịch sự kiện chưa hợp lệ: cần đủ ngày bắt đầu/kết thúc và ngày kết thúc không trước ngày bắt đầu.' };
    var fmt = function (d) { return d.toLocaleDateString('vi-VN'); };
    var label = THEME_PACKS[range.key].label;
    var now = new Date();
    if (now < range.start) return { cls: 'warn', text: 'Sắp diễn ra: ' + label + ' · ' + fmt(range.start) + ' → ' + fmt(range.end) + '.' };
    if (now > range.end) return { cls: 'bad', text: 'Đã kết thúc: ' + label + ' · ' + fmt(range.start) + ' → ' + fmt(range.end) + '. Đang dùng chủ đề cơ bản.' };
    return { cls: 'ok', text: 'Đang áp dụng: ' + label + ' · đến hết ' + fmt(range.end) + '.' };
  }

  function updateThemeDecor() {
    var appRoot = $('#app-root');
    if (!appRoot || !appRoot.parentNode) return;
    var decor = $('#theme-decor');
    if (!decor) {
      decor = document.createElement('div');
      decor.id = 'theme-decor';
      decor.className = 'theme-decor';
      appRoot.parentNode.insertBefore(decor, appRoot);
    }
    var activeTheme = activeEventTheme() || (THEME_PACKS[state.adminTheme] ? state.adminTheme : 'default');
    if (activeTheme === 'default') {
      decor.hidden = true;
      decor.innerHTML = '';
      return;
    }
    var activePack = THEME_PACKS[activeTheme];
    decor.hidden = false;
    decor.innerHTML =
      '<div class="theme-decor-inner" style="background-image:url(\'static/img/themes/' + activeTheme + '.jpg\')">' +
        '<span class="theme-decor-label">' + activePack.emoji + ' ' + esc(activePack.label) + '</span>' +
      '</div>';
  }

  function applyThemes() {
    var eventKey = activeEventTheme();
    var adminTheme = eventKey || (THEME_PACKS[state.adminTheme] ? state.adminTheme : 'default');
    var classTheme = THEME_PACKS[state.classTheme] ? state.classTheme : 'default';
    document.documentElement.setAttribute('data-admin-theme', adminTheme);
    document.body.setAttribute('data-admin-theme', adminTheme);
    var appRoot = $('#app-root');
    if (!appRoot) return;
    appRoot.setAttribute('data-class-theme', classTheme);
    var colors = state.classColors || {};
    [['brand', '--brand'], ['card', '--card'], ['bg', '--class-bg']].forEach(function (pair) {
      if (colors[pair[0]]) appRoot.style.setProperty(pair[1], colors[pair[0]]);
      else appRoot.style.removeProperty(pair[1]);
    });
    updateThemeDecor();
  }

  // Biểu đồ cột thuần HTML/CSS (không cần thư viện ngoài).
  function barChart(series, unit) {
    if (!series.length) return '<p class="small muted">Chưa có dữ liệu.</p>';
    var max = Math.max.apply(null, series.map(function (s) { return Math.max(1, s.value); }));
    return '<div class="bar-chart">' + series.map(function (s) {
      var h = Math.round((s.value / max) * 100);
      return '<div class="bar-col" title="' + esc(s.label + ': ' + s.value + (unit || '')) + '">' +
        '<span class="bar-value">' + s.value + (unit || '') + '</span>' +
        '<span class="bar-track"><span class="bar-fill" style="height:' + Math.max(6, h) + '%"></span></span>' +
        '<span class="bar-label">' + esc(s.label) + '</span>' +
      '</div>';
    }).join('') + '</div>';
  }

  /* =========================================================
     3. Tô màu cú pháp Python + Sandbox chạy thử trình duyệt
     ========================================================= */
  var PY_RE = /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|\b(def|return|if|elif|else|for|in|while|break|continue|pass|import|from|as|True|False|None|and|or|not|is|lambda|class|try|except|finally|with|yield)\b|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_][\w]*)(?=\s*\()|([{}()\[\];,.:]|->|[+\-*/%<>=!&|]+)/g;

  /* Tô màu terminal: làm nổi bật tên hàm (def / lời gọi hàm) và kết quả PASS/FAIL. */
  function highlightTerminal(text) {
    var src = String(text == null ? '' : text);
    var re = /\b(PASS|FAIL)\b|\bdef\s+([A-Za-z_]\w*)|\b([A-Za-z_]\w*)(?=\s*\()/g;
    var out = '';
    var last = 0;
    var m;
    while ((m = re.exec(src))) {
      out += esc(src.slice(last, m.index));
      if (m[1]) {
        out += '<span class="term-' + (m[1] === 'PASS' ? 'pass' : 'fail') + '">' + m[1] + '</span>';
      } else if (m[2]) {
        out += '<span class="tok-kw">def</span> <span class="tok-fn">' + esc(m[2]) + '</span>';
      } else {
        out += '<span class="tok-fn">' + esc(m[3]) + '</span>';
      }
      last = m.index + m[0].length;
    }
    return out + esc(src.slice(last));
  }

  function highlight(code) {
    var re = PY_RE;
    var out = '';
    var last = 0;
    var m;
    re.lastIndex = 0;
    while ((m = re.exec(code))) {
      out += esc(code.slice(last, m.index));
      var cls = m[1] ? 'tok-com'
        : m[2] ? 'tok-str'
        : m[3] ? 'tok-kw'
        : m[4] ? 'tok-num'
        : m[5] ? 'tok-fn'
        : 'tok-punct';
      out += '<span class="' + cls + '">' + esc(m[0]) + '</span>';
      last = m.index + m[0].length;
    }
    return out + esc(code.slice(last));
  }

  // Trình chuyển đổi Python cơ bản -> JS an toàn để "Chạy thử" trực tiếp trong iframe sandbox
  function transpileSimplePython(pySrc, fnName) {
    var lines = String(pySrc || '').replace(/\r\n/g, '\n').split('\n');
    var out = [];
    var indentStack = [0];

    function closeBlocksTo(targetIndent) {
      while (indentStack.length > 1 && indentStack[indentStack.length - 1] > targetIndent) {
        indentStack.pop();
        out.push('}');
      }
    }

    function exprPyToJs(expr) {
      return expr
        .replace(/\bTrue\b/g, 'true')
        .replace(/\bFalse\b/g, 'false')
        .replace(/\bNone\b/g, 'null')
        .replace(/\band\b/g, '&&')
        .replace(/\bor\b/g, '||')
        .replace(/\bnot\s+/g, '!')
        .replace(/\blen\(([^)]+)\)/g, '($1).length')
        .replace(/\bsum\(([^)]+)\)/g, 'pySum($1)')
        .replace(/\bset\(([^)]+)\)/g, 'Array.from(new Set($1))')
        .replace(/\blist\(([^)]+)\)/g, 'Array.from($1)')
        .replace(/\bsorted\(([^,)]+),\s*reverse\s*=\s*(?:True|true)\)/g, '[...($1)].sort((a,b)=>b-a)')
        .replace(/\bsorted\(([^)]+)\)/g, '[...($1)].sort((a,b)=>a-b)')
        .replace(/\brange\(([^)]+)\)/g, 'pyRange($1)')
        .replace(/(\b[A-Za-z_]\w*|\))\s*\/\/\s*(\b[A-Za-z_0-9]+\b|\([^)]+\))/g, 'Math.trunc(($1)/($2))')
        .replace(/\bf"([^"]*)"/g, function (_, inner) {
          return '`' + inner.replace(/\{([^}]+)\}/g, '${$1}') + '`';
        });
    }

    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i];
      var stripped = raw.replace(/#.*$/, '');
      if (!stripped.trim()) continue;
      var indent = (raw.match(/^[ \t]*/) || [''])[0].replace(/\t/g, '    ').length;
      var trimmed = stripped.trim();

      if (/^import\s+|^from\s+/.test(trimmed)) {
        throw new Error('Trong sandbox trình duyệt không hỗ trợ import "' + trimmed + '".');
      }

      closeBlocksTo(indent);

      var m;
      if ((m = trimmed.match(/^def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*:$/))) {
        out.push('function ' + m[1] + '(' + m[2] + ') {');
        indentStack.push(indent + 1);
      } else if ((m = trimmed.match(/^if\s+(.+):$/))) {
        out.push('if (' + exprPyToJs(m[1]) + ') {');
        indentStack.push(indent + 1);
      } else if ((m = trimmed.match(/^elif\s+(.+):$/))) {
        out.push('else if (' + exprPyToJs(m[1]) + ') {');
        indentStack.push(indent + 1);
      } else if (/^else\s*:$/.test(trimmed)) {
        out.push('else {');
        indentStack.push(indent + 1);
      } else if ((m = trimmed.match(/^while\s+(.+):$/))) {
        out.push('while (' + exprPyToJs(m[1]) + ') {');
        indentStack.push(indent + 1);
      } else if ((m = trimmed.match(/^for\s+([A-Za-z_]\w*)\s+in\s+(.+):$/))) {
        out.push('for (const ' + m[1] + ' of ' + exprPyToJs(m[2]) + ') {');
        indentStack.push(indent + 1);
      } else if ((m = trimmed.match(/^return(?:\s+(.*))?$/))) {
        out.push('return ' + (m[1] ? exprPyToJs(m[1]) : '') + ';');
      } else if (/^(pass|break|continue)$/.test(trimmed)) {
        out.push(trimmed === 'pass' ? ';' : trimmed + ';');
      } else if ((m = trimmed.match(/^([A-Za-z_]\w*)\s*=\s*(.+)$/))) {
        out.push('var ' + m[1] + ' = ' + exprPyToJs(m[2]) + ';');
      } else {
        out.push(exprPyToJs(trimmed) + ';');
      }
    }
    closeBlocksTo(0);

    var helpers = [
      'function pyRange(a,b,c){var r=[];if(b===undefined){b=a;a=0;c=1;}else if(c===undefined){c=1;}if(c===0)return r;if(c>0){for(var i=a;i<b;i+=c)r.push(i);}else{for(var i=a;i>b;i+=c)r.push(i);}return r;}',
      'function pySum(arr){var s=0;for(var x of arr)s+=x;return s;}',
      'function print(){console.log.apply(console,arguments);}'
    ].join('\n');

    var tail = fnName ? '\n;return typeof ' + fnName + ' === "function" ? ' + fnName + ' : null;' : '';
    return helpers + '\n' + out.join('\n') + tail;
  }

  function runBrowserSandbox(payload) {
    return new Promise(function (resolve, reject) {
      var token = 'cs-' + Math.random().toString(36).slice(2);
      var frame = document.createElement('iframe');
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.setAttribute('aria-hidden', 'true');
      frame.style.cssText = 'position:absolute;width:0;height:0;border:0;left:-9999px;top:0;';
      var settled = false;

      var timer = setTimeout(function () { finish(null, 'timeout'); }, 3500);

      function finish(data, reason) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        window.removeEventListener('message', onMessage);
        if (frame.parentNode) frame.parentNode.removeChild(frame);
        if (reason === 'timeout') {
          reject(new Error('Mã chạy quá 3.5 giây và đã bị dừng (có thể có vòng lặp vô hạn).'));
        } else if (!data) {
          reject(new Error('Không nhận được kết quả từ sandbox.'));
        } else {
          resolve(data);
        }
      }

      function onMessage(e) {
        if (!e.data || e.data.token !== token) return;
        finish(e.data.payload, null);
      }

      function harness(msg, tok) {
        var logs = [];
        function fmt(v) {
          if (v === undefined) return 'None';
          if (typeof v === 'string') return v;
          try { return JSON.stringify(v); } catch (e) { return String(v); }
        }
        var fakeConsole = {
          log: function () { logs.push(Array.prototype.slice.call(arguments).map(fmt).join(' ')); },
          info: function () { logs.push(Array.prototype.slice.call(arguments).map(fmt).join(' ')); },
          warn: function () { logs.push(Array.prototype.slice.call(arguments).map(fmt).join(' ')); },
          error: function () { logs.push(Array.prototype.slice.call(arguments).map(fmt).join(' ')); }
        };
        var result = { logs: logs };
        try {
          var fn = new Function('console', msg.jsCode)(fakeConsole);
          if (msg.mode === 'exercise') {
            if (typeof fn !== 'function') {
              result.notFound = true;
            } else {
              result.results = msg.tests.map(function (t) {
                try {
                  var got = fn.apply(null, t.args || []);
                  return {
                    name: t.name,
                    visible: t.visible !== false,
                    input: t.input,
                    passed: fmt(got) === fmt(t.expected),
                    got: fmt(got),
                    expected: fmt(t.expected),
                    error: null
                  };
                } catch (err) {
                  return {
                    name: t.name,
                    visible: t.visible !== false,
                    input: t.input,
                    passed: false,
                    got: '',
                    expected: fmt(t.expected),
                    error: String((err && err.message) || err)
                  };
                }
              });
            }
          }
        } catch (err) {
          result.compileError = String((err && err.message) || err);
        }
        result.logs = logs;
        parent.postMessage({ token: tok, payload: result }, '*');
      }

      var jsCode = '';
      try {
        jsCode = transpileSimplePython(payload.code, payload.fnName);
      } catch (err) {
        resolve({ compileError: err.message, logs: [] });
        return;
      }

      var data = JSON.stringify({
        mode: payload.mode,
        jsCode: jsCode,
        tests: payload.tests || []
      }).replace(/<\//g, '<\\/');

      var srcdoc = '<!doctype html><meta charset="utf-8"><scr' + 'ipt>var MSG=' + data +
        ';var TOKEN=' + JSON.stringify(token) + ';(' + harness.toString() + ')(MSG, TOKEN);<\/script>';

      window.addEventListener('message', onMessage);
      frame.srcdoc = srcdoc;
      document.body.appendChild(frame);
    });
  }

  /* =========================================================
     4. Shell chung: Topbar, Subnav theo vai trò & Footer
     ========================================================= */
  var PAGE_NAV_GROUPS = {
    visitor: [
      { href: 'visitor-problem-overview.html', page: 'visitor-overview', label: 'Tổng quan bài tập' },
      { href: 'visitor-problem-statements.html', page: 'visitor-statements', label: 'Đề bài mẫu' },
      { href: 'visitor-topic-feedback.html', page: 'visitor-feedback', label: 'Góp ý chủ đề' }
    ],
    student: [
      { href: 'student-today.html', page: 'student-today', label: 'Hôm nay' },
      { href: 'student-learning-path.html', page: 'student-learning-path', label: 'Bài giảng' },
      { href: 'student-problem-list.html', page: 'student-problems', label: 'Luyện tập', group: 'practice' },
      { href: 'student-game.html', page: 'student-game', label: 'Trò chơi ôn luyện' },
      { href: 'student-attendance.html', page: 'student-attendance', label: 'Điểm danh' }
    ],
    teacher: [
      { href: 'teacher-problem-manage.html', page: 'teacher-problems', label: 'Bài tập & nội dung', group: 'content' },
      { href: 'teacher-attendance.html', page: 'teacher-attendance', label: 'Điểm danh' },
      { href: 'teacher-grading.html', page: 'teacher-grading', label: 'Chấm bài' },
      { href: 'teacher-dashboard.html', page: 'teacher-dashboard', label: 'Bảng điều khiển & phân tích' }
    ],
    admin: [
      { href: 'admin-dashboard.html', page: 'admin-dashboard', label: 'Bảng điều khiển Admin' },
      { href: 'admin-user-management.html', page: 'admin-users', label: 'Quản lý người dùng' },
      { href: 'admin-problem-config.html', page: 'admin-config', label: 'Cấu hình hệ thống' }
    ]
  };

    // Nhóm trang con của sinh viên: các nút liên quan được gom vào cùng một chỗ.
  var STUDENT_TAB_GROUPS = {
    practice: {
      label: 'Luyện tập',
      pages: ['student-problems', 'student-editor', 'student-results'],
      items: [
        { href: 'student-problem-list.html', page: 'student-problems', label: '📋 Danh sách bài tập' },
        { href: 'student-test-result.html', page: 'student-results', label: '🧪 Kết quả test' }
      ]
    }
  };

  var TEACHER_TAB_GROUPS = {
    content: {
      label: 'Bài tập & nội dung',
      pages: ['teacher-problems', 'teacher-tests', 'teacher-quiz-bank'],
      items: [
        { href: 'teacher-problem-manage.html', page: 'teacher-problems', label: '📋 Quản lý bài tập' },
        { href: 'teacher-test-case-build.html', page: 'teacher-tests', label: '🧪 Cấu hình bộ test' },
        { href: 'teacher-quiz-bank.html', page: 'teacher-quiz-bank', label: '📝 Ngân hàng câu hỏi' }
      ]
    }
  };

  function groupForPage(groups, pageId) {
    var found = null;
    Object.keys(groups).some(function (key) {
      if (groups[key].pages.indexOf(pageId) !== -1) {
        found = key;
        return true;
      }
      return false;
    });
    return found;
  }

  function studentGroupForPage(pageId) {
    return groupForPage(STUDENT_TAB_GROUPS, pageId);
  }

  function teacherGroupForPage(pageId) {
    return groupForPage(TEACHER_TAB_GROUPS, pageId);
  }

  function getActiveRoleGroup(pageId) {
    if (pageId.indexOf('visitor-') === 0) return 'visitor';
    if (pageId.indexOf('student-') === 0) return 'student';
    if (pageId.indexOf('teacher-') === 0) return 'teacher';
    if (pageId.indexOf('admin-') === 0) return 'admin';
    return state.role === 'guest' ? 'visitor' : state.role;
  }

  function renderChrome(pageId) {
    var topbar = $('#site-topbar');
    var subnav = $('#site-subnav');
    var footer = $('#site-footer');
    var user = currentUserForRole();
    var unreadCount = db.notifications.filter(function (n) { return n.unread; }).length;
    var roleGroup = getActiveRoleGroup(pageId);

    if (topbar) {
      topbar.innerHTML =
        '<div class="topbar-inner">' +
          '<a class="brand" href="index.html" title="Về trang tổng quan">' +
            '<span class="brand-mark">&lt;/&gt;</span>' +
            '<span class="brand-name">Codeskill</span>' +
            '<span class="brand-tag">Python LMS</span>' +
          '</a>' +
          '<span style="flex:1"></span>' +
          '<div class="top-actions">' +
            (state.role === 'student' && pageId !== 'student-today'
              ? treeTopbarHtml(user)
              : '<span class="pill streak" title="Chuỗi ngày học liên tiếp">🔥 ' + (user.streak || 12) + ' ngày</span>') +
            '<select id="demoRoleSelect" class="role-select" aria-label="Chuyển vai trò demo">' +
              '<option value="student"' + (state.role === 'student' ? ' selected' : '') + '>Vai trò: Sinh viên</option>' +
              '<option value="teacher"' + (state.role === 'teacher' ? ' selected' : '') + '>Vai trò: Giảng viên</option>' +
              '<option value="guest"' + (state.role === 'guest' ? ' selected' : '') + '>Vai trò: Khách</option>' +
              '<option value="admin"' + (state.role === 'admin' ? ' selected' : '') + '>Vai trò: Quản trị viên</option>' +
            '</select>' +
            '<a class="icon-link" href="notifications.html" title="Thông báo" aria-label="Thông báo">🔔' +
              (unreadCount ? '<span class="badge-dot"></span>' : '') +
            '</a>' +
            '<a class="icon-link" href="profile.html" title="Hồ sơ (' + esc(user.fullName) + ')">' +
              (user.avatar ? '<img class="icon-avatar" src="' + esc(user.avatar) + '" alt="' + esc(user.fullName) + '">' : esc(initials(user.fullName))) +
            '</a>' +
            '<a class="icon-link" href="settings.html" title="Cài đặt">⚙</a>' +
          '</div>' +
        '</div>';

      var topTreeBtn = $('#topbarTreeBtn');
      if (topTreeBtn) {
        topTreeBtn.addEventListener('click', function () {
          shakeTree($('.tree-scene', topTreeBtn));
          toast('🌿 Cây streak rung nhẹ — ' + treeInfoFor(currentUserForRole()).streak + ' ngày đều đặn!');
        });
      }

      $('#demoRoleSelect').addEventListener('change', function (e) {
        state.role = e.target.value;
        saveLS('codeskill_demo_role', state.role);
        if (state.role !== 'student' && state.previewStudentId) {
          state.previewStudentId = '';
          saveLS('codeskill_preview_student', '');
        }
        toast('Đã chuyển chế độ xem: ' + ROLE_LABELS[state.role] + ' (Demo không cần đăng nhập)');
        var roleHome = {
          student: 'student-today.html',
          teacher: 'teacher-dashboard.html',
          guest: 'visitor-problem-overview.html',
          admin: 'admin-dashboard.html'
        };
        var target = roleHome[state.role];
        if (target) {
          window.location.href = target;
        } else {
          renderPage();
        }
      });
    }

    if (subnav) {
      var groupItems = PAGE_NAV_GROUPS[roleGroup] || PAGE_NAV_GROUPS.student;
      var groupLabel = roleGroup === 'visitor' ? 'Khách'
        : roleGroup === 'teacher' ? 'Giảng viên'
        : roleGroup === 'admin' ? 'Quản trị'
        : 'Sinh viên';
      subnav.innerHTML =
        '<div class="subnav-inner">' +
          '<span class="subnav-label">' + esc(groupLabel) + ':</span>' +
          groupItems.map(function (item) {
            var active = pageId === item.page || (item.group && (studentGroupForPage(pageId) === item.group || teacherGroupForPage(pageId) === item.group)) ||
              (item.page === 'student-learning-path' && ['student-explain', 'student-quiz'].indexOf(pageId) !== -1);
            return '<a class="subnav-pill' + (active ? ' is-active' : '') + '" href="' + item.href + '">' + esc(item.label) + '</a>';
          }).join('') +
          '<span style="flex:1"></span>' +
          '<a class="subnav-pill' + (pageId === 'help' ? ' is-active' : '') + '" href="help.html">Hướng dẫn</a>' +
          '<a class="subnav-pill' + (pageId === 'profile' ? ' is-active' : '') + '" href="profile.html">Hồ sơ</a>' +
          '<a class="subnav-pill' + (pageId === 'settings' ? ' is-active' : '') + '" href="settings.html">Cài đặt</a>' +
        '</div>';

      var studentGroup = roleGroup === 'student' ? studentGroupForPage(pageId) : null;
      var teacherGroup = roleGroup === 'teacher' ? teacherGroupForPage(pageId) : null;
      var activeGroup = studentGroup ? STUDENT_TAB_GROUPS[studentGroup] : teacherGroup ? TEACHER_TAB_GROUPS[teacherGroup] : null;
      if (activeGroup) {
        subnav.innerHTML += '<div class="subnav-inner subnav-secondary">' +
          '<span class="subnav-label">' + esc(activeGroup.label) + ':</span>' +
          activeGroup.items.map(function (item) {
            var childActive = pageId === item.page || (item.page === 'student-problems' && pageId === 'student-editor');
            return '<a class="subnav-pill subnav-pill-sm' + (childActive ? ' is-active' : '') + '" href="' + item.href + '">' + esc(item.label) + '</a>';
          }).join('') +
        '</div>';
      }
    }

    updateThemeDecor();

    if (footer) {
      footer.innerHTML =
        '<div class="footer-inner">' +
          '<span><strong>Codeskill</strong> · LMS Lập trình Python cơ bản</span>' +
          '<span>Chế độ Demo (tạm bỏ đăng nhập) · ' +
            '<a href="visitor-problem-overview.html">Khách</a> · ' +
            '<a href="student-today.html">Sinh viên</a> · ' +
            '<a href="teacher-dashboard.html">Giảng viên</a> · ' +
            '<a href="admin-dashboard.html">Admin</a> · ' +
            '<a href="login.html">Auth UI</a>' +
          '</span>' +
        '</div>';
    }
  }

  /* =========================================================
     5. Render từng màn hình (25 tệp HTML)
     ========================================================= */
  function difficultyBadge(diff) {
    if (diff === 'Dễ') return '<span class="pill ok">Dễ</span>';
    if (diff === 'Trung bình') return '<span class="pill warn">Trung bình</span>';
    return '<span class="pill bad">Khó</span>';
  }

  function langBadge() {
    return '<span class="pill brand mono">Python 3</span>';
  }

  function renderHome(root) {
    var user = currentUserForRole();
    var isGuest = state.role === 'guest';
    var lessons = isGuest ? db.lessons.filter(function (l) { return l.isPublic; }) : db.lessons;
    var assignments = isGuest ? db.assignments.filter(function (a) { return a.isPublic; }) : db.assignments;
    var doneCount = db.doneLessons.length;
    var totalCount = db.lessons.length || 1;
    var pct = Math.round((doneCount / totalCount) * 100);

    root.innerHTML =
      '<div class="stack">' +
        '<div class="banner-notice">' +
          '<span>' + esc(db.siteConfig.announcement) + '</span>' +
          '<span class="pill brand">Chế độ Demo · Không cần đăng nhập</span>' +
        '</div>' +

        '<section class="hero-card">' +
          '<div class="hero-copy">' +
            '<span class="pill brand" style="margin-bottom:10px">' + esc(db.siteConfig.badge) + '</span>' +
            '<h1>' + esc(db.siteConfig.heroTitle) + '</h1>' +
            '<p>' + esc(db.siteConfig.heroSubtitle) + '</p>' +
            '<div class="btn-row">' +
              '<a class="btn btn-primary" href="student-code-explain.html">▶ Học bài Python tương tác</a>' +
              '<a class="btn btn-dark" href="student-code-editor.html">⌨ Mở VS Code Web IDE</a>' +
              '<a class="btn btn-ghost" href="student-problem-list.html">📚 Kho bài tập (' + assignments.length + ')</a>' +
            '</div>' +
          '</div>' +
          '<div class="goal-box">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
              '<span class="xs dim" style="font-weight:700;text-transform:uppercase">Tiến độ khóa Python</span>' +
              '<span class="xs" style="font-weight:700;color:var(--ok)">' + doneCount + '/' + totalCount + ' bài (' + pct + '%)</span>' +
            '</div>' +
            '<div class="progress-track"><span style="width:' + pct + '%"></span></div>' +
            '<p class="small muted" style="margin:10px 0 0">Xin chào <b>' + esc(user.fullName) + '</b> (' + esc(ROLE_LABELS[state.role]) + '). Hoàn thành thêm 1 bài để giữ chuỗi học tập!</p>' +
          '</div>' +
        '</section>' +

        '<div class="grid-3">' +
          '<div class="stack" style="grid-column:span 2">' +
            '<section class="card">' +
              '<div class="card-head">' +
                '<div><div class="kicker">Lộ trình môn học</div><h2>Bài giảng Python cơ bản (' + lessons.length + ')</h2></div>' +
                (isGuest ? '<span class="pill warn">Khách chỉ xem bài Public</span>' : '<a class="btn btn-ghost btn-sm" href="student-learning-path.html">Lộ trình học →</a>') +
              '</div>' +
              '<div class="grid-2">' +
                lessons.map(function (les) {
                  return '<article class="card card-sm" style="box-shadow:none;background:var(--card-2)">' +
                    '<div style="display:flex;justify-content:space-between;gap:6px;margin-bottom:8px;flex-wrap:wrap">' +
                      '<span class="pill brand">' + esc(les.topic) + '</span>' +
                      '<span class="pill ' + (les.theme === 'rpg' ? 'rpg' : '') + '">' + (les.theme === 'rpg' ? '⚔️ RPG Quest' : '📘 Chuẩn') + '</span>' +
                    '</div>' +
                    '<h3>' + esc(les.title) + '</h3>' +
                    '<p class="small muted" style="margin:0 0 12px">' + esc(les.summary) + '</p>' +
                    '<button type="button" class="btn btn-primary btn-sm" data-open-lesson="' + esc(les.id) + '">Vào học & giải thích từng dòng →</button>' +
                  '</article>';
                }).join('') +
              '</div>' +
            '</section>' +

            '<section class="card">' +
              '<div class="card-head">' +
                '<div><div class="kicker">Thực hành chấm tự động</div><h2>Bài tập Python</h2></div>' +
                '<a class="btn btn-ghost btn-sm" href="student-problem-list.html">Xem tất cả →</a>' +
              '</div>' +
              '<div class="stack" style="gap:10px">' +
                assignments.map(function (ass) {
                  return '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px;border:1px solid var(--line);border-radius:11px;flex-wrap:wrap">' +
                    '<div style="min-width:220px;flex:1">' +
                      '<div class="btn-row" style="margin-bottom:4px">' +
                        '<strong>' + esc(ass.title) + '</strong>' +
                        difficultyBadge(ass.difficulty) +
                        langBadge(ass.language) +
                      '</div>' +
                      '<div class="small muted">' + esc(ass.statement) + '</div>' +
                    '</div>' +
                    '<button type="button" class="btn btn-primary btn-sm" data-open-ass="' + esc(ass.id) + '">Giải trên IDE</button>' +
                  '</div>';
                }).join('') +
              '</div>' +
            '</section>' +
          '</div>' +

          '<aside class="stack">' +
            '<section class="card">' +
              '<div class="kicker">Lịch học</div>' +
              '<h2 style="margin-bottom:12px">Lịch học & Phòng trực tuyến</h2>' +
              '<div class="stack" style="gap:10px">' +
                db.schedules.map(function (s) {
                  return '<div style="padding:11px;border-radius:10px;background:var(--card-2);border:1px solid var(--line)">' +
                    '<strong>' + esc(s.title) + '</strong>' +
                    '<div class="small" style="color:var(--brand);margin-top:3px">📅 ' + esc(s.date) + '</div>' +
                    '<div class="xs dim" style="margin-top:2px">🎥 ' + esc(s.room) + '</div>' +
                  '</div>';
                }).join('') +
                '<button type="button" class="btn btn-ok" id="joinMeetBtn">🎥 Tham gia Lớp học Online</button>' +
              '</div>' +
            '</section>' +

          '</aside>' +
        '</div>' +
      '</div>';

    $$('[data-open-lesson]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        saveLS('codeskill_selected_lesson', btn.getAttribute('data-open-lesson'));
        window.location.href = 'student-code-explain.html';
      });
    });
    $$('[data-open-ass]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        saveLS('codeskill_selected_assignment', btn.getAttribute('data-open-ass'));
        window.location.href = 'student-code-editor.html';
      });
    });
    var meetBtn = $('#joinMeetBtn', root);
    if (meetBtn) meetBtn.addEventListener('click', function () { toast('Đang kết nối phòng học trực tuyến Codeskill Meet...'); });
  }

  /* ---------------- VISITOR (3 screens) ---------------- */
  function renderVisitorOverview(root) {
    var pubProblems = db.assignments.filter(function (a) { return a.isPublic; });
    var pyCount = pubProblems.filter(function (a) { return a.language === 'python'; }).length;

    root.innerHTML =
      '<div class="stack">' +
        '<section class="card">' +
          '<div class="card-head">' +
            '<div><div class="kicker">Khách tham quan · Xem công khai</div><h1>Tổng quan Thư viện Bài tập Python</h1></div>' +
          '</div>' +
          '<p class="muted">Thư viện bài tập được thiết kế cho môn Nhập môn Lập trình với trọng tâm là <strong>Python cơ bản</strong>, chấm tự động bằng bộ kiểm thử Python.</p>' +
          '<div class="grid-4" style="margin-top:16px">' +
            '<div class="card stat-card"><div class="stat-icon">🐍</div><div><div class="stat-value">' + pyCount + '</div><div class="stat-label">Bài Python công khai</div></div></div>' +
            '<div class="card stat-card"><div class="stat-icon">📘</div><div><div class="stat-value">' + db.lessons.length + '</div><div class="stat-label">Bài giảng Python</div></div></div>' +
            '<div class="card stat-card"><div class="stat-icon">📚</div><div><div class="stat-value">' + db.systemConfig.topics.length + '</div><div class="stat-label">Chủ đề nền tảng</div></div></div>' +
            '<div class="card stat-card"><div class="stat-icon">💬</div><div><div class="stat-value">' + db.topicFeedback.length + '</div><div class="stat-label">Góp ý chủ đề</div></div></div>' +
          '</div>' +
        '</section>' +

        '<section class="card">' +
          '<h2 style="margin-bottom:12px">Danh mục chủ đề Python cơ bản</h2>' +
          '<div class="grid-3">' +
            db.systemConfig.topics.map(function (topic) {
              var count = pubProblems.filter(function (a) { return a.topic === topic; }).length;
              return '<div class="card card-sm" style="background:var(--card-2);box-shadow:none">' +
                '<strong>' + esc(topic) + '</strong>' +
                '<div class="small muted" style="margin-top:4px">' + count + ' bài tập công khai</div>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</section>' +
      '</div>';
  }

  function renderVisitorStatements(root) {
    var pubProblems = db.assignments.filter(function (a) { return a.isPublic; });
    root.innerHTML =
      '<div class="stack">' +
        '<section class="card">' +
          '<div class="card-head">' +
            '<div><div class="kicker">Khách tham quan</div><h1>Đề bài mẫu & Yêu cầu đầu vào / đầu ra</h1></div>' +
          '</div>' +
          '<div class="stack" style="gap:14px">' +
            pubProblems.map(function (p) {
              var visibleTests = (p.testCases || []).filter(function (t) { return t.visible !== false; });
              return '<article class="card card-sm" style="background:var(--card-2);box-shadow:none">' +
                '<div class="card-head" style="margin-bottom:8px">' +
                  '<div><strong>' + esc(p.title) + '</strong> <span class="xs dim">· ' + esc(p.topic) + '</span></div>' +
                  '<div class="btn-row">' + difficultyBadge(p.difficulty) + langBadge(p.language) + '</div>' +
                '</div>' +
                '<p class="small muted" style="margin:0 0 10px">' + esc(p.statement) + '</p>' +
                '<div class="small mono" style="padding:8px 10px;background:#fff;border:1px solid var(--line);border-radius:8px;margin-bottom:10px">Ví dụ: ' + esc(p.sampleIo) + '</div>' +
                '<div class="code-lines" style="max-height:170px">' +
                  p.starterCode.split('\n').map(function (ln, idx) {
                    return '<div class="cl"><span class="ln">' + (idx + 1) + '</span><span class="src">' + (highlight(ln, p.language) || ' ') + '</span></div>';
                  }).join('') +
                '</div>' +
                '<div class="xs dim" style="margin-top:8px">Số ca kiểm thử công khai: ' + visibleTests.length + ' · Hỗ trợ chấm tự động</div>' +
              '</article>';
            }).join('') +
          '</div>' +
        '</section>' +
      '</div>';
  }

  function renderVisitorFeedback(root) {
    root.innerHTML =
      '<div class="grid-2">' +
        '<section class="card">' +
          '<div class="kicker">Khách tham quan · C/R</div>' +
          '<h1>Góp ý chủ đề lập trình mới</h1>' +
          '<p class="muted small">Đề xuất chủ đề Python hoặc bài tập thực hành bạn muốn hệ thống bổ sung.</p>' +
          '<form id="topicFeedbackForm" style="margin-top:14px">' +
            '<div class="field"><label for="fbAuthor">Tên của bạn</label><input id="fbAuthor" class="input" placeholder="Ví dụ: Nguyễn Văn A" maxlength="60"></div>' +
            '<div class="field"><label for="fbTopic">Tên chủ đề đề xuất *</label><input id="fbTopic" class="input" required placeholder="Ví dụ: Xử lý file văn bản trong Python" maxlength="100"></div>' +
            '<div class="field"><label for="fbDesc">Nội dung chi tiết *</label><textarea id="fbDesc" class="input" rows="3" required placeholder="Mô tả dạng bài tập hoặc ví dụ mong muốn..." maxlength="600"></textarea></div>' +
            '<button type="submit" class="btn btn-primary">Gửi góp ý chủ đề</button>' +
          '</form>' +
        '</section>' +
        '<section class="card">' +
          '<div class="card-head"><div><div class="kicker">Danh sách đề xuất</div><h2>Góp ý đã ghi nhận</h2></div><span class="pill brand">' + db.topicFeedback.length + ' mục</span></div>' +
          '<div id="topicFeedbackList" class="stack" style="gap:10px"></div>' +
        '</section>' +
      '</div>';

    function drawList() {
      $('#topicFeedbackList', root).innerHTML = db.topicFeedback.map(function (item) {
        return '<div style="padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--card-2)">' +
          '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center">' +
            '<strong>' + esc(item.topicName) + '</strong>' +
            '<span class="pill ' + (item.status === 'planned' ? 'ok' : 'warn') + '">' + (item.status === 'planned' ? 'Đã lên kế hoạch' : 'Chờ xem xét') + '</span>' +
          '</div>' +
          '<p class="small muted" style="margin:6px 0">' + esc(item.description) + '</p>' +
          '<div class="xs dim">Bởi ' + esc(item.authorName) + ' · ' + esc(relativeTime(item.createdAt)) + '</div>' +
        '</div>';
      }).join('');
    }
    drawList();

    apiFetch('/api/topic-feedback').then(function (data) {
      if (Array.isArray(data.items) && data.items.length) {
        db.topicFeedback = data.items;
        saveDB();
        drawList();
      }
    }).catch(function () { /* offline fallback */ });

    $('#topicFeedbackForm', root).addEventListener('submit', function (e) {
      e.preventDefault();
      var payload = {
        authorName: $('#fbAuthor', root).value.trim() || 'Khách tham quan',
        topicName: $('#fbTopic', root).value.trim(),
        description: $('#fbDesc', root).value.trim()
      };
      apiFetch('/api/topic-feedback', { method: 'POST', body: payload })
        .then(function (res) {
          db.topicFeedback.unshift(res.item);
          saveDB();
          drawList();
          e.target.reset();
          toast('Đã gửi góp ý chủ đề lên máy chủ!');
        })
        .catch(function () {
          db.topicFeedback.unshift({
            id: Date.now(),
            topicName: payload.topicName,
            description: payload.description,
            authorName: payload.authorName,
            status: 'pending',
            createdAt: new Date().toISOString()
          });
          saveDB();
          drawList();
          e.target.reset();
          toast('Đã lưu góp ý chủ đề (chế độ Demo).');
        });
    });
  }

  /* ---------------- STUDENT (5 screens) ---------------- */
  function renderStudentDashboard(root) {
    var user = currentUserForRole();
    var done = db.doneLessons.length;
    var total = db.lessons.length || 1;
    var pct = Math.round((done / total) * 100);
    var mySubs = db.submissions.filter(function (s) {
      return (s.studentEmail && s.studentEmail === user.email) || (s.studentName && s.studentName === user.fullName);
    }).slice(0, 5);
    var pathLessons = db.lessons.filter(function (l) { return db.doneLessons.indexOf(l.id) === -1; });
    if (!pathLessons.length) pathLessons = db.lessons.slice();
    pathLessons = pathLessons.slice(0, 3);
    var nextLesson = pathLessons[0] || db.lessons[0];


    root.innerHTML =
      '<div class="stack">' +
        '<div class="grid-4">' +
          '<div class="card stat-card"><div class="stat-icon">📈</div><div><div class="stat-value">' + pct + '%</div><div class="stat-label">Tiến độ Python</div><div class="stat-delta">' + done + '/' + total + ' bài giảng</div></div></div>' +
          '<div class="card stat-card"><div class="stat-icon">🔥</div><div><div class="stat-value">' + (user.streak || 12) + '</div><div class="stat-label">Chuỗi ngày học</div><div class="stat-delta">Kỉ lục: 14 ngày</div></div></div>' +
          '<div class="card stat-card"><div class="stat-icon">⚡</div><div><div class="stat-value">' + (user.xp || 1450) + '</div><div class="stat-label">Điểm XP</div><div class="stat-delta">+120 XP mỗi bài</div></div></div>' +
          '<div class="card stat-card"><div class="stat-icon">🧪</div><div><div class="stat-value">' + db.submissions.length + '</div><div class="stat-label">Bài đã nộp</div><div class="stat-delta">Python 3</div></div></div>' +
        '</div>' +

        '<section class="card">' +
          '<div class="card-head">' +
            '<div><div class="kicker">Lộ trình môn học</div><h2>Bài giảng & Lộ trình Python</h2></div>' +
            '<a class="btn btn-ghost btn-sm" href="student-learning-path.html">Mở trang Bài giảng →</a>' +
          '</div>' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">' +
            '<span class="xs dim">Đã hoàn thành ' + done + '/' + total + ' bài giảng</span>' +
            '<span class="xs" style="font-weight:700;color:var(--ok)">' + pct + '%</span>' +
          '</div>' +
          '<div class="progress-track" style="margin-bottom:12px"><span style="width:' + pct + '%"></span></div>' +
          '<div class="path-mini-list">' +
            pathLessons.map(function (les, idx) {
              var isDone = db.doneLessons.indexOf(les.id) !== -1;
              return '<div class="path-mini-row' + (idx === 0 && !isDone ? ' is-next' : '') + '">' +
                '<div class="path-mini-mark">' + (isDone ? '✓' : idx === 0 ? '▶' : (idx + 1)) + '</div>' +
                '<div style="flex:1;min-width:0">' +
                  '<div class="xs dim">' + esc(les.chapter || 'Chương bổ sung') + '</div>' +
                  '<strong class="small">' + esc(les.title) + '</strong>' +
                  '<div class="xs dim">' + esc(les.topic) + ' · ⏱ ' + esc(les.duration || '20 phút') + '</div>' +
                '</div>' +
                (isDone ? '<span class="pill ok">Đã học</span>' : idx === 0 ? '<span class="pill warn">Tiếp theo</span>' : '<span class="pill">Chờ học</span>') +
                '<button type="button" class="btn btn-ghost btn-sm" data-dash-lesson="' + esc(les.id) + '">Lý thuyết</button>' +
              '</div>';
            }).join('') +
          '</div>' +
          (nextLesson ? '<div class="btn-row" style="margin-top:12px"><button type="button" class="btn btn-primary btn-sm" data-dash-lesson="' + esc(nextLesson.id) + '">▶ Học bài tiếp theo: ' + esc(nextLesson.title) + '</button></div>' : '') +
        '</section>' +

        '<div class="grid-2">' +
          '<section class="card">' +
            '<div class="card-head"><div><div class="kicker">Bài nộp gần đây</div><h2>Kết quả thực hành của bạn</h2></div><a class="btn btn-ghost btn-sm" href="student-test-result.html">Xem kết quả →</a></div>' +
            '<div class="stack" style="gap:8px">' +
              (mySubs.length ? mySubs.map(function (s) {
                return '<div style="display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border:1px solid var(--line);border-radius:10px">' +
                  '<div><strong>' + esc(s.assignmentTitle) + '</strong><div class="xs dim">' + esc(s.language.toUpperCase()) + ' · ' + esc(relativeTime(s.createdAt)) + '</div></div>' +
                  '<span class="pill ' + (s.score === 100 ? 'ok' : 'warn') + '">' + s.score + 'đ (' + s.passed + '/' + s.total + ')</span>' +
                '</div>';
              }).join('') : '<p class="small muted" style="margin:0">Bạn chưa nộp bài nào. Hãy bắt đầu từ lộ trình hoặc kho bài tập.</p>') +
            '</div>' +
          '</section>' +

          '<section class="card">' +
            '<div class="card-head"><div><div class="kicker">Ghi chú cá nhân</div><h2>Đồng bộ với IDE (notes.md)</h2></div><span class="xs dim" id="dashNoteStatus">Đã lưu</span></div>' +
            '<textarea id="dashNotes" class="input mono" rows="6">' + esc(db.notes) + '</textarea>' +
          '</section>' +
        '</div>' +
      '</div>';

    $('#dashNotes', root).addEventListener('input', function (e) {
      db.notes = e.target.value;
      saveDB();
      $('#dashNoteStatus', root).textContent = 'Đã lưu tự động';
    });

    $$('[data-dash-lesson]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.selectedLessonId = btn.getAttribute('data-dash-lesson');
        state.activeDebugStep = 0;
        saveLS('codeskill_selected_lesson', state.selectedLessonId);
        window.location.href = 'student-code-explain.html';
      });
    });
  }

  function renderStudentToday(root) {
    var user = currentUserForRole();
    var lessons = db.lessons.slice();
    var students = db.users.filter(function (u) { return u.role === 'student'; });
    var mySubs = db.submissions.filter(function (s) {
      return (s.studentEmail && s.studentEmail === user.email) || (s.studentName && s.studentName === user.fullName);
    });
    var pendingAssignments = db.assignments.filter(function (a) {
      return !mySubs.some(function (s) { return s.problemId === a.id || s.assignmentTitle === a.title; });
    });
    var todayChapters = orderedChapters();
    var pendingRead = [];
    var pendingReadLocked = false;
    for (var ci = 0; ci < todayChapters.length; ci++) {
      var readChapter = todayChapters[ci];
      var chapterLessons = lessons.filter(function (l) { return (l.chapter || 'Chương bổ sung') === readChapter; });
      var unreadLessons = chapterLessons.filter(function (l) { return lessonScrollPercent(readChapter, l.id) < 90; });
      if (unreadLessons.length) {
        pendingRead = unreadLessons;
        pendingReadLocked = !isChapterUnlocked(readChapter);
        break;
      }
      if (ci < todayChapters.length - 1) {
        var nextReadChapter = todayChapters[ci + 1];
        pendingRead = lessons.filter(function (l) { return (l.chapter || 'Chương bổ sung') === nextReadChapter; });
        pendingReadLocked = !isChapterUnlocked(nextReadChapter);
        break;
      }
    }
    var pendingQuiz = orderedChapters().filter(function (ch) {
      return isChapterUnlocked(ch) && quizForChapter(ch) && !quizResultFor(ch);
    });
    var todayLabel = new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit' });

    function todayList(items, type) {
      if (!items.length) return '<div class="today-empty">✓ Đã xong — không còn việc nào.</div>';
      var attr = type === 'assignment' ? 'data-today-assign' : type === 'quiz' ? 'data-go-quiz' : 'data-path-lesson';
      return '<div class="today-list">' + items.slice(0, 4).map(function (item) {
        var id = type === 'quiz' ? item : item.id;
        var label = type === 'assignment' ? item.title : type === 'quiz' ? item : item.title;
        var locked = type === 'lesson' && !isChapterUnlocked(item.chapter || 'Chương bổ sung');
        return '<button type="button" class="today-item" ' + attr + '="' + esc(id) + '" title="' + (locked ? 'Chương đang khóa — bấm để làm bài kiểm tra mở khóa' : '') + '"><span>' + esc(label) + (locked ? ' 🔒' : '') + '</span><span class="today-arrow">→</span></button>';
      }).join('') + '</div>' + (items.length > 4 ? '<div class="xs dim" style="margin-top:6px">+' + (items.length - 4) + ' mục khác</div>' : '') +
        (type === 'lesson' && pendingReadLocked ? '<div class="xs dim" style="margin-top:6px">🔒 Chương này chờ bài kiểm tra chương trước — bấm vào bài để làm bài kiểm tra mở khóa.</div>' : '');
    }

    function openTodayLesson(id) {
      var lesson = lessons.find(function (l) { return l.id === id; });
      var chapter = lesson ? (lesson.chapter || 'Chương bổ sung') : '';
      if (chapter && !isChapterUnlocked(chapter)) {
        var list = orderedChapters();
        var idx = list.indexOf(chapter);
        var gate = null;
        for (var i = idx - 1; i >= 0; i--) {
          if (quizForChapter(list[i]) && !quizResultFor(list[i])) { gate = list[i]; break; }
        }
        if (!gate && idx > 0) gate = list[idx - 1];
        if (gate) {
          state.quizChapter = gate;
          saveLS('codeskill_quiz_chapter', state.quizChapter);
          window.location.href = 'student-quiz.html';
          return;
        }
      }
      openPathLesson(id);
    }

    root.innerHTML =
      '<div class="stack">' +
        '<section class="card today-card">' +
          '<div class="card-head"><div><div class="kicker">Hôm nay · ' + esc(todayLabel) + '</div><h1 style="margin:4px 0 0">Việc học hôm nay</h1></div><span class="pill brand">Xin chào ' + esc(user.fullName) + '</span></div>' +
          '<div class="today-layout">' +
            '<div class="grid-3 today-grid">' +
              '<div class="today-col"><div class="today-title">🧪 Bài phải làm <span class="pill warn">' + pendingAssignments.length + '</span></div>' + todayList(pendingAssignments, 'assignment') + '</div>' +
              '<div class="today-col"><div class="today-title">📖 Bài phải đọc <span class="pill warn">' + pendingRead.length + '</span></div>' + todayList(pendingRead, 'lesson') + '</div>' +
              '<div class="today-col"><div class="today-title">📝 Trắc nghiệm phải làm <span class="pill warn">' + pendingQuiz.length + '</span></div>' + todayList(pendingQuiz, 'quiz') + '</div>' +
            '</div>' +
            '<div class="today-streak">' +
              '<div class="today-title">🔥 Daily streak <span class="pill ' + (treeInfoFor(user).fruit ? 'ok' : 'warn') + '">' + treeInfoFor(user).streak + ' ngày</span></div>' +
              '<div class="today-tree-shake" data-shake-tree title="Bấm để rung cây">' + treeArt(treeInfoFor(user)) + '</div>' +
              '<div class="tree-growth"><div class="progress-track"><span class="ok" style="width:' + treeInfoFor(user).percent + '%"></span></div><div class="tree-growth-meta"><span>' + esc(treeInfoFor(user).label) + '</span><strong>' + treeInfoFor(user).percent + '%</strong></div></div>' +
              treeThemeGreetingHtml() +
              '<p class="xs dim" style="margin:6px 0 8px">Hoàn thành bài tập được giao để cây lớn thêm một chút. Đi đều mỗi ngày, đi hết lộ trình cây sẽ ra quả.</p>' +
              '<div class="btn-row"><button type="button" class="btn btn-ghost btn-sm" data-shake-tree>🌿 Rung cây</button><button type="button" class="btn btn-ghost btn-sm" data-water-tree>💧 Tưới cây</button></div>' +
              '<div class="tree-board">' +
                '<div class="tree-board-head"><span>🏆 Bảng xếp hạng cây</span><span class="xs dim">' + students.length + ' sinh viên</span></div>' +
                '<div class="tree-board-list">' +
                  (function () {
                    var ranked = students.map(function (u) {
                      var info = treeInfoFor(u);
                      var stage = info.score >= 25 ? 4 : info.score >= 14 ? 3 : info.score >= 7 ? 2 : info.score >= 3 ? 1 : 0;
                      var icons = ['🌰', '🌱', '🪴', '🌳', '🌳'];
                      return { user: u, score: info.score, streak: info.streak, icon: icons[stage] + (info.score >= 40 ? '🍎' : '') };
                    }).sort(function (a, b) {
                      if (b.score !== a.score) return b.score - a.score;
                      if (b.streak !== a.streak) return b.streak - a.streak;
                      return String(a.user.fullName).localeCompare(String(b.user.fullName), 'vi');
                    });
                    var myRank = ranked.findIndex(function (row) { return row.user.id === user.id; }) + 1;
                    var visible = state.treeBoardExpanded ? ranked : ranked.slice(0, 3);
                    return '<div class="tree-board-me">Bạn đang xếp hạng <b>#' + (myRank || '-') + '</b> với ' + treeInfoFor(user).score + ' điểm tăng trưởng</div>' +
                      visible.map(function (row, idx) {
                        return '<div class="tree-board-row' + (row.user.id === user.id ? ' is-me' : '') + '">' +
                          '<span class="tree-board-rank">' + (idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : '#' + (idx + 1)) + '</span>' +
                          '<span class="tree-board-icon">' + row.icon + '</span>' +
                          '<span class="tree-board-name">' + esc(row.user.fullName) + '</span>' +
                          '<span class="tree-board-score">' + row.score + '</span>' +
                        '</div>';
                      }).join('') +
                      (ranked.length > 3
                        ? '<button type="button" class="tree-board-toggle" data-tree-board-toggle>' + (state.treeBoardExpanded ? 'Thu gọn ▲' : 'Xem tất cả ' + ranked.length + ' bạn ▼') + '</button>'
                        : '');
                  })() +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</section>' +
      '</div>';

    bindTreeInteractions(root);
    mountTreeVfx(root);
    $$('[data-path-lesson]', root).forEach(function (btn) {
      btn.addEventListener('click', function () { openTodayLesson(btn.getAttribute('data-path-lesson')); });
    });
    $$('[data-today-assign]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        saveLS('codeskill_selected_assignment', btn.getAttribute('data-today-assign'));
        window.location.href = 'student-code-editor.html';
      });
    });
    $$('[data-go-quiz]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.quizChapter = btn.getAttribute('data-go-quiz');
        saveLS('codeskill_quiz_chapter', state.quizChapter);
        window.location.href = 'student-quiz.html';
      });
    });
    var toggle = $('[data-tree-board-toggle]', root);
    if (toggle) {
      toggle.addEventListener('click', function () {
        state.treeBoardExpanded = !state.treeBoardExpanded;
        renderStudentToday(root);
      });
    }
  }

  function openPathLesson(id) {
    state.selectedLessonId = id;
    state.activeDebugStep = 0;
    saveLS('codeskill_selected_lesson', id);
    window.location.href = 'student-code-explain.html';
  }

  function renderStudentLearningPath(root) {
    var lessons = db.lessons.slice();
    var chapters = [];
    lessons.forEach(function (les) {
      var name = les.chapter || 'Chương bổ sung';
      if (chapters.indexOf(name) === -1) chapters.push(name);
    });
    var done = db.doneLessons.length;
    var pct = Math.round((done / (lessons.length || 1)) * 100);
    var nextLesson = lessons.filter(function (l) {
      return db.doneLessons.indexOf(l.id) === -1 && isChapterUnlocked(l.chapter || 'Chương bổ sung');
    })[0] || lessons[0];

    root.innerHTML =
      '<div class="stack">' +
        '<section class="card">' +
          '<div class="card-head">' +
            '<div><div class="kicker">Giáo trình Python cơ bản</div><h2>Bài giảng</h2></div>' +
            (nextLesson ? '<button type="button" class="btn btn-primary btn-sm" data-path-lesson="' + esc(nextLesson.id) + '">▶ Học bài tiếp theo</button>' : '') +
          '</div>' +
          '<div class="toolbar">' +
            '<input id="pathSearch" class="input search-box" type="search" placeholder="Tìm bài giảng hoặc chủ đề..." value="' + esc(state.pathSearch) + '">' +
            '<select id="pathStatus" class="input">' +
              '<option value="all"' + (state.pathStatus === 'all' ? ' selected' : '') + '>Trạng thái: Tất cả</option>' +
              '<option value="todo"' + (state.pathStatus === 'todo' ? ' selected' : '') + '>Chưa đọc</option>' +
              '<option value="done"' + (state.pathStatus === 'done' ? ' selected' : '') + '>Đã đọc xong</option>' +
            '</select>' +
          '</div>' +
          '<div id="pathChapters" class="book-frame"></div>' +
        '</section>' +
      '</div>';

    function drawBook() {
      var q = state.pathSearch.trim().toLowerCase();
      var html = '';
      chapters.forEach(function (chapter) {
        var items = lessons.filter(function (les) {
          return (les.chapter || 'Chương bổ sung') === chapter && (!q || (les.title + ' ' + les.topic).toLowerCase().indexOf(q) !== -1);
        }).filter(function (les) {
          if (state.pathStatus === 'all') return true;
          var read = lessonScrollPercent(chapter, les.id) >= 90;
          return state.pathStatus === 'done' ? read : !read;
        });
        if (!items.length) return;
        var chapterLocked = !isChapterUnlocked(chapter);
        var chapterQuiz = quizForChapter(chapter);
        var chapterResult = quizResultFor(chapter);
        var readPct = readingPercent(chapter);
        var target = readingTarget();
        var minutes = readingMinutes(chapter);
        var minutePct = Math.min(100, Math.round((readingSeconds(chapter) / (target * 60)) * 100));
        var readCount = items.filter(function (les) { return lessonScrollPercent(chapter, les.id) >= 90; }).length;
        html += '<div class="book-chapter' + (chapterLocked ? ' is-locked' : '') + '">' +
          '<div class="book-chapter-head">' +
            '<div><h3 style="margin:0">' + (chapterLocked ? '🔒 ' : '📘 ') + esc(chapter) + '</h3>' +
              '<div class="xs dim" style="margin-top:4px">' + items.length + ' bài · đã đọc xong ' + readCount + '/' + items.length + '</div></div>' +
            '<div class="btn-row">' +
              (chapterQuiz
                ? (chapterResult
                    ? '<span class="pill ok">📝 Đã đạt ' + chapterResult.score + '/10</span><button type="button" class="btn btn-ghost btn-sm" data-go-quiz="' + esc(chapter) + '">Xem kết quả</button>'
                    : '<button type="button" class="btn btn-dark btn-sm" data-go-quiz="' + esc(chapter) + '"' + (chapterLocked ? ' disabled' : '') + '>📝 Làm bài kiểm tra</button>')
                : '<span class="pill">Chưa có bài kiểm tra</span>') +
            '</div>' +
          '</div>' +
          '<div class="reading-bars" style="margin-bottom:10px">' +
            '<div class="reading-bar-row"><span class="xs dim" style="min-width:94px">% đọc chương</span><div class="progress-track" style="flex:1"><span class="ok" style="width:' + readPct + '%"></span></div><strong class="xs">' + readPct + '%</strong></div>' +
            '<div class="reading-bar-row"><span class="xs dim" style="min-width:94px">Phút đọc chương</span><div class="progress-track" style="flex:1"><span class="warn" style="width:' + minutePct + '%"></span></div><strong class="xs">' + minutes + '/' + target + ' phút</strong></div>' +
          '</div>' +
          (chapterLocked ? '<div class="alert warn" style="margin-bottom:10px">🔒 Đạt tối thiểu 5/10 bài kiểm tra chương trước để mở khóa chương này.</div>' : '') +
          '<div class="book-rows">' +
            items.map(function (les) {
              var scroll = lessonScrollPercent(chapter, les.id);
              var status = chapterLocked ? '🔒 Chưa mở' : scroll >= 90 ? '✓ Đã đọc xong' : scroll > 0 ? 'Đang đọc - ' + scroll + '%' : 'Chưa đọc';
              var cls = chapterLocked ? ' is-locked' : scroll >= 90 ? ' is-read' : scroll > 0 ? ' is-reading' : '';
              return '<button type="button" class="book-row' + cls + '" ' + (chapterLocked ? 'disabled' : 'data-path-lesson="' + esc(les.id) + '"') + '>' +
                '<span class="book-row-main"><strong>' + esc(les.title) + '</strong><span class="xs dim">' + esc(les.topic) + ' · ⏱ ' + esc(les.duration || '20 phút') + '</span></span>' +
                '<span class="pill ' + (scroll >= 90 ? 'ok' : scroll > 0 ? 'warn' : '') + '">' + status + '</span>' +
              '</button>';
            }).join('') +
          '</div>' +
        '</div>';
      });

      $('#pathChapters', root).innerHTML = html || '<p class="muted small" style="padding:8px">Không có bài giảng phù hợp.</p>';
    }

    function openLesson(id) {
      state.selectedLessonId = id;
      state.activeDebugStep = 0;
      saveLS('codeskill_selected_lesson', id);
      window.location.href = 'student-code-explain.html';
    }

    drawBook();
    $('#pathSearch', root).addEventListener('input', function (e) { state.pathSearch = e.target.value; drawBook(); });
    $('#pathStatus', root).addEventListener('change', function (e) { state.pathStatus = e.target.value; drawBook(); });

    $$('[data-path-lesson]', root).forEach(function (btn) {
      btn.addEventListener('click', function () { openLesson(btn.getAttribute('data-path-lesson')); });
    });
    $$('[data-go-quiz]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.quizChapter = btn.getAttribute('data-go-quiz');
        saveLS('codeskill_quiz_chapter', state.quizChapter);
        window.location.href = 'student-quiz.html';
      });
    });
  }

  function renderStudentQuiz(root) {
    var chapters = orderedChapters();
    var chapter = (state.quizChapter && chapters.indexOf(state.quizChapter) !== -1) ? state.quizChapter : chapters[0];
    if (!chapter) {
      root.innerHTML = '<section class="card"><p class="muted">Chưa có chương nào để làm bài kiểm tra.</p></section>';
      return;
    }
    if (state.quizChapter !== chapter) { state.quizChapter = chapter; saveLS('codeskill_quiz_chapter', chapter); }
    if (!isChapterUnlocked(chapter)) {
      root.innerHTML =
        '<section class="card locked-card">' +
          '<div class="locked-mark">🔒</div>' +
          '<h1>' + esc(chapter) + ' đang bị khóa</h1>' +
          '<p class="muted">Đạt tối thiểu 5/10 bài kiểm tra của chương trước để mở khóa chương này.</p>' +
          '<div class="btn-row"><a class="btn btn-primary" href="student-learning-path.html">← Về trang Bài giảng</a></div>' +
        '</section>';
      return;
    }

    var quiz = quizForChapter(chapter);
    var result = quizResultFor(chapter);
    var attempts = (db.quizAttempts || {})[chapter] || 0;
    var nextChapter = chapters[chapters.indexOf(chapter) + 1];

    root.innerHTML =
      '<div class="stack">' +
        '<section class="card">' +
          '<div class="card-head">' +
            '<div><div class="kicker">Bài kiểm tra chương · 10 câu</div><h1 style="margin:4px 0 0">' + esc(chapter) + '</h1></div>' +
            '<span class="pill ' + (result ? 'ok' : 'warn') + '">' + (result ? 'Đã đạt ' + result.score + '/10' : 'Chưa đạt') + '</span>' +
          '</div>' +
          '<div class="toolbar" style="margin-top:12px">' +
            '<select id="quizChapterSelect" class="input" style="max-width:360px" aria-label="Chọn chương làm bài kiểm tra">' +
              chapters.map(function (ch) {
                return '<option value="' + esc(ch) + '"' + (ch === chapter ? ' selected' : '') + '>' + esc(ch) + (isChapterUnlocked(ch) ? '' : ' (khóa)') + '</option>';
              }).join('') +
            '</select>' +
            '<a class="btn btn-ghost btn-sm" href="student-learning-path.html">← Về trang Bài giảng</a>' +
          '</div>' +
          (quiz
            ? '<p class="small muted">Chọn đáp án cho cả 10 câu rồi nộp. Đạt từ <b>5/10</b> sẽ được lưu kết quả đầu tiên, khóa làm lại và mở khóa chương tiếp theo. Chưa đạt thì được làm lại.</p>' +
              (attempts ? '<p class="xs dim">Bạn đã làm ' + attempts + ' lần nhưng chưa đạt.</p>' : '')
            : '<div class="alert warn">Chương này chưa có ngân hàng trắc nghiệm. Giảng viên có thể bổ sung trong bảng điều khiển.</div>') +
        '</section>' +

        (result
          ? '<section class="card">' +
              '<div class="alert ok">🎉 Bạn đã đạt ' + result.score + '/10 ở lần làm đầu tiên. Kết quả đã được lưu và không thể làm lại.</div>' +
              '<p class="small">' + (nextChapter ? 'Chương tiếp theo <b>' + esc(nextChapter) + '</b> đã được mở khóa.' : 'Bạn đã hoàn thành chương cuối cùng.') + '</p>' +
              '<div class="btn-row"><a class="btn btn-primary" href="student-learning-path.html">' + (nextChapter ? 'Học chương tiếp theo →' : '← Về trang Bài giảng') + '</a></div>' +
            '</section>'
          : (quiz
            ? '<section class="card">' +
                '<form id="chapterQuizForm">' +
                quiz.map(function (item, qi) {
                  return '<fieldset class="quiz-q" data-quiz-q="' + qi + '">' +
                    '<legend>Câu ' + (qi + 1) + '. ' + esc(item.q) + '</legend>' +
                    item.options.map(function (opt, oi) {
                      return '<label class="quiz-option"><input type="radio" name="quiz-' + qi + '" value="' + oi + '"> <span>' + String.fromCharCode(65 + oi) + '. ' + esc(opt) + '</span></label>';
                    }).join('') +
                  '</fieldset>';
                }).join('') +
                '<div class="btn-row" style="margin-top:10px">' +
                  '<button type="submit" class="btn btn-primary" id="submitChapterQuizBtn">Nộp bài kiểm tra</button>' +
                  '<span class="xs dim">Điểm đạt: từ 5/10 trở lên</span>' +
                '</div>' +
                '</form>' +
              '</section>'
            : '')) +
      '</div>';

    $('#quizChapterSelect', root).addEventListener('change', function (e) {
      state.quizChapter = e.target.value;
      saveLS('codeskill_quiz_chapter', state.quizChapter);
      renderStudentQuiz(root);
    });

    var form = $('#chapterQuizForm', root);
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var answers = [];
        for (var i = 0; i < quiz.length; i++) {
          var picked = $('input[name="quiz-' + i + '"]:checked', form);
          if (!picked) { toast('Bạn chưa trả lời câu ' + (i + 1) + '.'); return; }
          answers.push(Number(picked.value));
        }
        var correct = quiz.filter(function (item, idx) { return answers[idx] === item.answer; }).length;
        confirmDialog({
          title: 'Nộp bài kiểm tra chương?',
          message: 'Hệ thống chấm 10 câu và chỉ lưu kết quả nếu bạn đạt từ 5/10 trở lên.',
          confirmText: 'Nộp bài',
          rows: [
            ['Chương', chapter],
            ['Số câu đã trả lời', answers.length + '/10'],
            ['Điểm đạt yêu cầu', '5/10']
          ]
        }).then(function (ok) {
          if (!ok) return;
          db.quizAttempts = db.quizAttempts || {};
          db.quizAttempts[chapter] = (db.quizAttempts[chapter] || 0) + 1;
          if (correct >= 5) {
            db.quizResults = db.quizResults || {};
            db.quizResults[chapter] = { score: correct, total: quiz.length, at: new Date().toISOString() };
            saveDB();
            toast('🎉 Đạt ' + correct + '/10! Đã lưu kết quả và mở khóa chương tiếp theo.');
          } else {
            saveDB();
            toast('Bạn đạt ' + correct + '/10 — chưa đủ 5/10. Hãy ôn lại và làm lại nhé!');
          }
          renderStudentQuiz(root);
        });
      });
    }
  }

  function renderStudentGame(root) {
    var user = currentUserForRole();
    var board = gameLeaderboard();
    var myBest = board.filter(function (row) { return row.studentName === user.fullName; })[0];

    if (!state.gameStarted) {
      var pool = [];
      Object.keys(db.quizzes || {}).forEach(function (chapter) {
        (db.quizzes[chapter] || []).forEach(function (item) {
          pool.push({ q: item.q, options: item.options, answer: item.answer, chapter: chapter });
        });
      });
      root.innerHTML =
        '<div class="grid-2">' +
          '<section class="card game-hero">' +
            '<div class="kicker">Trò chơi ôn luyện</div>' +
            '<h1>🏆 Đấu trí Python</h1>' +
            '<p class="muted">Mỗi vòng gồm <b>10 câu hỏi</b> lấy ngẫu nhiên từ ngân hàng trắc nghiệm. Mỗi câu đúng được <b>10 điểm</b>. Chơi lại thoải mái — bảng xếp hạng lấy điểm cao nhất của mỗi sinh viên.</p>' +
            '<div class="grid-3" style="margin:12px 0">' +
              '<div class="card stat-card"><div class="stat-icon">🎯</div><div><div class="stat-value">' + (myBest ? myBest.score : 0) + '</div><div class="stat-label">Điểm cao nhất</div></div></div>' +
              '<div class="card stat-card"><div class="stat-icon">🧠</div><div><div class="stat-value">' + pool.length + '</div><div class="stat-label">Câu hỏi trong kho</div></div></div>' +
              '<div class="card stat-card"><div class="stat-icon">👥</div><div><div class="stat-value">' + board.length + '</div><div class="stat-label">Người chơi</div></div></div>' +
            '</div>' +
            '<div class="btn-row"><button type="button" class="btn btn-primary" id="startGameBtn">▶ Bắt đầu vòng chơi</button><a class="btn btn-ghost" href="student-learning-path.html">Ôn lý thuyết trước</a></div>' +
          '</section>' +
          '<section class="card">' +
            '<div class="card-head"><div><div class="kicker">Bảng xếp hạng</div><h2>Top sinh viên</h2></div></div>' +
            '<div class="stack" style="gap:8px">' +
              (board.slice(0, 10).map(function (row, idx) {
                return '<div class="leader-row' + (row.studentName === user.fullName ? ' is-me' : '') + '">' +
                  '<span class="leader-rank">' + (idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : '#' + (idx + 1)) + '</span>' +
                  '<div style="flex:1"><strong class="small">' + esc(row.studentName) + '</strong><div class="xs dim">' + row.correct + '/' + row.total + ' câu đúng</div></div>' +
                  '<span class="pill brand">' + row.score + ' điểm</span>' +
                '</div>';
              }).join('') || '<p class="small muted">Chưa có ai chơi. Hãy là người đầu tiên!</p>') +
            '</div>' +
          '</section>' +
        '</div>';

      $('#startGameBtn', root).addEventListener('click', function () {
        var questions = pool.slice();
        for (var i = questions.length - 1; i > 0; i--) {
          var j = Math.floor(Math.random() * (i + 1));
          var tmp = questions[i]; questions[i] = questions[j]; questions[j] = tmp;
        }
        state.gameQuestions = questions.slice(0, 10);
        state.gameIndex = 0;
        state.gameScore = 0;
        state.gameCorrect = 0;
        state.gameAnswered = false;
        state.gameStarted = true;
        saveDB();
        renderStudentGame(root);
      });
      return;
    }

    var question = state.gameQuestions[state.gameIndex];
    if (!question) {
      state.gameStarted = false;
      renderStudentGame(root);
      return;
    }
    root.innerHTML =
      '<div class="stack">' +
        '<section class="card game-play">' +
          '<div class="card-head">' +
            '<div><div class="kicker">Câu ' + (state.gameIndex + 1) + '/10 · ' + esc(question.chapter) + '</div><h2>Đấu trí Python</h2></div>' +
            '<div class="btn-row"><span class="pill brand">⭐ ' + state.gameScore + ' điểm</span><span class="pill ok">✓ ' + state.gameCorrect + ' đúng</span></div>' +
          '</div>' +
          '<div class="progress-track" style="margin-bottom:12px"><span style="width:' + Math.round((state.gameIndex / 10) * 100) + '%"></span></div>' +
          '<h3 style="margin-bottom:12px">' + esc(question.q) + '</h3>' +
          '<div class="stack" style="gap:8px">' +
            question.options.map(function (opt, idx) {
              var cls = 'btn btn-ghost';
              if (state.gameAnswered) {
                if (idx === question.answer) cls = 'btn btn-ok';
                else cls = 'btn btn-ghost';
              }
              return '<button type="button" class="' + cls + '" style="justify-content:flex-start" data-game-answer="' + idx + '" ' + (state.gameAnswered ? 'disabled' : '') + '>' + String.fromCharCode(65 + idx) + '. ' + esc(opt) + '</button>';
            }).join('') +
          '</div>' +
          '<div class="btn-row" style="margin-top:14px">' +
            (state.gameAnswered ? '<button type="button" class="btn btn-primary" id="nextGameBtn">' + (state.gameIndex === 9 ? 'Xem kết quả & lưu điểm' : 'Câu tiếp →') + '</button>' : '<span class="xs dim">Chọn đáp án đúng để ghi điểm.</span>') +
          '</div>' +
        '</section>' +
      '</div>';

    $$('[data-game-answer]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (state.gameAnswered) return;
        state.gameAnswered = true;
        var picked = Number(btn.getAttribute('data-game-answer'));
        if (picked === question.answer) {
          state.gameScore += 10;
          state.gameCorrect += 1;
          toast('🎉 Chính xác! +10 điểm');
        } else {
          toast('❌ Chưa đúng. Đáp án đúng là ' + String.fromCharCode(65 + question.answer) + '.');
        }
        renderStudentGame(root);
      });
    });

    var nextBtn = $('#nextGameBtn', root);
    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        if (state.gameIndex >= 9) {
          db.gameScores = db.gameScores || [];
          db.gameScores.push({ id: 'game-' + Date.now().toString(36), studentId: user.id, studentName: user.fullName, score: state.gameScore, correct: state.gameCorrect, total: 10, at: new Date().toISOString() });
          saveDB();
          state.gameStarted = false;
          toast('Đã lưu kết quả: ' + state.gameScore + ' điểm · ' + state.gameCorrect + '/10 câu đúng.');
          renderStudentGame(root);
        } else {
          state.gameIndex += 1;
          state.gameAnswered = false;
          renderStudentGame(root);
        }
      });
    }
  }

  function renderStudentAttendance(root) {
    var user = currentUserForRole();
    var active = activeAttendanceSessions();
    var all = (db.attendanceSessions || []).slice().sort(function (a, b) {
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    var attendedCount = all.filter(function (s) { return attendanceFor(s.id, user.id); }).length;

    root.innerHTML =
      '<div class="grid-2">' +
        '<section class="card">' +
          '<div class="kicker">Điểm danh</div>' +
          '<h1>Nhập mã điểm danh</h1>' +
          '<p class="small muted">Giảng viên tạo phiên và đọc mã. Mã chỉ có hiệu lực trong thời gian phiên mở.</p>' +
          (active.length
            ? '<form id="attendanceCodeForm" class="stack" style="gap:10px">' +
                '<div class="field"><label for="attendanceCodeInput">Mã điểm danh (6 ký tự)</label><input id="attendanceCodeInput" class="input mono" maxlength="6" placeholder="VD: A7K2Q9" style="text-transform:uppercase;letter-spacing:4px;font-size:18px" required></div>' +
                '<button type="submit" class="btn btn-primary">✓ Xác nhận điểm danh</button>' +
              '</form>' +
              '<div class="stack" style="gap:8px;margin-top:14px">' +
                active.map(function (s) {
                  var mine = attendanceFor(s.id, user.id);
                  return '<div class="attendance-session is-active"><div class="attendance-head"><div><div class="xs dim">Phiên đang mở</div><strong>Kết thúc lúc ' + new Date(s.endsAt).toLocaleTimeString('vi-VN') + '</strong></div><span class="pill ' + (mine ? 'ok' : 'warn') + '">' + (mine ? '✓ Bạn đã điểm danh' : 'Chưa điểm danh') + '</span></div></div>';
                }).join('') +
              '</div>'
            : '<div class="alert warn">Hiện không có phiên điểm danh nào đang mở. Hãy chờ giảng viên tạo phiên mới.</div>') +
          '<div class="grid-2" style="margin-top:14px">' +
            '<div class="card stat-card"><div class="stat-icon">✅</div><div><div class="stat-value">' + attendedCount + '</div><div class="stat-label">Số buổi đã điểm danh</div></div></div>' +
            '<div class="card stat-card"><div class="stat-icon">📅</div><div><div class="stat-value">' + all.length + '</div><div class="stat-label">Tổng số phiên</div></div></div>' +
          '</div>' +
        '</section>' +
        '<section class="card">' +
          '<div class="card-head"><div><div class="kicker">Lịch sử</div><h2>Các phiên điểm danh</h2></div></div>' +
          '<div class="stack" style="gap:8px">' +
            (all.map(function (s) {
              var mine = attendanceFor(s.id, user.id);
              var ended = new Date(s.endsAt).getTime() <= Date.now();
              return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 12px;border:1px solid var(--line);border-radius:10px">' +
                '<div><strong class="small">' + new Date(s.createdAt).toLocaleString('vi-VN') + '</strong><div class="xs dim">' + (ended ? 'Đã kết thúc' : 'Đang mở') + ' · kết thúc ' + new Date(s.endsAt).toLocaleTimeString('vi-VN') + '</div></div>' +
                '<span class="pill ' + (mine ? 'ok' : ended ? 'bad' : 'warn') + '">' + (mine ? '✓ Có mặt' : ended ? 'Vắng' : 'Chưa điểm danh') + '</span>' +
              '</div>';
            }).join('') || '<p class="small muted">Chưa có phiên điểm danh nào.</p>') +
          '</div>' +
        '</section>' +
      '</div>';

    var form = $('#attendanceCodeForm', root);
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var code = $('#attendanceCodeInput', root).value.trim().toUpperCase();
        var session = activeAttendanceSessions().filter(function (s) { return s.code === code; })[0];
        if (!session) { toast('Mã điểm danh không đúng hoặc phiên đã kết thúc.'); return; }
        if (attendanceFor(session.id, user.id)) { toast('Bạn đã điểm danh phiên này rồi.'); return; }
        db.attendanceRecords = db.attendanceRecords || [];
        db.attendanceRecords.push({ sessionId: session.id, studentId: user.id, method: 'code', at: new Date().toISOString() });
        saveDB();
        toast('✅ Điểm danh thành công!');
        renderStudentAttendance(root);
      });
    }
  }

  function renderHelp(root) {
    var isTeacher = state.role === 'teacher' || state.role === 'admin';
    root.innerHTML =
      '<div class="stack">' +
        '<section class="card">' +
          '<div class="kicker">Hướng dẫn sử dụng</div>' +
          '<h1>Codeskill · Hướng dẫn cho sinh viên & giảng viên</h1>' +
          '<p class="muted">Chọn vai trò để xem đúng phần hướng dẫn. Bạn có thể đổi vai trò ở thanh trên cùng để xem cả hai.</p>' +
          '<div class="btn-row"><a class="btn btn-primary" href="#guide-student">👩‍🎓 Hướng dẫn sinh viên</a><a class="btn btn-dark" href="#guide-teacher">👨‍🏫 Hướng dẫn giảng viên</a></div>' +
        '</section>' +

        '<section class="card" id="guide-student">' +
          '<div class="kicker">Dành cho sinh viên</div>' +
          '<h2>Đăng nhập, học bài và nộp bài</h2>' +
          '<ol class="guide-list">' +
            '<li><b>Đăng nhập / chọn vai trò:</b> mở trang chủ Codeskill. Ở chế độ demo, chọn “Vai trò: Sinh viên” ở góc phải thanh trên cùng (hệ thống thật dùng trang Đăng nhập bằng email và mật khẩu do giảng viên cấp).</li>' +
            '<li><b>Trang “Hôm nay”:</b> mục đầu tiên trong menu sinh viên, đứng trước “Bài giảng”. Trang có 3 khung: bài tập phải làm mà bạn chưa nộp, bài phải đọc và bài kiểm tra chương phải làm. Bấm vào từng mục để đi thẳng tới nơi cần làm.</li>' +
            '<li><b>Chọn bài để học:</b> khung “Bài giảng” liệt kê các chương và từng bài kèm trạng thái “Đã đọc xong / Đang đọc - x% / Chưa đọc”. Bấm vào một bài để mở chỗ học lý thuyết, code ví dụ và giải thích từng dòng.</li>' +
            '<li><b>Đồng bộ tiến độ đọc:</b> % đọc chương tăng theo việc cuộn trang (đọc hết bài ≈ 100%), số phút đọc tự cộng theo thời gian bạn thực sự ở trong bài; mỗi chương mặc định 10 phút và giảng viên có thể chỉnh.</li>' +
            '<li><b>Làm bài kiểm tra:</b> ở cuối bài học bấm “📝 Làm bài kiểm tra chương” để mở <b>trang kiểm tra riêng</b> (10 câu). Đạt từ <b>5/10</b> mới mở khóa chương tiếp theo; nếu chưa đạt bạn được làm lại, còn khi đã đạt hệ thống lưu kết quả đầu tiên và khóa làm lại.</li>' +
            '<li><b>Làm bài tập:</b> vào mục <b>“Luyện tập”</b> → “Danh sách bài tập”, tìm/lọc bài theo độ khó, bấm “Giải bài” để mở trang soạn thảo. Bấm “Chạy Code & Test” để xem kết quả trong terminal, rồi bấm “Nộp bài”.</li>' +
            '<li><b>Nộp file .py có sẵn:</b> trong trang soạn thảo, bấm <b>“📄 Chọn file .py”</b> để nạp file vào trình soạn thảo. Bấm <b>“▶ Chạy thử file”</b> nếu muốn xem kết quả, hoặc <b>“📤 Nộp file ngay”</b> nếu đã chạy ổn ở nơi khác và chỉ muốn nộp. Hệ thống tự kiểm tra đuôi file, dung lượng, chuẩn hóa BOM/CRLF và chạy lại bộ test để chấm điểm.</li>' +
            '<li><b>Xem kết quả:</b> tab “Kết quả test” hiển thị điểm, từng test đạt/chưa đạt và nhận xét của giảng viên.</li>' +
            '<li><b>Cây streak:</b> khung cây ở góc trên bên phải và mục “Daily streak” trong trang Hôm nay lớn dần theo số ngày học đều. Cây đung đưa liên tục, đổi màu theo mùa (xuân/hạ/thu/đông) và khung cây sáng hay tối theo giờ trong ngày; hiệu ứng tuyết/aura chỉ hiện bên trong khung cây. Hoàn thành bài tập mới cũng giúp cây lớn thêm; học hết lộ trình cây sẽ ra quả. Bấm vào cây để rung, hoặc dùng nút “Tưới cây”.</li>' +
            '<li><b>Trò chơi ôn luyện:</b> vào mục “Trò chơi ôn luyện”, bấm “Bắt đầu vòng chơi”. Mỗi vòng 10 câu, mỗi câu đúng +10 điểm; điểm cao nhất được ghi vào bảng xếp hạng.</li>' +
            '<li><b>Điểm danh:</b> khi giảng viên mở phiên, vào mục “Điểm danh”, nhập mã 6 ký tự và bấm “Xác nhận điểm danh” trước giờ kết thúc.</li>' +
          '</ol>' +
        '</section>' +

        '<section class="card" id="guide-teacher">' +
          '<div class="kicker">Dành cho giảng viên</div>' +
          '<h2>Đăng nhập, giao bài và quản lý lớp</h2>' +
          '<ol class="guide-list">' +
            '<li><b>Đăng nhập / chọn vai trò:</b> ở chế độ demo chọn “Vai trò: Giảng viên” ở thanh trên cùng để vào Bảng điều khiển GV. Hệ thống thật dùng tài khoản giảng viên do quản trị viên duyệt.</li>' +
            '<li><b>Tạo và giao bài cho sinh viên:</b> vào <b>“Bài tập & nội dung” → “Quản lý bài tập”</b>. Nhập tay đầy đủ “Tên bài tập”, “Chủ đề”, “Độ khó”, tên hàm chấm, đề bài và code mẫu, hoặc bấm <b>“📤 Tải đề từ file”</b> để nạp từ file .txt/.md (đề bài), .py (code mẫu) hay .json (điền tự động nhiều trường). Tick “Công khai” nếu muốn rồi bấm “Lưu bài tập”. Bài mới xuất hiện ngay trong “Danh sách Bài tập” của sinh viên.</li>' +
            '<li><b>Cấu hình bộ test:</b> vào mục <b>“Cấu hình bộ test”</b>, chọn bài tập, nhập đầu vào JSON và kết quả mong đợi, chọn “Hiển thị” hoặc “Ẩn” với sinh viên, rồi thêm test. Test ẩn dùng để chống học tủ.</li>' +
            '<li><b>Soạn bài giảng / lý thuyết:</b> trong “Quản lý bài tập” có form “Soạn nhanh Bài giảng Python”: nhập tiêu đề, chủ đề, lý thuyết cốt lõi và code ví dụ rồi “Xuất bản bài giảng”. Bài giảng sẽ xuất hiện trong lộ trình của sinh viên.</li>' +
            '<li><b>Lọc danh sách:</b> mục <b>“Bảng điều khiển & phân tích”</b> (cuối menu giảng viên) lọc sinh viên theo lớp, trạng thái, tiến độ và sắp xếp; lọc bài tập theo chủ đề/độ khó/hiển thị; lọc bài nộp theo sinh viên/bài tập/cảnh báo Paste/điểm; lọc test case và báo cáo phân tích ở cuối trang. Một giảng viên có thể dạy nhiều lớp nên hãy dùng bộ lọc lớp.</li>' +
            '<li><b>Xem giao diện sinh viên:</b> trong danh sách lớp bấm “👁 Xem giao diện” để xem đúng dữ liệu của sinh viên đó; bấm “Thoát chế độ xem” để quay lại.</li>' +
            '<li><b>Chấm bài:</b> vào mục “Chấm bài”, chọn bài nộp, xem code và cảnh báo Paste, chỉnh điểm 0–100, nhập nhận xét rồi lưu. Sinh viên thấy điểm và nhận xét ở tab Kết quả test.</li>' +
            '<li><b>Điểm danh:</b> mở mục <b>“Điểm danh”</b> trên menu giảng viên. Chọn thời lượng 5–30 phút rồi bấm <b>“Mở phiên ngay”</b>; mã ngẫu nhiên hiện ra để bạn đọc cho lớp. Trang có bộ lọc theo <b>số phiên</b> và <b>ngày</b>, nút <b>sửa phiên</b> (mã, giờ kết thúc), <b>xóa phiên</b> và điểm danh thủ công từng sinh viên; thay đổi đồng bộ ngay sang giao diện sinh viên.</li>' +
            '<li><b>Ngân hàng câu hỏi:</b> vào mục “Ngân hàng câu hỏi” để sửa/thêm/xóa từng câu trong bộ 10 câu của mỗi chương, chọn đáp án đúng và khôi phục bộ 10 câu mẫu khi cần. Thay đổi áp dụng ngay cho bài kiểm tra của sinh viên.</li>' +
            '<li><b>Trắc nghiệm & thời gian đọc:</b> vào <b>“Bài tập & nội dung” → “Ngân hàng câu hỏi”</b>, phần “Thời gian đọc & trắc nghiệm” để chỉnh số phút đọc mỗi chương, xem kết quả từng chương và “Đặt lại để làm lại” khi cần.</li>' +
            '<li><b>Trò chơi & đồng bộ:</b> xem bảng xếp hạng trò chơi ngay trên bảng điều khiển. Mọi thay đổi (bài tập, điểm, điểm danh, chủ đề, trắc nghiệm) được lưu và phát tín hiệu đồng bộ tới các tab/cửa sổ đang mở.</li>' +
          '</ol>' +
          (isTeacher ? '<div class="alert ok">Bạn đang ở vai trò giảng viên/quản trị, các mục trên đã sẵn sàng trong bảng điều khiển.</div>' : '<div class="alert warn">Đổi vai trò sang Giảng viên ở thanh trên cùng để dùng các chức năng này.</div>') +
        '</section>' +
      '</div>';
  }

  function renderStudentProblems(root) {
    root.innerHTML =
      '<section class="card">' +
        '<div class="card-head">' +
          '<div><div class="kicker">Học sinh / Sinh viên</div><h1>Danh sách Bài tập Python</h1></div>' +
        '</div>' +
        '<div class="toolbar">' +
          '<input id="probSearch" class="input search-box" type="search" placeholder="Tìm theo tên bài hoặc chủ đề..." value="' + esc(state.searchQuery) + '">' +
          '<select id="probDiff" class="input">' +
            '<option value="Tất cả">Độ khó: Tất cả</option>' +
            '<option value="Dễ"' + (state.diffFilter === 'Dễ' ? ' selected' : '') + '>Dễ</option>' +
            '<option value="Trung bình"' + (state.diffFilter === 'Trung bình' ? ' selected' : '') + '>Trung bình</option>' +
            '<option value="Khó"' + (state.diffFilter === 'Khó' ? ' selected' : '') + '>Khó</option>' +
          '</select>' +
        '</div>' +
        '<div id="probTableWrap" class="table-wrap"></div>' +
      '</section>';

    function drawTable() {
      var q = state.searchQuery.trim().toLowerCase();
      var list = db.assignments.filter(function (a) {
        var okQ = !q || a.title.toLowerCase().indexOf(q) !== -1 || a.topic.toLowerCase().indexOf(q) !== -1;
        var okD = state.diffFilter === 'Tất cả' || a.difficulty === state.diffFilter;
        return okQ && okD;
      });
      $('#probTableWrap', root).innerHTML =
        '<table class="data-table">' +
          '<thead><tr><th>Bài tập</th><th>Chủ đề</th><th>Độ khó</th><th>Ngôn ngữ</th><th>Tỉ lệ gặp khó</th><th style="text-align:right">Thao tác</th></tr></thead>' +
          '<tbody>' +
            (list.length ? list.map(function (a) {
              return '<tr>' +
                '<td><strong>' + esc(a.title) + '</strong><div class="xs dim">' + esc(a.sampleIo) + '</div></td>' +
                '<td>' + esc(a.topic) + '</td>' +
                '<td>' + difficultyBadge(a.difficulty) + '</td>' +
                '<td>' + langBadge(a.language) + '</td>' +
                '<td class="small muted">' + (a.struggleRate || 20) + '%</td>' +
                '<td style="text-align:right"><button type="button" class="btn btn-primary btn-sm" data-solve="' + esc(a.id) + '">Giải bài</button></td>' +
              '</tr>';
            }).join('') : '<tr><td colspan="6" class="muted" style="text-align:center;padding:24px">Không tìm thấy bài tập phù hợp.</td></tr>') +
          '</tbody>' +
        '</table>';

      $$('[data-solve]', root).forEach(function (btn) {
        btn.addEventListener('click', function () {
          saveLS('codeskill_selected_assignment', btn.getAttribute('data-solve'));
          window.location.href = 'student-code-editor.html';
        });
      });
    }

    drawTable();
    $('#probSearch', root).addEventListener('input', function (e) { state.searchQuery = e.target.value; drawTable(); });
    $('#probDiff', root).addEventListener('change', function (e) { state.diffFilter = e.target.value; drawTable(); });
  }

  function renderStudentEditor(root) {
    var ass = getSelectedAssignment();

    root.innerHTML =
      '<div class="stack">' +
        '<div class="card card-sm" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">' +
          '<div class="btn-row">' +
            '<label class="xs dim" for="editorAssSelect" style="font-weight:700">CHỌN BÀI TẬP:</label>' +
            '<select id="editorAssSelect" class="input" style="width:auto;min-width:260px">' +
              db.assignments.map(function (a) {
                return '<option value="' + esc(a.id) + '"' + (a.id === ass.id ? ' selected' : '') + '>' + esc(a.title) + ' (' + a.language.toUpperCase() + ')</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div class="btn-row">' +
            '<label class="xs dim" for="ideThemeSel">Giao diện IDE:</label>' +
            '<select id="ideThemeSel" class="input" style="width:auto">' +
              '<option value="dark"' + (state.ideTheme === 'dark' ? ' selected' : '') + '>VS Code Dark+</option>' +
              '<option value="monokai"' + (state.ideTheme === 'monokai' ? ' selected' : '') + '>Monokai Pro</option>' +
              '<option value="light"' + (state.ideTheme === 'light' ? ' selected' : '') + '>Light Modern</option>' +
            '</select>' +
          '</div>' +
        '</div>' +

        '<div class="shell-ide">' +
          '<aside class="stack">' +
            '<div class="card">' +
              '<div class="btn-row" style="margin-bottom:8px">' + langBadge(ass.language) + difficultyBadge(ass.difficulty) + '<span class="pill">' + esc(ass.topic) + '</span></div>' +
              '<h2 style="margin-bottom:8px">' + esc(ass.title) + '</h2>' +
              '<p class="small muted">' + esc(ass.statement) + '</p>' +
              '<div class="small mono" style="padding:8px 10px;border-radius:8px;background:var(--card-2);border:1px solid var(--line);margin-bottom:12px">' + esc(ass.sampleIo) + '</div>' +
              '<h3 style="margin-bottom:8px">Bộ Test Case</h3>' +
              '<div id="ideTestCases" class="result-list"></div>' +
            '</div>' +

            '<div class="card">' +
              '<div class="kicker">Nộp bài Python 3</div>' +
              '<h3 style="margin-bottom:6px">Nộp file .py (Python 3)</h3>' +
              '<p class="xs muted" style="margin:0 0 10px">Chọn file <code>.py</code> để nạp vào trình soạn thảo, chạy thử và xem kết quả ngay trong terminal bên dưới.</p>' +
              '<div class="py-upload-box">' +
                '<input type="file" id="pyFileInput" accept=".py,text/x-python" hidden>' +
                '<button type="button" class="btn btn-ghost btn-sm" id="pyPickBtn">📄 Chọn file .py</button>' +
                '<span class="xs dim" id="pyFileName">Chưa chọn file</span>' +
              '</div>' +
              '<p class="xs muted" style="margin:0 0 8px">File được đọc UTF-8, tự chuẩn hóa BOM/CRLF và giới hạn 100.000 ký tự trước khi nộp. Hệ thống vẫn chạy bộ test để chấm điểm.</p>' +
              '<div class="btn-row" style="margin-top:10px">' +
                '<button type="button" class="btn btn-dark btn-sm" id="pyRunFileBtn">▶ Chạy thử file</button>' +
                '<button type="button" class="btn btn-primary btn-sm" id="pyUploadSubmitBtn">📤 Nộp file ngay</button>' +
              '</div>' +
            '</div>' +
          '</aside>' +

          '<section class="stack">' +
            '<div id="ideShell" class="ide-shell theme-' + esc(state.ideTheme) + '">' +
              '<div class="ide-tabs">' +
                '<div class="ide-tab-list">' +
                  '<button type="button" class="ide-tab' + (state.ideActiveFile === 'solution' ? ' active' : '') + '" data-ide-tab="solution">solution.py</button>' +
                  '<button type="button" class="ide-tab' + (state.ideActiveFile === 'notes' ? ' active' : '') + '" data-ide-tab="notes">notes.md</button>' +
                  '<button type="button" class="ide-tab' + (state.ideActiveFile === 'readme' ? ' active' : '') + '" data-ide-tab="readme">Setup_VSCode_Local.md</button>' +
                '</div>' +
                '<div class="btn-row" style="padding-bottom:6px">' +
                  '<button type="button" class="btn btn-ghost btn-sm" id="checkSyntaxBtn">Kiểm tra cú pháp</button>' +
                  '<button type="button" class="btn btn-ok btn-sm" id="runTestsBtn">▶ Chạy Code & Test</button>' +
                  '<button type="button" class="btn btn-primary btn-sm" id="submitCodeBtn">Nộp bài</button>' +
                '</div>' +
              '</div>' +
              (state.idePasteWarning
                ? '<div class="paste-warn"><span>⚠️ Phát hiện dán khối mã lớn — lịch sử chỉnh sửa được ghi nhận cho giảng viên.</span><button type="button" class="btn btn-ghost btn-sm" id="dismissPasteBtn">Ẩn</button></div>'
                : '') +
              '<div class="ide-body">' +
                '<div class="gutter" id="ideGutter"></div>' +
                '<div class="code-wrap">' +
                  '<pre id="ideHighlight" aria-hidden="true"></pre>' +
                  '<textarea id="ideTextarea" spellcheck="false" wrap="off" aria-label="Trình soạn thảo code"></textarea>' +
                '</div>' +
              '</div>' +
              '<div class="ide-terminal">' +
                '<div style="display:flex;justify-content:space-between;color:#94a3b8;font-size:11px">' +
                  '<strong>TERMINAL / OUTPUT</strong>' +
                  '<span id="ideSaveState">Đã lưu tự động</span>' +
                '</div>' +
                '<pre id="ideTerminalOut">' + highlightTerminal(state.ideOutput) + '</pre>' +
              '</div>' +
              '<div class="ide-statusbar">' +
                '<span id="ideSyntaxStatus">✓ Sẵn sàng</span>' +
                '<span id="ideCursorStats">Dòng: 1 | Ký tự: 0 | ' + esc(ass.language.toUpperCase()) + '</span>' +
              '</div>' +
            '</div>' +
            '<div id="ideAlertBox" class="alert" hidden></div>' +
          '</section>' +
        '</div>' +
      '</div>';

    var textarea = $('#ideTextarea', root);
    var highlightEl = $('#ideHighlight', root);
    var gutterEl = $('#ideGutter', root);
    var readmeText = [
      '# HƯỚNG DẪN CÀI VS CODE HỌC PYTHON TRÊN MÁY CÁ NHÂN',
      '1. Tải VS Code tại https://code.visualstudio.com',
      '2. Cài Python 3.12+ và Extension Python (Microsoft).',
      '3. Chạy file: python solution.py'
    ].join('\n');

    function activeText() {
      if (state.ideActiveFile === 'notes') return db.notes;
      if (state.ideActiveFile === 'readme') return readmeText;
      return state.ideCode;
    }

    function syncEditorUI() {
      var text = textarea.value;
      var lang = state.ideActiveFile === 'solution' ? ass.language : 'python';
      highlightEl.innerHTML = highlight(text, lang) + '\n';
      var lines = text.split('\n').length;
      var g = '';
      for (var i = 1; i <= lines; i++) g += '<span>' + i + '</span>';
      gutterEl.innerHTML = g;
      highlightEl.scrollTop = textarea.scrollTop;
      highlightEl.scrollLeft = textarea.scrollLeft;
      gutterEl.scrollTop = textarea.scrollTop;
      $('#ideCursorStats', root).textContent = 'Dòng: ' + lines + ' | Ký tự: ' + text.length + ' | ' + ass.language.toUpperCase();
    }

    function renderSideTests() {
      var listEl = $('#ideTestCases', root);
      listEl.innerHTML = (ass.testCases || []).map(function (tc, i) {
        var res = state.ideTestResults[i];
        var cls = 'result-item' + (res ? (res.passed ? ' pass' : ' fail') : '');
        var icon = !res ? '○' : res.passed ? '✓' : '✕';
        var label = 'Test #' + (i + 1) + (tc.visible === false ? ' (Ẩn)' : ' · ' + (tc.name || ''));
        var detail = tc.visible === false
          ? (res ? (res.passed ? 'Đạt' : 'Không đạt') : 'Kết quả được ẩn')
          : 'Input: ' + (tc.input || '') + ' → Mong đợi: ' + String(tc.expected);
        return '<div class="' + cls + '">' +
          '<span class="result-icon">' + icon + '</span>' +
          '<div style="min-width:0;flex:1"><div class="small" style="font-weight:700">' + esc(label) + '</div>' +
          '<div class="xs mono dim">' + esc(detail) + '</div></div>' +
        '</div>';
      }).join('');
    }

    function writeTerminal(target, text) {
      state.ideOutput = text;
      var el = $('#ideTerminalOut', target);
      if (el) el.innerHTML = highlightTerminal(text);
    }

    textarea.value = activeText();
    textarea.readOnly = state.ideActiveFile === 'readme';
    syncEditorUI();
    renderSideTests();

    textarea.addEventListener('scroll', function () {
      highlightEl.scrollTop = textarea.scrollTop;
      highlightEl.scrollLeft = textarea.scrollLeft;
      gutterEl.scrollTop = textarea.scrollTop;
    });

    textarea.addEventListener('input', function () {
      if (state.ideActiveFile === 'solution') {
        state.ideCode = textarea.value;
        var map = loadLS('codeskill_code_by_problem', {});
        map[ass.id] = state.ideCode;
        saveLS('codeskill_code_by_problem', map);
      } else if (state.ideActiveFile === 'notes') {
        db.notes = textarea.value;
        saveDB();
      }
      syncEditorUI();
    });

    textarea.addEventListener('keydown', function (e) {
      if (e.key === 'Tab') {
        e.preventDefault();
        textarea.setRangeText('    ', textarea.selectionStart, textarea.selectionEnd, 'end');
        textarea.dispatchEvent(new Event('input'));
      }
    });

    textarea.addEventListener('paste', function (e) {
      var pasted = (e.clipboardData || window.clipboardData).getData('text');
      if (pasted && pasted.length > 60 && state.ideActiveFile === 'solution') {
        state.idePasteWarning = true;
        toast('⚠️ Cảnh báo: Phát hiện dán đoạn code lớn!');
        renderStudentEditor(root);
      }
    });

    var dismissBtn = $('#dismissPasteBtn', root);
    if (dismissBtn) dismissBtn.addEventListener('click', function () { state.idePasteWarning = false; renderStudentEditor(root); });

    $$('[data-ide-tab]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.ideActiveFile = btn.getAttribute('data-ide-tab');
        renderStudentEditor(root);
      });
    });

    $('#editorAssSelect', root).addEventListener('change', function (e) {
      state.selectedAssignmentId = e.target.value;
      saveLS('codeskill_selected_assignment', state.selectedAssignmentId);
      state.ideActiveFile = 'solution';
      state.ideTestResults = [];
      initEditorCodeFromSelection();
      renderStudentEditor(root);
    });

    $('#ideThemeSel', root).addEventListener('change', function (e) {
      state.ideTheme = e.target.value;
      saveLS('codeskill_ide_theme', state.ideTheme);
      renderStudentEditor(root);
    });

    $('#checkSyntaxBtn', root).addEventListener('click', function () {
      var code = state.ideCode;
      var errs = [];
      if ((code.match(/\(/g) || []).length !== (code.match(/\)/g) || []).length) errs.push('Số dấu ngoặc tròn () không khớp.');
      if ((code.match(/\[/g) || []).length !== (code.match(/\]/g) || []).length) errs.push('Số dấu ngoặc vuông [] không khớp.');
      if (/\b(os|sys|subprocess|socket|__import__|eval|exec|open)\b/.test(code) && ass.language === 'python') {
        errs.push('Cảnh báo sandbox Python: Không dùng os/sys/subprocess/open/eval/exec.');
      }
      writeTerminal(root, errs.length ? '❌ LỖI KIỂM TRA:\n' + errs.join('\n') : '✅ Cú pháp & quy tắc sandbox hợp lệ.');
      $('#ideSyntaxStatus', root).textContent = errs.length ? '✕ ' + errs.length + ' cảnh báo' : '✓ 0 lỗi cú pháp';
      toast(errs.length ? 'Phát hiện lỗi trước khi chạy!' : 'Cú pháp hợp lệ!');
    });

    function recordDemoSubmission(results, errorMsg) {
      var passed = results.filter(function (r) { return r.passed; }).length;
      var total = ass.testCases.length;
      var score = total ? Math.round((passed / total) * 100) : 0;
      var user = currentUserForRole();
      var firstTime = !db.submissions.some(function (s) {
        return (s.studentEmail && s.studentEmail === user.email) && (s.problemId === ass.id || s.assignmentTitle === ass.title);
      });
      var sub = {
        id: Date.now(),
        studentName: user.fullName,
        studentEmail: user.email,
        problemId: ass.id,
        assignmentTitle: ass.title,
        language: ass.language,
        score: score,
        passed: passed,
        total: total,
        status: errorMsg ? 'error' : 'graded',
        error: errorMsg || null,
        pasteAlert: state.idePasteWarning,
        createdAt: new Date().toISOString(),
        code: state.ideCode,
        results: results,
        feedback: []
      };
      db.submissions.unshift(sub);
      state.selectedSubmissionId = sub.id;
      if (firstTime) {
        var growthUser = db.users.find(function (u) { return u.id === user.id; }) || user;
        growthUser.treeBonus = Math.min(20, (Number(growthUser.treeBonus) || 0) + 2);
      }
      pruneDemoSubmissions();
      saveDB();
      if (firstTime) toast('🌱 Cây streak lớn thêm một chút nhờ hoàn thành bài tập mới!');
      return sub;
    }

    function executeEditorTests(isSubmit) {
      runBrowserSandbox({
        mode: 'exercise',
        code: state.ideCode,
        fnName: ass.fnName,
        tests: ass.testCases
      }).then(function (res) {
        if (res.compileError) {
          writeTerminal(root, '❌ Lỗi cú pháp Python:\n' + res.compileError);
          return;
        }
        if (res.notFound) {
          writeTerminal(root, '⚠️ Chưa tìm thấy hàm ' + ass.fnName + ' trong mã nguồn.');
          return;
        }
        state.ideTestResults = res.results || [];
        var passed = state.ideTestResults.filter(function (r) { return r.passed; }).length;
        var total = state.ideTestResults.length;
        var outLines = state.ideTestResults.map(function (r, idx) {
          return 'Test #' + (idx + 1) + ': ' + (r.passed ? 'PASS' : 'FAIL') +
            (r.visible === false ? ' (Test ẩn)' : ' | Mong đợi: ' + r.expected + ' | Nhận: ' + (r.error || r.got));
        });
        if (res.logs && res.logs.length) outLines.unshift('Console:\n' + res.logs.join('\n') + '\n---');
        outLines.push('\nTổng kết: Đạt ' + passed + '/' + total + ' test.');
        writeTerminal(root, outLines.join('\n'));
        renderSideTests();

        if (isSubmit) {
          recordDemoSubmission(state.ideTestResults);
          toast('Đã nộp bài Python: ' + passed + '/' + total + ' test đạt!');
        } else {
          toast('Chạy xong: ' + passed + '/' + total + ' test đạt.');
        }
      }).catch(function (err) {
        writeTerminal(root, '❌ ' + err.message);
      });
    }

    $('#runTestsBtn', root).addEventListener('click', function () { executeEditorTests(false); });
    $('#submitCodeBtn', root).addEventListener('click', function () { executeEditorTests(true); });

    // Nộp file Python 3 (.py): nạp vào editor, chạy code và hiển thị kết quả ở terminal
    var pyInput = $('#pyFileInput', root);
    var pySource = '';
    var pyFileName = '';
    $('#pyPickBtn', root).addEventListener('click', function () { pyInput.click(); });
    pyInput.addEventListener('change', function () {
      var file = pyInput.files && pyInput.files[0];
      if (!file) return;
      if (!/\.py$/i.test(file.name)) {
        toast('Chỉ chấp nhận file Python 3 (.py).');
        pyInput.value = '';
        return;
      }
      if (file.size > 100000) {
        toast('File quá lớn (tối đa 100.000 ký tự / ~100KB).');
        pyInput.value = '';
        return;
      }
      var reader = new FileReader();
      reader.onerror = function () {
        toast('Không đọc được file. Hãy thử lưu lại với UTF-8.');
      };
      reader.onload = function () {
        var raw = String(reader.result || '');
        // Đồng bộ dữ liệu: bỏ BOM đầu file, đổi CRLF/CR về LF để không lệch số dòng khi chấm.
        pySource = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
        pyFileName = file.name;
        if (!pySource.trim()) {
          toast('File rỗng — chưa có gì để nộp.');
          pySource = '';
          return;
        }
        $('#pyFileName', root).textContent = file.name + ' · ' + pySource.split('\n').length + ' dòng';
        state.ideCode = pySource;
        state.ideActiveFile = 'solution';
        textarea.value = pySource;
        syncEditorUI();
        var map = loadLS('codeskill_code_by_problem', {});
        map[ass.id] = pySource;
        saveLS('codeskill_code_by_problem', map);
        toast('Đã nạp ' + file.name + ' (' + pySource.split('\n').length + ' dòng).');
      };
      reader.readAsText(file, 'utf-8');
    });

    $('#pyRunFileBtn', root).addEventListener('click', function () {
      if (!pySource) { toast('Chọn file .py trước khi chạy thử!'); return; }
      state.ideCode = pySource;
      executeEditorTests(false);
    });

    $('#pyUploadSubmitBtn', root).addEventListener('click', function () {
      if (!pySource) { toast('Chọn file .py trước khi nộp!'); return; }
      confirmDialog({
        title: 'Nộp file ' + pyFileName + '?',
        message: 'Bạn có thể code và chạy thử ở nền tảng ngoài rồi chỉ nộp file. Hệ thống sẽ chấm lại bằng bộ test của bài để đảm bảo công bằng.',
        confirmText: 'Nộp file',
        rows: [
          ['Bài tập', ass.title],
          ['File', pyFileName],
          ['Số dòng', String(pySource.split('\n').length)],
          ['Ngôn ngữ', 'Python 3']
        ]
      }).then(function (ok) {
        if (!ok) return;
        state.ideCode = pySource;
        executeEditorTests(true);
      });
    });
  }

  function renderStudentResults(root) {
    var sub = db.submissions.find(function (s) { return s.id === state.selectedSubmissionId; }) || db.submissions[0];
    root.innerHTML =
      '<div class="grid-2">' +
        '<section class="card">' +
          '<div class="card-head"><div><div class="kicker">Lịch sử nộp bài</div><h2>Các lần nộp gần đây</h2></div></div>' +
          '<div class="stack" style="gap:8px">' +
            db.submissions.map(function (s) {
              var active = sub && sub.id === s.id;
              return '<button type="button" class="outline-item' + (active ? ' active' : '') + '" data-sub-pick="' + s.id + '">' +
                '<span class="oi-icon">' + (s.score === 100 ? '✓' : '○') + '</span>' +
                '<span style="flex:1"><strong>' + esc(s.assignmentTitle) + '</strong><br><span class="xs dim">' + esc(s.language.toUpperCase()) + ' · ' + esc(relativeTime(s.createdAt)) + '</span></span>' +
                '<span class="pill ' + (s.score === 100 ? 'ok' : 'warn') + '">' + s.score + 'đ</span>' +
              '</button>';
            }).join('') +
          '</div>' +
        '</section>' +

        '<section class="card">' +
          (sub ? (
            '<div class="card-head"><div><div class="kicker">Chi tiết kết quả test</div><h2>' + esc(sub.assignmentTitle) + '</h2></div><span class="pill ' + (sub.score === 100 ? 'ok' : 'warn') + '">' + sub.passed + '/' + sub.total + ' test · ' + sub.score + 'đ</span></div>' +
            '<div class="result-list" style="margin-bottom:14px">' +
              (sub.results || []).map(function (r, idx) {
                var detail = r.visible === false
                  ? 'Test ẩn · ' + (r.passed ? 'Đạt' : 'Không đạt')
                  : 'Input: ' + (r.input || '') + ' · Mong đợi: ' + (r.expected || '') + ' · Nhận: ' + (r.got || '');
                return '<div class="result-item ' + (r.passed ? 'pass' : 'fail') + '">' +
                  '<span class="result-icon">' + (r.passed ? '✓' : '✕') + '</span>' +
                  '<div><strong class="small">' + esc(r.name || ('Test ' + (idx + 1))) + '</strong><div class="xs mono dim">' + esc(detail) + '</div></div>' +
                '</div>';
              }).join('') +
            '</div>' +
            '<h3 style="margin-bottom:6px">Nhận xét từ giảng viên</h3>' +
            ((sub.feedback && sub.feedback.length)
              ? sub.feedback.map(function (f) {
                  return '<div class="alert ok" style="margin-bottom:6px"><strong>' + esc(f.teacherName) + ':</strong> ' + esc(f.comment) + '</div>';
                }).join('')
              : '<p class="small muted">Chưa có nhận xét cho lần nộp này.</p>')
          ) : '<p class="muted">Chưa có dữ liệu bài nộp.</p>') +
        '</section>' +
      '</div>';

    $$('[data-sub-pick]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.selectedSubmissionId = Number(btn.getAttribute('data-sub-pick'));
        renderStudentResults(root);
      });
    });
  }

  function renderStudentExplain(root) {
    var lesson = db.lessons.find(function (l) { return l.id === state.selectedLessonId; }) || db.lessons[0];
    var chapterName = lesson.chapter || 'Chương bổ sung';

    // Nếu bài đang chọn thuộc chương còn khóa, tự chuyển về bài đầu tiên đã mở khóa.
    if (!isChapterUnlocked(chapterName)) {
      var firstUnlocked = db.lessons.filter(function (l) { return isChapterUnlocked(l.chapter || 'Chương bổ sung'); })[0];
      if (firstUnlocked) {
        lesson = firstUnlocked;
        chapterName = lesson.chapter || 'Chương bổ sung';
        state.selectedLessonId = lesson.id;
        state.activeDebugStep = 0;
        saveLS('codeskill_selected_lesson', lesson.id);
      }
    }

    if (!isChapterUnlocked(chapterName)) {
      root.innerHTML =
        '<section class="card locked-card">' +
          '<div class="locked-mark">🔒</div>' +
          '<h1>' + esc(chapterName) + ' đang bị khóa</h1>' +
          '<p class="muted">Bạn cần hoàn thành bài trắc nghiệm 10 câu của chương trước và đạt tối thiểu <b>5/10</b> để mở khóa chương này.</p>' +
          '<div class="btn-row"><a class="btn btn-primary" href="student-learning-path.html">← Về lộ trình học</a></div>' +
        '</section>';
      return;
    }

    var isRpg = lesson.theme === 'rpg';
    var stepIdx = Math.min(state.activeDebugStep, Math.max(0, lesson.lineByLine.length - 1));
    var step = lesson.lineByLine[stepIdx];
    var isDone = db.doneLessons.indexOf(lesson.id) !== -1;
    var quiz = quizForChapter(chapterName);
    var quizResult = quizResultFor(chapterName);
    var readPct = readingPercent(chapterName);
    var readTarget = readingTarget();

    root.innerHTML =
      '<div class="shell-3col">' +
        '<aside class="card outline-card">' +
          '<div class="kicker">Giáo trình Python</div>' +
          '<h3 style="margin-bottom:10px">Danh sách bài học</h3>' +
          '<div>' +
            db.lessons.map(function (l) {
              var done = db.doneLessons.indexOf(l.id) !== -1;
              var locked = !isChapterUnlocked(l.chapter || 'Chương bổ sung');
              var cls = 'outline-item' + (l.id === lesson.id ? ' active' : '') + (done ? ' done' : '') + (locked ? ' is-locked' : '');
              return '<button type="button" class="' + cls + '"' + (locked ? ' disabled title="Đạt trắc nghiệm chương trước để mở khóa"' : ' data-les="' + esc(l.id) + '"') + '>' +
                '<span class="oi-icon">' + (locked ? '🔒' : done ? '✓' : '○') + '</span>' +
                '<span>' + esc(l.title) + '</span>' +
              '</button>';
            }).join('') +
          '</div>' +
        '</aside>' +

        '<section class="stack">' +
          '<div class="lesson-banner' + (isRpg ? ' is-rpg' : '') + '">' +
            '<div class="btn-row" style="margin-bottom:10px">' +
              '<span class="pill ' + (isRpg ? 'warn' : 'brand') + '">' + (isRpg ? '⚔️ CHẾ ĐỘ PHIÊU LƯU RPG QUEST' : '📘 BÀI GIẢNG PYTHON TƯƠNG TÁC') + '</span>' +
              '<span class="pill">⏱ ' + esc(lesson.duration) + '</span>' +
              '<span class="pill">' + esc(lesson.topic) + '</span>' +
            '</div>' +
            '<h1 style="margin:0 0 8px">' + esc(lesson.title) + '</h1>' +
            '<p style="margin:0">' + esc(lesson.theory) + '</p>' +
            '<div class="reading-bars">' +
              '<div class="reading-bar-row">' +
                '<span class="xs dim">% đọc chương</span>' +
                '<div class="progress-track" style="flex:1"><span class="ok" id="readingScrollBar" style="width:' + readPct + '%"></span></div>' +
                '<strong class="xs" id="readingScrollText">' + readPct + '%</strong>' +
              '</div>' +
              '<div class="reading-bar-row">' +
                '<span class="xs dim">Thời gian đọc</span>' +
                '<div class="progress-track" style="flex:1"><span class="warn" id="readingMinuteBar" style="width:' + Math.min(100, Math.round((readingSeconds(chapterName) / (readTarget * 60)) * 100)) + '%"></span></div>' +
                '<strong class="xs" id="readingMinuteText">' + readingMinutes(chapterName) + '/' + readTarget + ' phút</strong>' +
              '</div>' +
            '</div>' +
          '</div>' +

          '<section class="card">' +
            '<div class="card-head">' +
              '<div><div class="kicker">Giải thích từng dòng & Trạng thái biến</div><h2>Code ví dụ Python chạy được</h2></div>' +
              '<button type="button" class="btn btn-primary btn-sm" id="runExplainExampleBtn">▶ Chạy ví dụ</button>' +
            '</div>' +
            '<div class="code-lines" id="explainLines">' +
              lesson.exampleCode.split('\n').map(function (ln, idx) {
                return '<div class="cl' + (idx === stepIdx ? ' active' : '') + '" data-step-line="' + idx + '">' +
                  '<span class="ln">' + (idx + 1) + '</span>' +
                  '<span class="src">' + (highlight(ln, 'python') || ' ') + '</span>' +
                '</div>';
              }).join('') +
            '</div>' +
            (step ? (
              '<div class="explain-box">' +
                '<div><strong>Dòng ' + step.line + ':</strong> ' + esc(step.explain) + '</div>' +
                '<span class="pill brand mono">' + esc(step.state) + '</span>' +
              '</div>'
            ) : '') +
            '<div class="btn-row" style="margin-top:10px;justify-content:space-between">' +
              '<div class="btn-row">' +
                '<button type="button" class="btn btn-ghost btn-sm" id="prevStepBtn">← Bước trước</button>' +
                '<button type="button" class="btn btn-ghost btn-sm" id="nextStepBtn">Bước tiếp →</button>' +
              '</div>' +
              '<button type="button" class="btn ' + (isDone ? 'btn-ok' : 'btn-primary') + ' btn-sm" id="markLessonDoneBtn">' + (isDone ? '✓ Đã hoàn thành' : 'Hoàn thành bài học') + '</button>' +
            '</div>' +
            '<div class="console-box" id="explainConsole" hidden><div class="console-head">Kết quả Python</div><pre id="explainConsolePre"></pre></div>' +
          '</section>' +

                      '<div class="grid-2">' +
            '<section class="card">' +
              '<div class="kicker">Độ phức tạp & Mẹo cải thiện</div>' +
              '<h3>Phân tích tối ưu</h3>' +
              '<p class="small"><strong>Độ phức tạp:</strong> <code>' + esc(lesson.complexity) + '</code></p>' +
              '<div class="alert warn">💡 <strong>Mẹo viết code Python sạch:</strong> ' + esc(lesson.tips) + '</div>' +
              '<div class="btn-row" style="margin-top:10px"><button type="button" class="btn ' + (readingFor(chapterName).readLessons.indexOf(lesson.id) !== -1 ? 'btn-ok' : 'btn-ghost') + ' btn-sm" id="markReadBtn">' + (readingFor(chapterName).readLessons.indexOf(lesson.id) !== -1 ? '✓ Đã đọc lý thuyết' : '📖 Đánh dấu đã đọc lý thuyết') + '</button></div>' +
            '</section>' +

            '<section class="card" id="chapterQuizCard">' +
              '<div class="card-head"><div><div class="kicker">Bài kiểm tra chương · 10 câu</div><h3 style="margin:0">' + esc(chapterName) + '</h3></div>' +
                '<span class="pill ' + (quizResult ? 'ok' : 'warn') + '">' + (quizResult ? 'Đã đạt ' + quizResult.score + '/10' : 'Chưa đạt (cần ≥ 5/10)') + '</span>' +
              '</div>' +
              (quizResult
                ? '<div class="alert ok">🎉 Bạn đã đạt ' + quizResult.score + '/10 ở lần làm đầu tiên. Kết quả đã được lưu và không thể làm lại.</div>'
                : (quiz
                  ? '<p class="xs muted">Bài kiểm tra nằm ở trang riêng để bạn tập trung làm bài. Đạt từ 5/10 sẽ mở khóa chương tiếp theo và khóa làm lại.</p>' +
                    '<div class="btn-row" style="margin-top:10px"><button type="button" class="btn btn-primary btn-sm" id="goChapterQuizBtn">📝 Làm bài kiểm tra chương →</button></div>'
                  : '<p class="small muted">Chương này chưa có ngân hàng trắc nghiệm. Giảng viên có thể bổ sung trong bảng điều khiển.</p>')) +
            '</section>' +
          '</div>' +
        '</section>' +

        '<aside class="right-rail stack">' +
          '<section class="card">' +
            '<div class="kicker">Hỏi đáp</div>' +
            '<h3 style="margin-bottom:10px">Hỏi giảng viên</h3>' +
            '<div class="stack" style="gap:8px;max-height:240px;overflow:auto">' +
              db.questions.map(function (q) {
                return '<div style="padding:9px;border-radius:9px;background:var(--card-2);border:1px solid var(--line)" class="small">' +
                  '<strong>' + esc(q.author) + ':</strong> ' + esc(q.text) +
                  (q.reply ? '<div style="margin-top:5px;padding-left:8px;border-left:2px solid var(--brand);color:#1d4ed8"><b>GV:</b> ' + esc(q.reply) + '</div>' : '') +
                '</div>';
              }).join('') +
            '</div>' +
            '<form id="qaForm" style="margin-top:10px;display:flex;gap:6px">' +
              '<input id="qaInput" class="input" placeholder="Đặt câu hỏi..." required>' +
              '<button type="submit" class="btn btn-primary btn-sm">Gửi</button>' +
            '</form>' +
          '</section>' +
        '</aside>' +
      '</div>';

    $$('[data-les]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        state.selectedLessonId = b.getAttribute('data-les');
        state.activeDebugStep = 0;
        saveLS('codeskill_selected_lesson', state.selectedLessonId);
        renderStudentExplain(root);
      });
    });

    $$('[data-step-line]', root).forEach(function (row) {
      row.addEventListener('click', function () {
        var idx = Number(row.getAttribute('data-step-line'));
        state.activeDebugStep = Math.min(idx, lesson.lineByLine.length - 1);
        renderStudentExplain(root);
      });
    });

    $('#prevStepBtn', root).addEventListener('click', function () {
      state.activeDebugStep = Math.max(0, stepIdx - 1);
      renderStudentExplain(root);
    });
    $('#nextStepBtn', root).addEventListener('click', function () {
      state.activeDebugStep = Math.min(lesson.lineByLine.length - 1, stepIdx + 1);
      renderStudentExplain(root);
    });

    $('#runExplainExampleBtn', root).addEventListener('click', function () {
      var con = $('#explainConsole', root);
      var pre = $('#explainConsolePre', root);
      runBrowserSandbox({ mode: 'run', code: lesson.exampleCode, tests: [] })
        .then(function (res) {
          con.hidden = false;
          pre.textContent = (res.logs && res.logs.length) ? res.logs.join('\n') : lesson.exampleOutput;
        })
        .catch(function () {
          con.hidden = false;
          pre.textContent = lesson.exampleOutput;
        });
    });

    $('#markLessonDoneBtn', root).addEventListener('click', function () {
      if (db.doneLessons.indexOf(lesson.id) === -1) {
        db.doneLessons.push(lesson.id);
        saveDB();
      }
      toast('🎉 Đã hoàn thành ' + lesson.title + '!');
      renderStudentExplain(root);
    });

    var markReadBtn = $('#markReadBtn', root);
    if (markReadBtn) {
      markReadBtn.addEventListener('click', function () {
        markLessonRead(lesson);
        toast('Đã đánh dấu đọc xong bài "' + lesson.title + '".');
        renderStudentExplain(root);
      });
    }

    var goQuizBtn = $('#goChapterQuizBtn', root);
    if (goQuizBtn) {
      goQuizBtn.addEventListener('click', function () {
        state.quizChapter = chapterName;
        saveLS('codeskill_quiz_chapter', chapterName);
        window.location.href = 'student-quiz.html';
      });
    }

    // Đồng bộ tiến độ đọc: cuộn đến đâu cộng % đến đó, thời gian đọc cộng theo thời gian thực.
    if (readingTimer) clearInterval(readingTimer);
    readingTimer = setInterval(function () {
      if (document.hidden) return;
      if (addReadingSeconds(chapterName, 5)) {
        var bar = $('#readingMinuteBar', root);
        var text = $('#readingMinuteText', root);
        if (bar) bar.style.width = Math.min(100, Math.round((readingSeconds(chapterName) / (readTarget * 60)) * 100)) + '%';
        if (text) text.textContent = readingMinutes(chapterName) + '/' + readTarget + ' phút';
      }
    }, 5000);

    var scrollTick = null;
    function onLessonScroll() {
      if (scrollTick) return;
      scrollTick = setTimeout(function () {
        scrollTick = null;
        var doc = document.documentElement;
        var max = doc.scrollHeight - window.innerHeight;
        var pct = max > 0 ? Math.min(100, Math.round((window.scrollY / max) * 100)) : 100;
        var justFinished = setLessonScroll(lesson, pct);
        var livePct = readingPercent(chapterName);
        var bar = $('#readingScrollBar', root);
        var text = $('#readingScrollText', root);
        if (bar) bar.style.width = livePct + '%';
        if (text) text.textContent = livePct + '%';
        if (justFinished) toast('Đã đọc xong bài "' + lesson.title + '" — +100% bài này.');
      }, 300);
    }
    window.addEventListener('scroll', onLessonScroll, { passive: true });
    window.addEventListener('pagehide', function () {
      saveDB();
      window.removeEventListener('scroll', onLessonScroll);
    }, { once: true });
    onLessonScroll();

    $('#qaForm', root).addEventListener('submit', function (e) {
      e.preventDefault();
      var text = $('#qaInput', root).value.trim();
      if (!text) return;
      db.questions.push({ id: 'q-' + Date.now(), author: currentUserForRole().fullName, lesson: lesson.title, text: text, reply: '' });
      saveDB();
      toast('Đã gửi câu hỏi tới giảng viên!');
      renderStudentExplain(root);
    });
  }

  /* ---------------- TEACHER (5 screens) ---------------- */
  function attendanceSessionsOrdered() {
    return (db.attendanceSessions || []).slice().sort(function (a, b) {
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });
  }

  function toDatetimeLocal(iso) {
    var d = new Date(iso);
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function dateKeyOf(iso) {
    var d = new Date(iso);
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function renderTeacherAttendance(root) {
    var students = db.users.filter(function (u) { return u.role === 'student'; });
    var ordered = attendanceSessionsOrdered();
    var numbers = {};
    ordered.forEach(function (s, idx) { numbers[s.id] = idx + 1; });
    var sessions = ordered.slice().reverse();
    var activeCount = sessions.filter(function (s) { return new Date(s.endsAt).getTime() > Date.now(); }).length;

    root.innerHTML =
      '<div class="stack">' +
        '<section class="card">' +
          '<div class="card-head">' +
            '<div><div class="kicker">Giảng viên · Điểm danh</div><h1 style="margin:4px 0 0">Mở phiên điểm danh</h1></div>' +
            '<span class="pill ' + (activeCount ? 'ok' : '') + '">' + activeCount + ' phiên đang mở</span>' +
          '</div>' +
          '<p class="small muted">Mở phiên ngay tại đây, đọc mã cho sinh viên. Sau khi phiên kết thúc, bạn có thể sửa giờ kết thúc, xóa phiên hoặc điểm danh thủ công cho từng sinh viên.</p>' +
          '<div class="toolbar">' +
            '<select id="attNewDuration" class="input" aria-label="Thời gian phiên điểm danh mới">' +
              '<option value="5">Mở trong 5 phút</option>' +
              '<option value="10" selected>Mở trong 10 phút</option>' +
              '<option value="15">Mở trong 15 phút</option>' +
              '<option value="30">Mở trong 30 phút</option>' +
            '</select>' +
            '<button type="button" class="btn btn-primary btn-sm" id="attOpenNowBtn">＋ Mở phiên ngay</button>' +
          '</div>' +
          '<div class="grid-3" style="margin-top:12px">' +
            '<div class="card stat-card"><div class="stat-icon">🟢</div><div><div class="stat-value">' + activeCount + '</div><div class="stat-label">Phiên đang mở</div></div></div>' +
            '<div class="card stat-card"><div class="stat-icon">📅</div><div><div class="stat-value">' + sessions.length + '</div><div class="stat-label">Tổng số phiên</div></div></div>' +
            '<div class="card stat-card"><div class="stat-icon">👥</div><div><div class="stat-value">' + students.length + '</div><div class="stat-label">Sinh viên có thể điểm danh</div></div></div>' +
          '</div>' +
        '</section>' +

        '<section class="card">' +
          '<div class="card-head"><div><div class="kicker">Danh sách phiên</div><h2>Lịch sử & chỉnh sửa</h2></div></div>' +
          '<div class="toolbar">' +
            '<select id="attFilterNo" class="input" aria-label="Lọc theo số phiên">' +
              '<option value="all">Phiên: Tất cả' + (sessions.length ? ' (' + sessions.length + ')' : '') + '</option>' +
              ordered.slice().reverse().map(function (s) {
                return '<option value="' + numbers[s.id] + '"' + (String(state.tAttNo) === String(numbers[s.id]) ? ' selected' : '') + '>Phiên #' + numbers[s.id] + ' · ' + esc(s.code) + '</option>';
              }).join('') +
            '</select>' +
            '<input id="attFilterDate" class="input" type="date" aria-label="Lọc phiên theo ngày" value="' + esc(state.tAttDate) + '">' +
            '<button type="button" class="btn btn-ghost btn-sm" id="attClearFilterBtn">Xóa lọc</button>' +
          '</div>' +
          '<div class="stack" style="gap:10px" id="teacherAttList"></div>' +
        '</section>' +
      '</div>';

    function drawSessions() {
      var map = {};
      var filteredSessions = (db.attendanceSessions || []).slice().sort(function (a, b) { return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(); }).filter(function (s) {
        var okNo = state.tAttNo === 'all' || String(numbers[s.id]) === String(state.tAttNo);
        var okDate = !state.tAttDate || dateKeyOf(s.createdAt) === state.tAttDate;
        return okNo && okDate;
      });
      map.html = filteredSessions.map(function (session) {
        var endsMs = new Date(session.endsAt).getTime();
        var isActive = endsMs > Date.now();
        var attended = students.filter(function (s) { return attendanceFor(session.id, s.id); }).length;
        return '<div class="attendance-session' + (isActive ? ' is-active' : '') + '">' +
          '<div class="attendance-head">' +
            '<div><div class="xs dim">Phiên #' + numbers[session.id] + ' · ' + new Date(session.createdAt).toLocaleDateString('vi-VN') + '</div><strong class="attendance-code">' + esc(session.code) + '</strong></div>' +
            '<div style="text-align:right"><span class="pill ' + (isActive ? 'ok' : '') + '">' + (isActive ? 'Đang mở' : 'Đã kết thúc') + '</span><div class="xs dim">' + new Date(session.createdAt).toLocaleTimeString('vi-VN') + ' → ' + new Date(session.endsAt).toLocaleString('vi-VN') + ' · ' + attended + '/' + students.length + ' sinh viên</div></div>' +
          '</div>' +
          '<div class="btn-row" style="margin-top:8px">' +
            '<button type="button" class="btn btn-danger btn-sm" data-att-delete="' + esc(session.id) + '">🗑 Xóa phiên</button>' +
          '</div>' +
          '<details class="path-more" style="margin-top:8px"><summary>✏️ Sửa phiên</summary>' +
            '<form class="stack att-edit-form" data-att-edit="' + esc(session.id) + '" style="gap:8px;margin-top:8px">' +
              '<div class="grid-2">' +
                '<div class="field"><label>Mã điểm danh</label><input class="input mono" name="code" maxlength="8" required value="' + esc(session.code) + '"></div>' +
                '<div class="field"><label>Kết thúc lúc</label><input class="input" type="datetime-local" name="endsAt" required value="' + esc(toDatetimeLocal(session.endsAt)) + '"></div>' +
              '</div>' +
              '<div><button type="submit" class="btn btn-primary btn-sm">Lưu thay đổi</button></div>' +
            '</form>' +
          '</details>' +
          '<details class="path-more" style="margin-top:6px"><summary>👥 Điểm danh thủ công (' + attended + '/' + students.length + ')</summary>' +
            '<div class="stack" style="gap:6px;margin-top:8px">' +
              students.map(function (s) {
                var present = attendanceFor(session.id, s.id);
                return '<div class="attendance-row"><span class="small">' + esc(s.fullName) + ' <span class="xs dim">· ' + esc(s.majorClass || '') + '</span></span>' +
                  '<button type="button" class="btn ' + (present ? 'btn-ok' : 'btn-ghost') + ' btn-sm" data-att-toggle="' + esc(session.id + ':' + s.id) + '">' + (present ? '✓ Có mặt' : 'Điểm danh') + '</button></div>';
              }).join('') +
            '</div>' +
          '</details>' +
        '</div>';
      }).join('') || '<p class="small muted" style="margin:0">Không có phiên nào phù hợp với bộ lọc.</p>';
      $('#teacherAttList', root).innerHTML = map.html;

      $$('[data-att-delete]', root).forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-att-delete');
          var session = (db.attendanceSessions || []).find(function (s) { return s.id === id; });
          if (!session) return;
          confirmDialog({
            title: 'Xóa phiên điểm danh?',
            message: 'Phiên và toàn bộ lượt điểm danh của phiên này sẽ bị xóa. Thao tác không thể hoàn tác.',
            danger: true,
            confirmText: 'Xóa phiên',
            rows: [
              ['Phiên', '#' + numbers[session.id] + ' · ' + session.code],
              ['Ngày tạo', new Date(session.createdAt).toLocaleString('vi-VN')],
              ['Số lượt điểm danh', students.filter(function (s) { return attendanceFor(session.id, s.id); }).length]
            ]
          }).then(function (ok) {
            if (!ok) return;
            db.attendanceSessions = (db.attendanceSessions || []).filter(function (s) { return s.id !== id; });
            db.attendanceRecords = (db.attendanceRecords || []).filter(function (r) { return r.sessionId !== id; });
            state.tAttNo = 'all';
            state.tAttDate = '';
            saveDB();
            toast('Đã xóa phiên điểm danh.');
            renderTeacherAttendance(root);
          });
        });
      });

      $$('[data-att-edit]', root).forEach(function (form) {
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var id = form.getAttribute('data-att-edit');
          var session = (db.attendanceSessions || []).find(function (s) { return s.id === id; });
          if (!session) return;
          var code = form.elements.code.value.trim().toUpperCase();
          var endsValue = form.elements.endsAt.value;
          var endsAt = new Date(endsValue);
          if (code.length < 4) { toast('Mã điểm danh cần ít nhất 4 ký tự.'); return; }
          if (!endsValue || isNaN(endsAt.getTime())) { toast('Vui lòng chọn thời gian kết thúc hợp lệ.'); return; }
          confirmDialog({
            title: 'Cập nhật phiên điểm danh?',
            message: 'Thay đổi mã hoặc giờ kết thúc sẽ áp dụng ngay cho sinh viên.',
            confirmText: 'Lưu thay đổi',
            rows: [
              ['Phiên', '#' + numbers[session.id]],
              ['Mã mới', code],
              ['Kết thúc mới', endsAt.toLocaleString('vi-VN')]
            ]
          }).then(function (ok) {
            if (!ok) return;
            session.code = code;
            session.endsAt = endsAt.toISOString();
            saveDB();
            toast('Đã cập nhật phiên điểm danh.');
            renderTeacherAttendance(root);
          });
        });
      });

      $$('[data-att-toggle]', root).forEach(function (btn) {
        btn.addEventListener('click', function () {
          var parts = btn.getAttribute('data-att-toggle').split(':');
          var sessionId = parts[0];
          var studentId = parts[1];
          var student = students.find(function (s) { return s.id === studentId; });
          if (!student) return;
          var present = attendanceFor(sessionId, studentId);
          confirmDialog({
            title: present ? 'Hủy điểm danh sinh viên?' : 'Điểm danh thủ công?',
            confirmText: present ? 'Hủy điểm danh' : 'Xác nhận có mặt',
            danger: present,
            rows: [
              ['Sinh viên', student.fullName],
              ['Lớp', student.majorClass || 'Chưa xếp lớp'],
              ['Phiên', '#' + numbers[sessionId] + ' · ' + sessionId]
            ]
          }).then(function (ok) {
            if (!ok) return;
            db.attendanceRecords = db.attendanceRecords || [];
            if (present) {
              db.attendanceRecords = db.attendanceRecords.filter(function (r) { return !(r.sessionId === sessionId && r.studentId === studentId); });
            } else {
              db.attendanceRecords.push({ sessionId: sessionId, studentId: studentId, method: 'manual', at: new Date().toISOString() });
            }
            saveDB();
            toast(present ? 'Đã hủy điểm danh.' : 'Đã điểm danh thủ công cho ' + student.fullName + '.');
            renderTeacherAttendance(root);
          });
        });
      });
    }
    drawSessions();

    $('#attFilterNo', root).addEventListener('change', function (e) {
      state.tAttNo = e.target.value;
      drawSessions();
    });
    $('#attFilterDate', root).addEventListener('change', function (e) {
      state.tAttDate = e.target.value;
      drawSessions();
    });
    $('#attClearFilterBtn', root).addEventListener('click', function () {
      state.tAttNo = 'all';
      state.tAttDate = '';
      renderTeacherAttendance(root);
    });

    $('#attOpenNowBtn', root).addEventListener('click', function () {
      var minutes = Number($('#attNewDuration', root).value) || 10;
      var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      var code = '';
      for (var i = 0; i < 6; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
      var endAt = new Date(Date.now() + minutes * 60000);
      confirmDialog({
        title: 'Mở phiên điểm danh ngay?',
        message: 'Mã được sinh ngẫu nhiên và tự đóng sau thời gian đã chọn.',
        confirmText: 'Mở phiên',
        rows: [
          ['Mã điểm danh', code],
          ['Thời gian mở', minutes + ' phút'],
          ['Kết thúc lúc', endAt.toLocaleTimeString('vi-VN')]
        ]
      }).then(function (ok) {
        if (!ok) return;
        db.attendanceSessions = db.attendanceSessions || [];
        db.attendanceSessions.push({ id: 'att-' + Date.now().toString(36), code: code, createdAt: new Date().toISOString(), endsAt: endAt.toISOString() });
        state.tAttNo = 'all';
        state.tAttDate = '';
        saveDB();
        toast('Đã mở phiên điểm danh. Mã: ' + code);
        renderTeacherAttendance(root);
      });
    });
  }

  function renderTeacherDashboard(root) {
    var students = db.users.filter(function (u) { return u.role === 'student'; });
    var risk = students.filter(function (s) { return s.status !== 'active'; });
    var avgProgress = students.length
      ? Math.round(students.reduce(function (acc, s) { return acc + (s.progress || 50); }, 0) / students.length)
      : 0;
    var classList = [];
    students.forEach(function (s) {
      var cls = s.majorClass || 'Chưa xếp lớp';
      if (classList.indexOf(cls) === -1) classList.push(cls);
    });
    var classColors = state.classColors || {};
    var classBrand = classColors.brand || '#2563eb';
    var classCard = classColors.card || '#ffffff';
    var classBg = classColors.bg || '#f4f7fc';

    root.innerHTML =
      '<div class="shell-teacher">' +
        '<div class="stack">' +
          '<div class="grid-4">' +
            '<div class="card stat-card"><div class="stat-icon">👥</div><div><div class="stat-value">' + students.length + '</div><div class="stat-label">Sinh viên lớp</div></div></div>' +
            '<div class="card stat-card"><div class="stat-icon">📈</div><div><div class="stat-value">' + avgProgress + '%</div><div class="stat-label">Tiến độ TB</div></div></div>' +
            '<div class="card stat-card"><div class="stat-icon">⚠️</div><div><div class="stat-value">' + risk.length + '</div><div class="stat-label">Cần hỗ trợ</div></div></div>' +
            '<div class="card stat-card"><div class="stat-icon">🧪</div><div><div class="stat-value">' + db.submissions.length + '</div><div class="stat-label">Bài nộp gần đây</div></div></div>' +
          '</div>' +

          '<section class="card">' +
            '<div class="card-head"><div><div class="kicker">Danh sách lớp</div><h2>Theo dõi từng sinh viên</h2></div><input id="tStuSearch" class="input" style="max-width:220px" type="search" placeholder="Tìm tên, email, lớp..." value="' + esc(state.studentSearch) + '"></div>' +
            '<div class="toolbar">' +
              '<select id="tStuClass" class="input" aria-label="Lọc theo lớp">' +
                '<option value="all">Lớp: Tất cả (' + students.length + ')</option>' +
                classList.map(function (cls) {
                  var count = students.filter(function (s) { return (s.majorClass || 'Chưa xếp lớp') === cls; }).length;
                  return '<option value="' + esc(cls) + '"' + (state.classFilter === cls ? ' selected' : '') + '>' + esc(cls) + ' (' + count + ')</option>';
                }).join('') +
              '</select>' +
              '<select id="tStuStatus" class="input" aria-label="Lọc theo trạng thái">' +
                '<option value="all"' + (state.studentFilter === 'all' ? ' selected' : '') + '>Trạng thái: Tất cả</option>' +
                '<option value="active"' + (state.studentFilter === 'active' ? ' selected' : '') + '>Đang học tốt</option>' +
                '<option value="risk"' + (state.studentFilter === 'risk' ? ' selected' : '') + '>Cần hỗ trợ</option>' +
                '<option value="idle"' + (state.studentFilter === 'idle' ? ' selected' : '') + '>Ít hoạt động</option>' +
              '</select>' +
              '<select id="tStuSort" class="input" aria-label="Sắp xếp danh sách">' +
                '<option value="name"' + (state.studentSort === 'name' ? ' selected' : '') + '>Sắp xếp: Tên A→Z</option>' +
                '<option value="progress-desc"' + (state.studentSort === 'progress-desc' ? ' selected' : '') + '>Tiến độ cao → thấp</option>' +
                '<option value="progress-asc"' + (state.studentSort === 'progress-asc' ? ' selected' : '') + '>Tiến độ thấp → cao</option>' +
              '</select>' +
            '</div>' +
            '<div class="filter-chips" id="tStuFilters">' +
              '<button type="button" class="filter-chip' + (state.studentFilter === 'all' ? ' active' : '') + '" data-tf="all">Tất cả</button>' +
              '<button type="button" class="filter-chip' + (state.studentFilter === 'risk' ? ' active' : '') + '" data-tf="risk">Cần hỗ trợ</button>' +
              '<button type="button" class="filter-chip' + (state.studentFilter === 'idle' ? ' active' : '') + '" data-tf="idle">Ít hoạt động</button>' +
            '</div>' +
            '<div class="table-wrap"><table class="data-table"><thead><tr><th>Sinh viên</th><th>Lớp</th><th>Tiến độ</th><th>Hoạt động</th><th>Trạng thái</th><th style="text-align:right">Giao diện</th></tr></thead><tbody id="tStuRows"></tbody></table></div>' +
          '</section>' +

          '<section class="card">' +
            '<div class="card-head"><div><div class="kicker">Thống kê học tập</div><h2>Thống kê từng sinh viên & biểu đồ</h2></div></div>' +
            '<div class="toolbar">' +
              '<select id="tStuStatsClass" class="input" aria-label="Lọc sinh viên theo lớp">' +
                '<option value="all">Lớp: Tất cả</option>' +
                classList.map(function (cls) {
                  return '<option value="' + esc(cls) + '"' + (state.classFilter === cls ? ' selected' : '') + '>' + esc(cls) + '</option>';
                }).join('') +
              '</select>' +
              '<select id="tStuStatsSel" class="input" style="max-width:320px">' +
                students.filter(function (s) { return state.classFilter === 'all' || (s.majorClass || 'Chưa xếp lớp') === state.classFilter; }).map(function (s) {
                  return '<option value="' + esc(s.id) + '"' + (state.statsStudentId === s.id ? ' selected' : '') + '>' + esc(s.fullName) + ' · ' + esc(s.majorClass || 'CNTT-K48') + '</option>';
                }).join('') +
              '</select>' +
            '</div>' +
            '<div id="tStuStats" class="stack" style="gap:16px"></div>' +
          '</section>' +

          '<section class="card">' +
            '<div class="card-head"><div><div class="kicker">Điểm danh</div><h3>Quản lý phiên điểm danh</h3></div><a class="btn btn-primary btn-sm" href="teacher-attendance.html">Mở trang điểm danh →</a></div>' +
            '<p class="small muted" style="margin:0">Mở phiên ngay, lọc theo số phiên hoặc ngày, sửa giờ kết thúc, xóa phiên và điểm danh thủ công — tất cả trong trang riêng.</p>' +
            '<div class="btn-row" style="margin-top:10px"><span class="pill ' + ((db.attendanceSessions || []).filter(function (s) { return new Date(s.endsAt).getTime() > Date.now(); }).length ? 'ok' : '') + '">' + (db.attendanceSessions || []).length + ' phiên · ' + (db.attendanceSessions || []).filter(function (s) { return new Date(s.endsAt).getTime() > Date.now(); }).length + ' đang mở</span></div>' +
          '</section>' +
'<section class="card">' +
            '<div class="card-head"><div><div class="kicker">Cấu hình học tập</div><h3>Lộ trình & trắc nghiệm</h3></div><a class="btn btn-ghost btn-sm" href="teacher-quiz-bank.html">Mở cấu hình →</a></div>' +
            '<p class="small muted" style="margin:0">Chỉnh số phút đọc mỗi chương, sửa ngân hàng câu hỏi và đặt lại kết quả trắc nghiệm trong trang Ngân hàng câu hỏi.</p>' +
          '</section>' +

          '<div id="dashAnalysis"></div>' +
'<section class="card">' +
            '<div class="card-head"><div><div class="kicker">Giao diện lớp học</div><h2>Gói chủ đề khung trong lớp</h2></div></div>' +
            '<p class="small muted">Giảng viên đổi gói chủ đề cho khu vực nội dung lớp học (khung trong). Khung ngoài do quản trị viên quản lý.</p>' +
            '<div class="field"><label for="classThemeSel">Gói chủ đề lớp học</label><select id="classThemeSel" class="input">' + themeOptionsHtml(state.classTheme) + '</select></div>' +
            '<div class="grid-3" style="margin-top:8px">' +
              '<div class="field"><label for="classColorBrand">Màu nhấn</label><input id="classColorBrand" class="input color-input" type="color" value="' + esc(classBrand) + '"></div>' +
              '<div class="field"><label for="classColorCard">Màu thẻ</label><input id="classColorCard" class="input color-input" type="color" value="' + esc(classCard) + '"></div>' +
              '<div class="field"><label for="classColorBg">Màu nền lớp</label><input id="classColorBg" class="input color-input" type="color" value="' + esc(classBg) + '"></div>' +
            '</div>' +
            '<div class="btn-row"><button type="button" class="btn btn-primary btn-sm" id="applyClassThemeBtn">Áp dụng cho lớp</button><button type="button" class="btn btn-ghost btn-sm" id="resetClassColorsBtn">Đặt lại màu</button></div>' +
                        '<div class="theme-preview" data-preview-theme="' + esc(state.classTheme) + '"><strong>Xem trước khung lớp</strong><span class="small">Màu nhấn, thẻ bài học và nền nội dung đổi theo gói chủ đề và màu bạn chọn.</span></div>' +
          '</section>' +

          
                  '</div>' +

        '<aside class="stack">' +
          '<section class="card">' +
            '<div class="card-head"><div><div class="kicker">Trò chơi ôn luyện</div><h3>Xếp hạng sinh viên</h3></div><a class="btn btn-ghost btn-sm" href="student-game.html">Mở game</a></div>' +
            '<div class="stack" style="gap:8px">' +
              (gameLeaderboard().slice(0, 5).map(function (row, idx) {
                return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><div><strong class="small">#' + (idx + 1) + ' ' + esc(row.studentName) + '</strong><div class="xs dim">' + row.correct + '/' + row.total + ' câu đúng</div></div><span class="pill brand">' + row.score + ' điểm</span></div>';
              }).join('') || '<p class="small muted" style="margin:0">Chưa có sinh viên chơi. Bảng xếp hạng sẽ đồng bộ khi sinh viên hoàn thành vòng chơi.</p>') +
            '</div>' +
          '</section>' +
          '<section class="card">' +
            '<div class="card-head"><div><div class="kicker">Cảnh báo sớm</div><h3>Sinh viên cần chú ý</h3></div></div>' +
            '<div class="stack" style="gap:10px">' +
              risk.map(function (s) {
                return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">' +
                  '<div><strong class="small">' + esc(s.fullName) + '</strong><div class="xs dim">Tiến độ ' + (s.progress || 25) + '% · ' + esc(s.lastActive || '') + '</div></div>' +
                  '<button type="button" class="btn btn-ghost btn-sm" data-remind="' + esc(s.fullName) + '">Nhắc</button>' +
                '</div>';
              }).join('') +
            '</div>' +
          '</section>' +

          '<section class="card">' +
            '<div class="card-head"><div><div class="kicker">Bài nộp mới</div><h3>Điểm chấm tự động</h3></div></div>' +
            '<div class="stack" style="gap:8px">' +
              db.submissions.slice(0, 5).map(function (s) {
                return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">' +
                  '<div class="truncate"><strong class="small">' + esc(s.studentName) + '</strong><div class="xs dim truncate">' + esc(s.assignmentTitle) + '</div></div>' +
                  '<span class="pill ' + (s.score === 100 ? 'ok' : 'bad') + '">' + s.score + 'đ</span>' +
                '</div>';
              }).join('') +
            '</div>' +
          '</section>' +
        '</aside>' +
      '</div>';

    function drawRows() {
      var q = state.studentSearch.trim().toLowerCase();
      var rows = students.filter(function (s) {
        var okF = state.studentFilter === 'all' || s.status === state.studentFilter;
        var okC = state.classFilter === 'all' || (s.majorClass || 'Chưa xếp lớp') === state.classFilter;
        var okQ = !q || (s.fullName + ' ' + s.email + ' ' + (s.majorClass || '')).toLowerCase().indexOf(q) !== -1;
        return okF && okC && okQ;
      });
      rows.sort(function (a, b) {
        if (state.studentSort === 'progress-desc') return (Number(b.progress) || 0) - (Number(a.progress) || 0);
        if (state.studentSort === 'progress-asc') return (Number(a.progress) || 0) - (Number(b.progress) || 0);
        return String(a.fullName).localeCompare(String(b.fullName), 'vi');
      });
      $('#tStuRows', root).innerHTML = rows.map(function (s) {
        var pillCls = s.status === 'active' ? 'ok' : s.status === 'risk' ? 'warn' : '';
        var pillTxt = s.status === 'active' ? 'Đang học tốt' : s.status === 'risk' ? 'Cần hỗ trợ' : 'Ít hoạt động';
        return '<tr>' +
          '<td><strong>' + esc(s.fullName) + '</strong><div class="xs dim">' + esc(s.email) + '</div></td>' +
          '<td>' + esc(s.majorClass || 'CNTT-K48') + '</td>' +
          '<td><div style="display:flex;align-items:center;gap:8px"><div class="progress-track" style="width:90px"><span style="width:' + (s.progress || 50) + '%"></span></div><span class="xs">' + (s.progress || 50) + '%</span></div></td>' +
          '<td class="xs dim">' + esc(s.lastActive || 'Hôm nay') + '</td>' +
          '<td><span class="pill ' + pillCls + '">' + pillTxt + '</span></td>' +
          '<td style="text-align:right"><button type="button" class="btn btn-ghost btn-sm" data-view-student="' + esc(s.id) + '">👁 Xem giao diện</button></td>' +
        '</tr>';
      }).join('') || '<tr><td colspan="6" class="muted" style="text-align:center">Không có sinh viên phù hợp với bộ lọc.</td></tr>';

      $$('[data-view-student]', root).forEach(function (btn) {
        btn.addEventListener('click', function () {
          var studentId = btn.getAttribute('data-view-student');
          var student = students.find(function (s) { return s.id === studentId; });
          if (!student) return;
          confirmDialog({
            title: 'Xem giao diện của sinh viên?',
            message: 'Bạn sẽ chuyển sang giao diện dành cho sinh viên và xem đúng dữ liệu của sinh viên này. Có thể thoát bất cứ lúc nào bằng nút "Thoát chế độ xem".',
            confirmText: 'Xem giao diện',
            rows: [
              ['Sinh viên', student.fullName],
              ['Lớp', student.majorClass || 'Chưa xếp lớp'],
              ['Email', student.email],
              ['Tiến độ', (Number(student.progress) || 0) + '%']
            ]
          }).then(function (ok) {
            if (!ok) return;
            state.previewStudentId = student.id;
            state.role = 'student';
            saveLS('codeskill_preview_student', student.id);
            saveLS('codeskill_demo_role', 'student');
            window.location.href = 'student-dashboard.html';
          });
        });
      });
    }
    drawRows();

    function studentStats(user) {
      var subs = db.submissions.filter(function (s) {
        return s.studentEmail === user.email || s.studentName === user.fullName;
      });
      var derived = false;
      var series = subs.slice(0, 5).reverse().map(function (s, idx) {
        return { label: 'Lần ' + (idx + 1), value: Number(s.score) || 0 };
      });
      if (!series.length) {
        var p = Number(user.progress) || 50;
        series = [
          { label: 'Bài 1', value: Math.max(0, p - 20) },
          { label: 'Bài 2', value: Math.max(0, p - 10) },
          { label: 'Hiện tại', value: p }
        ];
        derived = true;
      }
      var avg = subs.length
        ? Math.round(subs.reduce(function (acc, s) { return acc + (Number(s.score) || 0); }, 0) / subs.length)
        : (Number(user.progress) || 0);
      return { subs: subs, series: series, derived: derived, avg: avg };
    }

    function drawStudentStats() {
      var scoped = students.filter(function (s) { return state.classFilter === 'all' || (s.majorClass || 'Chưa xếp lớp') === state.classFilter; });
      var student = scoped.find(function (s) { return s.id === state.statsStudentId; }) || scoped[0];
      if (!student) {
        $('#tStuStats', root).innerHTML = '<p class="muted small">Lớp đang lọc chưa có sinh viên.</p>';
        return;
      }
      state.statsStudentId = student.id;
      var info = studentStats(student);
      var total = student.totalCount || db.assignments.length;
      var done = student.doneCount != null ? student.doneCount : Math.round(((Number(student.progress) || 0) / 100) * total);
      var classSeries = scoped.map(function (s) {
        var parts = String(s.fullName).trim().split(/\s+/);
        return { label: parts[parts.length - 1] || s.fullName, value: Number(s.progress) || 0 };
      });

      $('#tStuStats', root).innerHTML =
        '<div class="grid-4">' +
          '<div class="card stat-card"><div class="stat-icon">📈</div><div><div class="stat-value">' + (Number(student.progress) || 0) + '%</div><div class="stat-label">Tiến độ</div><div class="stat-delta">' + done + '/' + total + ' bài</div></div></div>' +
          '<div class="card stat-card"><div class="stat-icon">🎯</div><div><div class="stat-value">' + info.avg + 'đ</div><div class="stat-label">Điểm trung bình</div><div class="stat-delta">' + info.subs.length + ' bài nộp</div></div></div>' +
          '<div class="card stat-card"><div class="stat-icon">⚡</div><div><div class="stat-value">' + (Number(student.xp) || 0) + '</div><div class="stat-label">Điểm XP</div></div></div>' +
          '<div class="card stat-card"><div class="stat-icon">🔥</div><div><div class="stat-value">' + (Number(student.streak) || 0) + '</div><div class="stat-label">Chuỗi ngày học</div></div></div>' +
        '</div>' +
        '<div>' +
          '<div class="kicker">Điểm các bài nộp gần đây · ' + esc(student.fullName) + '</div>' +
          barChart(info.series, 'đ') +
          (info.derived ? '<p class="xs dim" style="margin:6px 0 0">Sinh viên chưa có bài nộp — biểu đồ minh họa theo tiến độ hiện tại.</p>' : '') +
        '</div>' +
        '<div>' +
          '<div class="kicker">Biểu đồ tiến độ từng sinh viên trong lớp</div>' +
          barChart(classSeries, '%') +
        '</div>';
    }
    drawStudentStats();

    $('#tStuStatsSel', root).addEventListener('change', function (e) {
      state.statsStudentId = e.target.value;
      drawStudentStats();
    });

    $('#tStuStatsClass', root).addEventListener('change', function (e) {
      state.classFilter = e.target.value;
      state.statsStudentId = null;
      renderTeacherDashboard(root);
    });

    $('#applyClassThemeBtn', root).addEventListener('click', function () {
      state.classTheme = $('#classThemeSel', root).value;
      state.classColors = {
        brand: $('#classColorBrand', root).value,
        card: $('#classColorCard', root).value,
        bg: $('#classColorBg', root).value
      };
      saveLS('codeskill_class_theme', state.classTheme);
      saveLS('codeskill_class_colors', state.classColors);
      applyThemes();
      var preview = $('.theme-preview', root);
      if (preview) preview.setAttribute('data-preview-theme', state.classTheme);
      toast('Đã áp dụng chủ đề và màu cho lớp học.');
    });

    $('#resetClassColorsBtn', root).addEventListener('click', function () {
      state.classColors = {};
      saveLS('codeskill_class_colors', {});
      applyThemes();
      renderTeacherDashboard(root);
      toast('Đã đặt lại màu lớp học.');
    });

    $('#tStuSearch', root).addEventListener('input', function (e) { state.studentSearch = e.target.value; drawRows(); });
    $('#tStuClass', root).addEventListener('change', function (e) { state.classFilter = e.target.value; drawRows(); });
    $('#tStuStatus', root).addEventListener('change', function (e) { state.studentFilter = e.target.value; renderTeacherDashboard(root); });
    $('#tStuSort', root).addEventListener('change', function (e) { state.studentSort = e.target.value; drawRows(); });
    $$('[data-tf]', root).forEach(function (b) {
      b.addEventListener('click', function () { state.studentFilter = b.getAttribute('data-tf'); renderTeacherDashboard(root); });
    });
    $$('[data-remind]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        b.disabled = true;
        b.textContent = 'Đã nhắc';
        toast('Đã gửi nhắc nhở tới ' + b.getAttribute('data-remind'));
      });
    });

    var analysisHost = $('#dashAnalysis', root);
    if (analysisHost) renderTeacherAnalysis(analysisHost);
  }

  function renderTeacherProblems(root) {
    root.innerHTML =
      '<div class="stack">' +
        '<div class="grid-2">' +
          '<section class="card">' +
            '<div class="kicker">Giảng viên · C/R/U/D</div>' +
            '<h2>Tạo / Cập nhật Bài tập Python</h2>' +
            '<form id="teacherProbForm" style="margin-top:12px">' +
              '<input type="hidden" id="tpEditId">' +
              '<div class="import-box">' +
                '<input type="file" id="tpFileInput" accept=".txt,.md,.markdown,.py,.json,text/plain,text/markdown" hidden>' +
                '<button type="button" class="btn btn-dark btn-sm" id="tpFilePickBtn">📤 Tải đề từ file</button>' +
                '<span class="xs dim" id="tpFileName">Hoặc nhập tay bên dưới</span>' +
              '</div>' +
              '<p class="xs muted" style="margin:0 0 10px">Hỗ trợ .txt/.md (đề bài), .py (code mẫu) và .json (điền tự động đủ trường). Tải file không ghi đè nếu bạn muốn nhập tay.</p>' +
              '<div class="field"><label for="tpTitle">Tên bài tập *</label><input id="tpTitle" class="input" required placeholder="VD: Đếm số chẵn trong danh sách"></div>' +
              '<div class="grid-2">' +
                '<div class="field"><label for="tpTopic">Chủ đề</label><input id="tpTopic" class="input" value="Vòng lặp for / while"></div>' +
                '<div class="field"><label for="tpDiff">Độ khó</label><select id="tpDiff" class="input"><option>Dễ</option><option>Trung bình</option><option>Khó</option></select></div>' +
              '</div>' +
              '<div class="field"><label for="tpFn">Tên hàm chấm (Python)</label><input id="tpFn" class="input mono" value="solve"></div>' +
              '<div class="field"><label for="tpStmt">Đề bài chi tiết *</label><textarea id="tpStmt" class="input" rows="2" required placeholder="Mô tả yêu cầu bài toán..."></textarea></div>' +
              '<div class="field"><label for="tpStarter">Code mẫu / Đáp án khởi tạo</label><textarea id="tpStarter" class="input mono" rows="3">def solve(n):\n    return 0</textarea></div>' +
              '<label class="btn-row small" style="margin-bottom:12px"><input type="checkbox" id="tpPublic" checked> Công khai cho Khách tham quan</label>' +
              '<div class="btn-row"><button type="submit" class="btn btn-primary">Lưu bài tập</button><button type="button" class="btn btn-ghost" id="tpResetBtn">Làm mới form</button></div>' +
            '</form>' +
          '</section>' +

          '<section class="card">' +
            '<div class="kicker">Studio Bài giảng</div>' +
            '<h2>Soạn nhanh Bài giảng Python (RPG / Chuẩn)</h2>' +
            '<form id="teacherLessonForm" style="margin-top:12px">' +
              '<div class="field"><label for="tlTitle">Tiêu đề bài giảng *</label><input id="tlTitle" class="input" required placeholder="VD: Bài 5 · Từ điển (Dictionary) & Kho báu"></div>' +
              '<div class="grid-2">' +
                '<div class="field"><label for="tlTopic">Chủ đề</label><input id="tlTopic" class="input" value="Danh sách (List) & Chuỗi"></div>' +
                '<div class="field"><label for="tlTheme">Theme</label><select id="tlTheme" class="input"><option value="rpg">RPG Quest</option><option value="standard">Chuẩn</option></select></div>' +
              '</div>' +
              '<div class="field"><label for="tlTheory">Lý thuyết cốt lõi *</label><textarea id="tlTheory" class="input" rows="2" required></textarea></div>' +
              '<div class="field"><label for="tlCode">Code Python ví dụ</label><textarea id="tlCode" class="input mono" rows="3">ds = [10, 20, 30]\nprint(sum(ds))</textarea></div>' +
              '<button type="submit" class="btn btn-dark">Xuất bản bài giảng</button>' +
            '</form>' +
          '</section>' +
        '</div>' +

        '<section class="card">' +
          '<div class="card-head"><div><div class="kicker">Ngân hàng bài tập</div><h2>Danh sách Bài tập hiện có (<span id="tpCount">' + db.assignments.length + '</span>)</h2></div></div>' +
          '<div class="toolbar">' +
            '<input id="tpSearch" class="input search-box" type="search" placeholder="Tìm theo tên bài, chủ đề..." value="' + esc(state.tpSearch) + '">' +
            '<select id="tpFilterTopic" class="input" aria-label="Lọc theo chủ đề">' +
              '<option value="all">Chủ đề: Tất cả</option>' +
              db.assignments.map(function (a) { return a.topic; }).filter(function (t, i, arr) { return t && arr.indexOf(t) === i; }).map(function (topic) {
                return '<option value="' + esc(topic) + '"' + (state.tpTopic === topic ? ' selected' : '') + '>' + esc(topic) + '</option>';
              }).join('') +
            '</select>' +
            '<select id="tpFilterDiff" class="input" aria-label="Lọc theo độ khó">' +
              '<option value="all">Độ khó: Tất cả</option>' +
              '<option value="Dễ"' + (state.tpDiff === 'Dễ' ? ' selected' : '') + '>Dễ</option>' +
              '<option value="Trung bình"' + (state.tpDiff === 'Trung bình' ? ' selected' : '') + '>Trung bình</option>' +
              '<option value="Khó"' + (state.tpDiff === 'Khó' ? ' selected' : '') + '>Khó</option>' +
            '</select>' +
            '<select id="tpFilterPublic" class="input" aria-label="Lọc theo hiển thị">' +
              '<option value="all"' + (state.tpPublic === 'all' ? ' selected' : '') + '>Hiển thị: Tất cả</option>' +
              '<option value="public"' + (state.tpPublic === 'public' ? ' selected' : '') + '>Công khai</option>' +
              '<option value="private"' + (state.tpPublic === 'private' ? ' selected' : '') + '>Riêng tư</option>' +
            '</select>' +
          '</div>' +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>Bài tập</th><th>Chủ đề</th><th>Độ khó</th><th>Ngôn ngữ</th><th>Hiển thị</th><th style="text-align:right">Thao tác</th></tr></thead><tbody id="tpListBody"></tbody></table></div>' +
        '</section>' +
      '</div>';

    function drawList() {
      var q = state.tpSearch.trim().toLowerCase();
      var list = db.assignments.filter(function (a) {
        var okQ = !q || (a.title + ' ' + a.topic + ' ' + (a.statement || '')).toLowerCase().indexOf(q) !== -1;
        var okT = state.tpTopic === 'all' || a.topic === state.tpTopic;
        var okD = state.tpDiff === 'all' || a.difficulty === state.tpDiff;
        var okP = state.tpPublic === 'all' || (state.tpPublic === 'public' ? a.isPublic !== false : a.isPublic === false);
        return okQ && okT && okD && okP;
      });
      $('#tpCount', root).textContent = list.length;
      $('#tpListBody', root).innerHTML = list.map(function (a) {
        return '<tr>' +
          '<td><strong>' + esc(a.title) + '</strong></td>' +
          '<td>' + esc(a.topic) + '</td>' +
          '<td>' + difficultyBadge(a.difficulty) + '</td>' +
          '<td>' + langBadge(a.language) + '</td>' +
          '<td><button type="button" class="btn btn-ghost btn-sm" data-toggle-pub="' + esc(a.id) + '">' + (a.isPublic ? 'Public' : 'Riêng tư') + '</button></td>' +
          '<td style="text-align:right"><div class="btn-row" style="justify-content:flex-end">' +
            '<button type="button" class="btn btn-ghost btn-sm" data-edit-prob="' + esc(a.id) + '">Sửa</button>' +
            '<button type="button" class="btn btn-danger btn-sm" data-del-prob="' + esc(a.id) + '">Xóa</button>' +
          '</div></td>' +
        '</tr>';
      }).join('') || '<tr><td colspan="6" class="muted" style="text-align:center;padding:20px">Không có bài tập phù hợp với bộ lọc.</td></tr>';

      $$('[data-toggle-pub]', root).forEach(function (b) {
        b.addEventListener('click', function () {
          var item = db.assignments.find(function (x) { return x.id === b.getAttribute('data-toggle-pub'); });
          if (!item) return;
          var nextPublic = !item.isPublic;
          confirmDialog({
            title: nextPublic ? 'Công khai bài tập?' : 'Chuyển bài tập sang riêng tư?',
            message: 'Thao tác này thay đổi quyền hiển thị của bài tập với Khách tham quan.',
            confirmText: nextPublic ? 'Công khai' : 'Chuyển riêng tư',
            rows: [
              ['Thao tác', nextPublic ? 'Công khai bài tập' : 'Chuyển sang riêng tư'],
              ['Bài tập', item.title],
              ['Hiển thị mới', nextPublic ? 'Public' : 'Riêng tư']
            ]
          }).then(function (ok) {
            if (!ok) return;
            item.isPublic = nextPublic;
            saveDB();
            drawList();
            toast(nextPublic ? 'Đã công khai bài tập.' : 'Đã chuyển bài tập sang riêng tư.');
          });
        });
      });

      $$('[data-edit-prob]', root).forEach(function (b) {
        b.addEventListener('click', function () {
          var item = db.assignments.find(function (x) { return x.id === b.getAttribute('data-edit-prob'); });
          if (!item) return;
          $('#tpEditId', root).value = item.id;
          $('#tpTitle', root).value = item.title;
          $('#tpTopic', root).value = item.topic;
          $('#tpDiff', root).value = item.difficulty;
          $('#tpFn', root).value = item.fnName || 'solve';
          $('#tpStmt', root).value = item.statement;
          $('#tpStarter', root).value = item.starterCode;
          $('#tpPublic', root).checked = item.isPublic !== false;
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
      });

      $$('[data-del-prob]', root).forEach(function (b) {
        b.addEventListener('click', function () {
          var id = b.getAttribute('data-del-prob');
          var item = db.assignments.find(function (x) { return x.id === id; });
          if (!item) return;
          confirmDialog({
            title: 'Xóa bài tập này?',
            message: 'Bài tập sẽ bị xóa khỏi ngân hàng bài tập và không thể hoàn tác.',
            danger: true,
            confirmText: 'Xóa bài tập',
            rows: [
              ['Thao tác', 'Xóa bài tập'],
              ['Bài tập', item.title],
              ['Chủ đề', item.topic],
              ['Độ khó', item.difficulty]
            ]
          }).then(function (ok) {
            if (!ok) return;
            cascadeDeleteAssignment(id);
            saveDB();
            toast('Đã xóa bài tập và các bài nộp liên quan.');
            renderTeacherProblems(root);
          });
        });
      });
    }
    drawList();

    $('#tpSearch', root).addEventListener('input', function (e) { state.tpSearch = e.target.value; drawList(); });
    $('#tpFilterTopic', root).addEventListener('change', function (e) { state.tpTopic = e.target.value; drawList(); });
    $('#tpFilterDiff', root).addEventListener('change', function (e) { state.tpDiff = e.target.value; drawList(); });
    $('#tpFilterPublic', root).addEventListener('change', function (e) { state.tpPublic = e.target.value; drawList(); });

    var tpFileInput = $('#tpFileInput', root);
    $('#tpFilePickBtn', root).addEventListener('click', function () { tpFileInput.click(); });
    tpFileInput.addEventListener('change', function () {
      var file = tpFileInput.files && tpFileInput.files[0];
      if (!file) return;
      if (file.size > 200 * 1024) { toast('File quá lớn. Vui lòng chọn file dưới 200KB.'); tpFileInput.value = ''; return; }
      var ext = (file.name.split('.').pop() || '').toLowerCase();
      if (['txt', 'md', 'markdown', 'py', 'json'].indexOf(ext) === -1) {
        toast('Chỉ hỗ trợ file .txt, .md, .py hoặc .json.');
        tpFileInput.value = '';
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        var text = String(reader.result || '').replace(/^\uFEFF/, '');
        var baseName = file.name.replace(/\.[^.]+$/, '');
        if (ext === 'json') {
          var data;
          try { data = JSON.parse(text); } catch (err) { toast('File JSON không hợp lệ.'); return; }
          if (data.title) $('#tpTitle', root).value = data.title;
          if (data.topic) $('#tpTopic', root).value = data.topic;
          if (data.difficulty) $('#tpDiff', root).value = data.difficulty;
          if (data.fnName) $('#tpFn', root).value = data.fnName;
          if (data.statement) $('#tpStmt', root).value = data.statement;
          if (data.starterCode) $('#tpStarter', root).value = data.starterCode;
          if (typeof data.isPublic === 'boolean') $('#tpPublic', root).checked = data.isPublic;
        } else if (ext === 'py') {
          $('#tpStarter', root).value = text;
          if (!$('#tpTitle', root).value.trim()) $('#tpTitle', root).value = baseName;
          if (!$('#tpStmt', root).value.trim()) $('#tpStmt', root).value = 'Hoàn thiện hàm trong file ' + file.name + ' theo yêu cầu của giảng viên.';
        } else {
          $('#tpStmt', root).value = text;
          if (!$('#tpTitle', root).value.trim()) $('#tpTitle', root).value = baseName;
        }
        $('#tpFileName', root).textContent = 'Đã nạp: ' + file.name;
        toast('Đã nạp nội dung từ ' + file.name + '. Kiểm tra lại rồi bấm Lưu bài tập.');
      };
      reader.onerror = function () { toast('Không đọc được file.'); };
      reader.readAsText(file, 'UTF-8');
    });

    $('#tpResetBtn', root).addEventListener('click', function () {
      $('#teacherProbForm', root).reset();
      $('#tpEditId', root).value = '';
      $('#tpFileName', root).textContent = 'Hoặc nhập tay bên dưới';
      tpFileInput.value = '';
    });

    $('#teacherProbForm', root).addEventListener('submit', function (e) {
      e.preventDefault();
      var form = e.target;
      var editId = $('#tpEditId', root).value;
      var payload = {
        title: $('#tpTitle', root).value.trim(),
        topic: $('#tpTopic', root).value.trim(),
        difficulty: $('#tpDiff', root).value,
        language: 'python',
        fnName: $('#tpFn', root).value.trim() || 'solve',
        statement: $('#tpStmt', root).value.trim(),
        starterCode: $('#tpStarter', root).value,
        isPublic: $('#tpPublic', root).checked
      };
      confirmDialog({
        title: editId ? 'Cập nhật bài tập?' : 'Thêm bài tập mới?',
        message: 'Vui lòng kiểm tra lại thông tin trước khi lưu vào ngân hàng bài tập.',
        confirmText: editId ? 'Lưu cập nhật' : 'Thêm bài tập',
        rows: [
          ['Thao tác', editId ? 'Cập nhật bài tập' : 'Thêm bài tập mới'],
          ['Tên bài tập', payload.title],
          ['Chủ đề', payload.topic],
          ['Độ khó', payload.difficulty],
          ['Ngôn ngữ', 'Python 3'],
          ['Hiển thị', payload.isPublic ? 'Công khai' : 'Riêng tư']
        ]
      }).then(function (ok) {
        if (!ok) return;
        if (editId) {
          var existing = db.assignments.find(function (x) { return x.id === editId; });
          if (existing) {
            Object.assign(existing, payload);
            syncSubmissionsForAssignment(existing);
          }
          toast('Đã cập nhật bài tập và đồng bộ bài nộp!');
        } else {
          db.assignments.push(Object.assign({
            id: 'py-' + Date.now().toString(36),
            sampleIo: 'Ví dụ chuẩn',
            struggleRate: 15,
            testCases: [{ name: 'Test mẫu', args: [5], input: '5', expected: 0, visible: true }]
          }, payload));
          toast('Đã thêm bài tập mới!');
        }
        saveDB();
        form.reset();
        renderTeacherProblems(root);
      });
    });

    $('#teacherLessonForm', root).addEventListener('submit', function (e) {
      e.preventDefault();
      var form = e.target;
      var code = $('#tlCode', root).value;
      var theory = $('#tlTheory', root).value.trim();
      var lessonTitle = $('#tlTitle', root).value.trim();
      confirmDialog({
        title: 'Xuất bản bài giảng mới?',
        message: 'Bài giảng sẽ được thêm vào giáo trình và hiển thị cho sinh viên.',
        confirmText: 'Xuất bản',
        rows: [
          ['Thao tác', 'Thêm bài giảng'],
          ['Tiêu đề', lessonTitle],
          ['Chủ đề', $('#tlTopic', root).value.trim()],
          ['Theme', $('#tlTheme', root).value === 'rpg' ? 'RPG Quest' : 'Chuẩn']
        ]
      }).then(function (ok) {
        if (!ok) return;
        db.lessons.push({
          id: 'les-' + Date.now().toString(36),
          chapter: 'Chương bổ sung',
          title: lessonTitle,
          topic: $('#tlTopic', root).value.trim(),
          theme: $('#tlTheme', root).value,
          isPublic: true,
          duration: '20 phút',
          complexity: 'O(n)',
          tips: 'Viết hàm nhỏ gọn và kiểm thử biên.',
          summary: theory.slice(0, 100),
          theory: theory,
          exampleCode: code,
          exampleOutput: 'OK',
          lineByLine: [{ line: 1, code: code.split('\n')[0] || '', explain: 'Khởi tạo dữ liệu ví dụ.', state: 'Init' }],
          quiz: { question: 'Chỉ số đầu tiên của list trong Python là?', options: ['0', '1', '-1', 'Không xác định'], answerIndex: 0 }
        });
        saveDB();
        form.reset();
        toast('Đã xuất bản bài giảng Python mới!');
      });
    });
  }

  function renderTeacherTestCases(root) {
    var ass = getSelectedAssignment();
    root.innerHTML =
      '<div class="grid-2">' +
        '<section class="card">' +
          '<div class="kicker">Giảng viên · C/R/U</div>' +
          '<h1>Cấu hình bộ Test Case</h1>' +
          '<div class="field" style="margin-top:12px">' +
            '<label for="tcProbSel">Chọn bài tập cần cấu hình test</label>' +
            '<select id="tcProbSel" class="input">' +
              db.assignments.map(function (a) {
                return '<option value="' + esc(a.id) + '"' + (a.id === ass.id ? ' selected' : '') + '>' + esc(a.title) + ' (' + a.language.toUpperCase() + ')</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<form id="addTcForm">' +
            '<div class="field"><label for="tcName">Tên test case</label><input id="tcName" class="input" required placeholder="VD: Trường hợp số âm"></div>' +
            '<div class="field"><label for="tcArgs">Đầu vào (JSON args cho Python)</label><input id="tcArgs" class="input mono" required placeholder="VD: [10] hoặc [[-2, 4]]"></div>' +
            '<div class="field"><label for="tcExp">Kết quả mong đợi (JSON hoặc chuỗi)</label><input id="tcExp" class="input mono" required placeholder="VD: 30"></div>' +
            '<label class="btn-row small" style="margin-bottom:12px"><input type="checkbox" id="tcVisible" checked> Hiển thị chi tiết cho sinh viên (bỏ tick để tạo Test ẩn)</label>' +
            '<button type="submit" class="btn btn-primary">Thêm Test Case</button>' +
          '</form>' +
        '</section>' +

        '<section class="card">' +
          '<div class="card-head"><div><div class="kicker">Bộ kiểm thử hiện tại</div><h2>' + esc(ass.title) + '</h2></div><span class="pill brand"><span id="tcCount">' + (ass.testCases || []).length + '</span> test</span></div>' +
          '<div class="toolbar">' +
            '<input id="tcSearch" class="input search-box" type="search" placeholder="Tìm test theo tên, đầu vào, kết quả..." value="' + esc(state.tcSearch) + '">' +
            '<select id="tcFilter" class="input" aria-label="Lọc test case">' +
              '<option value="all"' + (state.tcFilter === 'all' ? ' selected' : '') + '>Loại: Tất cả</option>' +
              '<option value="visible"' + (state.tcFilter === 'visible' ? ' selected' : '') + '>Công khai</option>' +
              '<option value="hidden"' + (state.tcFilter === 'hidden' ? ' selected' : '') + '>Test ẩn</option>' +
            '</select>' +
          '</div>' +
          '<div id="tcList" class="stack" style="gap:8px"></div>' +
        '</section>' +
      '</div>';

    function drawTC() {
      var q = state.tcSearch.trim().toLowerCase();
      var list = (ass.testCases || []).map(function (tc, idx) { return { tc: tc, idx: idx }; }).filter(function (item) {
        var tc = item.tc;
        var haystack = ((tc.name || '') + ' ' + (tc.input || '') + ' ' + String(tc.expected)).toLowerCase();
        var okQ = !q || haystack.indexOf(q) !== -1;
        var okF = state.tcFilter === 'all' || (state.tcFilter === 'hidden' ? tc.visible === false : tc.visible !== false);
        return okQ && okF;
      });
      $('#tcCount', root).textContent = list.length;
      $('#tcList', root).innerHTML = list.map(function (item) {
        var tc = item.tc;
        var idx = item.idx;
        return '<div style="padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--card-2);display:flex;justify-content:space-between;align-items:center;gap:8px">' +
          '<div>' +
            '<strong class="small">Test #' + (idx + 1) + ' · ' + esc(tc.name || '') + '</strong> ' +
            '<span class="pill ' + (tc.visible === false ? 'warn' : 'ok') + '">' + (tc.visible === false ? 'Ẩn' : 'Công khai') + '</span>' +
            '<div class="xs mono dim" style="margin-top:3px">In: ' + esc(tc.input || JSON.stringify(tc.args)) + ' → Out: ' + esc(String(tc.expected)) + '</div>' +
          '</div>' +
          '<button type="button" class="btn btn-danger btn-sm" data-del-tc="' + idx + '">Xóa</button>' +
        '</div>';
      }).join('') || '<p class="muted small">Không có test case phù hợp với bộ lọc.</p>';

      $$('[data-del-tc]', root).forEach(function (b) {
        b.addEventListener('click', function () {
          var idx = Number(b.getAttribute('data-del-tc'));
          var tc = ass.testCases[idx];
          if (!tc) return;
          confirmDialog({
            title: 'Xóa test case này?',
            message: 'Test case sẽ bị xóa khỏi bộ kiểm thử của bài tập.',
            danger: true,
            confirmText: 'Xóa test case',
            rows: [
              ['Thao tác', 'Xóa test case'],
              ['Bài tập', ass.title],
              ['Test case', 'Test #' + (idx + 1) + ' · ' + (tc.name || '')],
              ['Đầu vào', tc.input || JSON.stringify(tc.args)]
            ]
          }).then(function (ok) {
            if (!ok) return;
            ass.testCases.splice(idx, 1);
            saveDB();
            renderTeacherTestCases(root);
            toast('Đã xóa test case.');
          });
        });
      });
    }
    drawTC();

    $('#tcProbSel', root).addEventListener('change', function (e) {
      state.selectedAssignmentId = e.target.value;
      saveLS('codeskill_selected_assignment', state.selectedAssignmentId);
      renderTeacherTestCases(root);
    });
    $('#tcSearch', root).addEventListener('input', function (e) { state.tcSearch = e.target.value; drawTC(); });
    $('#tcFilter', root).addEventListener('change', function (e) { state.tcFilter = e.target.value; drawTC(); });

    $('#addTcForm', root).addEventListener('submit', function (e) {
      e.preventDefault();
      var form = e.target;
      var rawArgs = $('#tcArgs', root).value.trim();
      var rawExp = $('#tcExp', root).value.trim();
      var parsedArgs = [rawArgs];
      var parsedExp = rawExp;
      try { parsedArgs = JSON.parse(rawArgs); if (!Array.isArray(parsedArgs)) parsedArgs = [parsedArgs]; } catch (err) { /* keep raw */ }
      try { parsedExp = JSON.parse(rawExp); } catch (err) { /* keep raw */ }

      var tcPayload = {
        name: $('#tcName', root).value.trim(),
        args: parsedArgs,
        input: rawArgs,
        expected: parsedExp,
        visible: $('#tcVisible', root).checked
      };
      confirmDialog({
        title: 'Thêm test case mới?',
        message: 'Test case sẽ được thêm vào bộ kiểm thử của bài tập đang chọn.',
        confirmText: 'Thêm test case',
        rows: [
          ['Thao tác', 'Thêm test case'],
          ['Bài tập', ass.title],
          ['Tên test case', tcPayload.name],
          ['Đầu vào', tcPayload.input],
          ['Kết quả mong đợi', String(tcPayload.expected)],
          ['Hiển thị', tcPayload.visible ? 'Công khai' : 'Ẩn']
        ]
      }).then(function (ok) {
        if (!ok) return;
        ass.testCases.push(tcPayload);
        saveDB();
        form.reset();
        toast('Đã cập nhật bộ test case!');
        renderTeacherTestCases(root);
      });
    });
  }

  function renderTeacherQuizBank(root) {
    var chapters = orderedChapters();
    if (!chapters.length) {
      root.innerHTML = '<section class="card"><p class="muted">Chưa có chương nào. Hãy tạo bài giảng trước.</p></section>';
      return;
    }
    if (!state.quizBankChapter || chapters.indexOf(state.quizBankChapter) === -1) state.quizBankChapter = chapters[0];
    var chapter = state.quizBankChapter;
    var questions = (db.quizzes && db.quizzes[chapter]) || [];
    var editIndex = state.quizBankEditIndex;
    var editing = editIndex >= 0 && editIndex < questions.length ? questions[editIndex] : null;
    var template = DEFAULT_DB.quizzes && DEFAULT_DB.quizzes[chapter];

    root.innerHTML =
      '<div class="stack">' +
        '<section class="card">' +
          '<div class="card-head">' +
            '<div><div class="kicker">Giảng viên · Ngân hàng câu hỏi</div><h1 style="margin:4px 0 0">Trắc nghiệm 10 câu mỗi chương</h1></div>' +
            '<span class="pill ' + (questions.length === 10 ? 'ok' : 'warn') + '">' + questions.length + '/10 câu</span>' +
          '</div>' +
          '<div class="toolbar" style="margin-top:12px">' +
            '<select id="qbChapterSelect" class="input" style="max-width:420px" aria-label="Chọn chương">' +
              chapters.map(function (ch) {
                var count = (db.quizzes && db.quizzes[ch] || []).length;
                return '<option value="' + esc(ch) + '"' + (ch === chapter ? ' selected' : '') + '>' + esc(ch) + ' (' + count + ' câu)</option>';
              }).join('') +
            '</select>' +
            '<button type="button" class="btn btn-ghost btn-sm" id="qbRestoreBtn"' + (template ? '' : ' disabled') + '>↺ Khôi phục 10 câu mẫu</button>' +
          '</div>' +
          '<p class="small muted" style="margin:0">Câu hỏi sửa ở đây được dùng ngay cho bài kiểm tra chương của sinh viên. Đạt từ 5/10 mới mở khóa chương tiếp theo; kết quả đã đạt vẫn được giữ nguyên.</p>' +
        '</section>' +

        '<section class="card">' +
          '<div class="card-head"><div><div class="kicker">Cấu hình học tập</div><h3>Thời gian đọc & trắc nghiệm</h3></div></div>' +
          '<div class="grid-2">' +
            '<div class="field"><label for="readTargetInput">Số phút đọc mỗi chương</label><input id="readTargetInput" class="input" type="number" min="1" max="120" value="' + readingTarget() + '"></div>' +
            '<div class="field"><label>Trạng thái trắc nghiệm</label><div class="input">' + (quizResultFor(chapters[0]) ? chapters[0] + ' đã đạt' : chapters[0] + ' chưa đạt') + ' · ' + (chapters[1] ? (quizResultFor(chapters[1]) ? chapters[1] + ' đã đạt' : chapters[1] + ' chưa đạt') : '—') + '</div></div>' +
          '</div>' +
          '<div class="btn-row" style="margin-bottom:10px"><button type="button" class="btn btn-primary btn-sm" id="saveReadTargetBtn">Lưu thời gian đọc</button></div>' +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>Chương</th><th>Kết quả trắc nghiệm</th><th style="text-align:right">Quản lý</th></tr></thead><tbody>' +
            chapters.map(function (ch) {
              var result = quizResultFor(ch);
              return '<tr><td>' + esc(ch) + '</td><td>' + (result ? '<span class="pill ok">' + result.score + '/10 · đã khóa làm lại</span>' : '<span class="pill warn">Chưa đạt</span>') + '</td><td style="text-align:right"><button type="button" class="btn btn-ghost btn-sm" data-reset-quiz="' + esc(ch) + '">Đặt lại để làm lại</button></td></tr>';
            }).join('') +
          '</tbody></table></div>' +
        '</section>' +

        '<div class="grid-2">' +
          '<section class="card">' +
            '<div class="card-head"><div><div class="kicker">' + (editing ? 'Sửa câu ' + (editIndex + 1) : 'Thêm câu hỏi mới') + '</div><h2>' + (editing ? 'Cập nhật câu hỏi' : 'Soạn câu hỏi') + '</h2></div>' +
              (editing ? '<button type="button" class="btn btn-ghost btn-sm" id="qbCancelEditBtn">Hủy sửa</button>' : '') +
            '</div>' +
            ((!editing && questions.length >= 10) ? '<div class="alert warn">Chương này đã đủ 10 câu. Xóa bớt một câu nếu muốn thêm câu khác, hoặc sửa trực tiếp câu có sẵn.</div>' : '') +
            '<form id="qbForm">' +
              '<div class="field"><label for="qbQuestion">Nội dung câu hỏi *</label><textarea id="qbQuestion" class="input" rows="3" required placeholder="VD: Lệnh nào dùng để in kết quả ra màn hình?"></textarea></div>' +
              '<div class="grid-2">' +
                ['A', 'B', 'C', 'D'].map(function (letter, i) {
                  return '<div class="field"><label for="qbOpt' + i + '">Đáp án ' + letter + ' *</label><input id="qbOpt' + i + '" class="input" required placeholder="Nhập đáp án ' + letter + '"></div>';
                }).join('') +
              '</div>' +
              '<div class="field"><label for="qbAnswer">Đáp án đúng *</label><select id="qbAnswer" class="input">' +
                ['A', 'B', 'C', 'D'].map(function (letter, i) { return '<option value="' + i + '">' + letter + '</option>'; }).join('') +
              '</select></div>' +
              '<div class="btn-row"><button type="submit" class="btn btn-primary">' + (editing ? 'Lưu cập nhật' : 'Thêm câu hỏi') + '</button><button type="button" class="btn btn-ghost" id="qbResetBtn">Làm mới form</button></div>' +
            '</form>' +
          '</section>' +

          '<section class="card">' +
            '<div class="card-head"><div><div class="kicker">Danh sách câu hỏi</div><h2>' + esc(chapter) + '</h2></div><span class="pill brand">' + questions.length + ' câu</span></div>' +
            (questions.length !== 10 ? '<div class="alert warn">Chương này hiện có ' + questions.length + ' câu, chưa đủ 10 câu. Bài kiểm tra vẫn dùng các câu hiện có, nhưng nên bổ sung đủ 10.</div>' : '') +
            '<div class="stack" style="gap:10px" id="qbList"></div>' +
          '</section>' +
        '</div>' +
      '</div>';

    if (editing) {
      $('#qbQuestion', root).value = editing.q;
      editing.options.forEach(function (opt, i) { $('#qbOpt' + i, root).value = opt; });
      $('#qbAnswer', root).value = String(editing.answer);
    }

    function drawQuestions() {
      $('#qbList', root).innerHTML = questions.map(function (item, idx) {
        return '<div class="qb-item">' +
          '<div class="qb-item-head"><strong>Câu ' + (idx + 1) + '. ' + esc(item.q) + '</strong>' +
            '<div class="btn-row"><button type="button" class="btn btn-ghost btn-sm" data-qb-edit="' + idx + '">Sửa</button><button type="button" class="btn btn-danger btn-sm" data-qb-del="' + idx + '">Xóa</button></div>' +
          '</div>' +
          '<div class="qb-options">' +
            item.options.map(function (opt, oi) {
              return '<span class="qb-option' + (oi === item.answer ? ' is-correct' : '') + '">' + String.fromCharCode(65 + oi) + '. ' + esc(opt) + (oi === item.answer ? ' ✓' : '') + '</span>';
            }).join('') +
          '</div>' +
        '</div>';
      }).join('') || '<p class="muted small">Chương này chưa có câu hỏi nào. Thêm câu đầu tiên ở form bên trái.</p>';

      $$('[data-qb-edit]', root).forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.quizBankEditIndex = Number(btn.getAttribute('data-qb-edit'));
          renderTeacherQuizBank(root);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
      });

      $$('[data-qb-del]', root).forEach(function (btn) {
        btn.addEventListener('click', function () {
          var idx = Number(btn.getAttribute('data-qb-del'));
          var item = questions[idx];
          if (!item) return;
          confirmDialog({
            title: 'Xóa câu hỏi này?',
            message: 'Câu hỏi sẽ bị xóa khỏi bài kiểm tra của chương.',
            danger: true,
            confirmText: 'Xóa câu hỏi',
            rows: [
              ['Chương', chapter],
              ['Câu số', String(idx + 1)],
              ['Nội dung', item.q]
            ]
          }).then(function (ok) {
            if (!ok) return;
            questions.splice(idx, 1);
            db.quizzes[chapter] = questions;
            state.quizBankEditIndex = -1;
            saveDB();
            renderTeacherQuizBank(root);
            toast('Đã xóa câu hỏi. Bài kiểm tra đã cập nhật cho sinh viên.');
          });
        });
      });
    }
    drawQuestions();

    $('#saveReadTargetBtn', root).addEventListener('click', function () {
      var value = Math.max(1, Math.min(120, Number($('#readTargetInput', root).value) || 10));
      confirmDialog({
        title: 'Lưu thời gian đọc mỗi chương?',
        message: 'Áp dụng cho tiến độ đọc chương của toàn bộ sinh viên.',
        confirmText: 'Lưu cấu hình',
        rows: [['Số phút đọc mỗi chương', value + ' phút']]
      }).then(function (ok) {
        if (!ok) return;
        db.chapterSettings = Object.assign({}, db.chapterSettings, { minutesTarget: value });
        saveDB();
        renderTeacherQuizBank(root);
        toast('Đã lưu thời gian đọc mỗi chương: ' + value + ' phút.');
      });
    });

    $$('[data-reset-quiz]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var ch = btn.getAttribute('data-reset-quiz');
        confirmDialog({
          title: 'Mở khóa làm lại trắc nghiệm?',
          message: 'Kết quả đầu tiên của chương sẽ bị xóa để sinh viên làm lại. Chương sau có thể bị khóa lại nếu chưa đạt.',
          danger: true,
          confirmText: 'Đặt lại',
          rows: [['Chương', ch]]
        }).then(function (ok) {
          if (!ok) return;
          if (db.quizResults) delete db.quizResults[ch];
          if (db.quizAttempts) delete db.quizAttempts[ch];
          saveDB();
          renderTeacherQuizBank(root);
          toast('Đã đặt lại trắc nghiệm chương. Sinh viên có thể làm lại.');
        });
      });
    });

    $('#qbChapterSelect', root).addEventListener('change', function (e) {
      state.quizBankChapter = e.target.value;
      state.quizBankEditIndex = -1;
      renderTeacherQuizBank(root);
    });

    $('#qbForm', root).addEventListener('submit', function (e) {
      e.preventDefault();
      var payload = {
        q: $('#qbQuestion', root).value.trim(),
        options: [0, 1, 2, 3].map(function (i) { return $('#qbOpt' + i, root).value.trim(); }),
        answer: Number($('#qbAnswer', root).value)
      };
      if (!payload.q || payload.options.some(function (o) { return !o; })) {
        toast('Vui lòng nhập đầy đủ nội dung câu hỏi và 4 đáp án.');
        return;
      }
      if (!editing && (db.quizzes[chapter] || []).length >= 10) {
        toast('Mỗi chương tối đa 10 câu. Hãy sửa hoặc xóa câu cũ trước khi thêm câu mới.');
        return;
      }
      confirmDialog({
        title: editing ? 'Cập nhật câu hỏi?' : 'Thêm câu hỏi mới?',
        message: 'Thay đổi được áp dụng ngay cho bài kiểm tra chương của sinh viên.',
        confirmText: editing ? 'Lưu cập nhật' : 'Thêm câu hỏi',
        rows: [
          ['Chương', chapter],
          ['Thao tác', editing ? 'Sửa câu ' + (editIndex + 1) : 'Thêm câu mới'],
          ['Nội dung', payload.q],
          ['Đáp án đúng', String.fromCharCode(65 + payload.answer) + '. ' + payload.options[payload.answer]]
        ]
      }).then(function (ok) {
        if (!ok) return;
        db.quizzes = db.quizzes || {};
        db.quizzes[chapter] = db.quizzes[chapter] || [];
        if (editing) {
          db.quizzes[chapter][editIndex] = payload;
        } else {
          db.quizzes[chapter].push(payload);
        }
        state.quizBankEditIndex = -1;
        saveDB();
        renderTeacherQuizBank(root);
        toast(editing ? 'Đã cập nhật câu hỏi.' : 'Đã thêm câu hỏi mới.');
      });
    });

    $('#qbResetBtn', root).addEventListener('click', function () {
      state.quizBankEditIndex = -1;
      renderTeacherQuizBank(root);
    });

    var cancelBtn = $('#qbCancelEditBtn', root);
    if (cancelBtn) cancelBtn.addEventListener('click', function () {
      state.quizBankEditIndex = -1;
      renderTeacherQuizBank(root);
    });

    $('#qbRestoreBtn', root).addEventListener('click', function () {
      if (!template) { toast('Chương này chưa có bộ 10 câu mẫu để khôi phục.'); return; }
      confirmDialog({
        title: 'Khôi phục bộ 10 câu mẫu?',
        message: 'Toàn bộ câu hỏi hiện tại của chương sẽ được thay bằng bộ 10 câu mẫu.',
        danger: true,
        confirmText: 'Khôi phục',
        rows: [
          ['Chương', chapter],
          ['Số câu hiện tại', String(questions.length)],
          ['Số câu sau khôi phục', '10']
        ]
      }).then(function (ok) {
        if (!ok) return;
        db.quizzes[chapter] = JSON.parse(JSON.stringify(template));
        state.quizBankEditIndex = -1;
        saveDB();
        renderTeacherQuizBank(root);
        toast('Đã khôi phục 10 câu mẫu cho chương.');
      });
    });
  }

  function renderTeacherGrading(root) {
    var sub = db.submissions.find(function (s) { return s.id === state.selectedSubmissionId; }) || db.submissions[0];
    root.innerHTML =
      '<div class="grid-2">' +
        '<section class="card">' +
          '<div class="card-head"><div><div class="kicker">Danh sách bài nộp</div><h2>Chấm bài & Cảnh báo Paste</h2></div><span class="pill brand"><span id="gradeCount">' + db.submissions.length + '</span> bài</span></div>' +
          '<div class="toolbar">' +
            '<input id="gradeSearch" class="input search-box" type="search" placeholder="Tìm sinh viên, bài tập..." value="' + esc(state.gradeSearch) + '">' +
            '<select id="gradeStudent" class="input" aria-label="Lọc theo sinh viên">' +
              '<option value="all">Sinh viên: Tất cả</option>' +
              db.submissions.map(function (s) { return s.studentName; }).filter(function (n, i, arr) { return n && arr.indexOf(n) === i; }).map(function (name) {
                return '<option value="' + esc(name) + '"' + (state.gradeStudent === name ? ' selected' : '') + '>' + esc(name) + '</option>';
              }).join('') +
            '</select>' +
            '<select id="gradeAssignment" class="input" aria-label="Lọc theo bài tập">' +
              '<option value="all">Bài tập: Tất cả</option>' +
              db.submissions.map(function (s) { return s.assignmentTitle; }).filter(function (n, i, arr) { return n && arr.indexOf(n) === i; }).map(function (title) {
                return '<option value="' + esc(title) + '"' + (state.gradeAssignment === title ? ' selected' : '') + '>' + esc(title) + '</option>';
              }).join('') +
            '</select>' +
            '<select id="gradeFlag" class="input" aria-label="Lọc theo trạng thái chấm">' +
              '<option value="all"' + (state.gradeFlag === 'all' ? ' selected' : '') + '>Trạng thái: Tất cả</option>' +
              '<option value="paste"' + (state.gradeFlag === 'paste' ? ' selected' : '') + '>Có cảnh báo Paste</option>' +
              '<option value="low"' + (state.gradeFlag === 'low' ? ' selected' : '') + '>Điểm dưới 50</option>' +
              '<option value="perfect"' + (state.gradeFlag === 'perfect' ? ' selected' : '') + '>Điểm 100</option>' +
            '</select>' +
          '</div>' +
          '<div class="stack" style="gap:8px" id="gradeList"></div>' +
        '</section>' +

        '<section class="card">' +
          (sub ? (
            '<div class="card-head"><div><div class="kicker">Chi tiết bài nộp #' + sub.id + '</div><h2>' + esc(sub.studentName) + ' — ' + esc(sub.assignmentTitle) + '</h2></div>' + langBadge(sub.language) + '</div>' +
            '<div class="code-lines" style="margin-bottom:14px">' +
              String(sub.code || '').split('\n').map(function (ln, idx) {
                return '<div class="cl"><span class="ln">' + (idx + 1) + '</span><span class="src">' + (highlight(ln, sub.language) || ' ') + '</span></div>';
              }).join('') +
            '</div>' +
            '<form id="gradeAdjustForm">' +
              '<div class="grid-2">' +
                '<div class="field"><label for="gradeScoreInput">Điều chỉnh điểm (0–100)</label><input id="gradeScoreInput" class="input" type="number" min="0" max="100" value="' + sub.score + '" required></div>' +
                '<div class="field"><label>Kết quả auto-test</label><div class="input">' + sub.passed + '/' + sub.total + ' test đạt</div></div>' +
              '</div>' +
              '<div class="field"><label for="gradeCommentInput">Nhận xét gửi học sinh</label><textarea id="gradeCommentInput" class="input" rows="2" placeholder="Nhập nhận xét code hoặc gợi ý tối ưu..."></textarea></div>' +
              '<button type="submit" class="btn btn-primary">Lưu điểm & Nhận xét</button>' +
            '</form>'
          ) : '<p class="muted">Chưa có bài nộp nào.</p>') +
        '</section>' +
      '</div>';

    function drawSubList() {
      var q = state.gradeSearch.trim().toLowerCase();
      var list = db.submissions.filter(function (s) {
        var okQ = !q || (s.studentName + ' ' + s.assignmentTitle).toLowerCase().indexOf(q) !== -1;
        var okStu = state.gradeStudent === 'all' || s.studentName === state.gradeStudent;
        var okAss = state.gradeAssignment === 'all' || s.assignmentTitle === state.gradeAssignment;
        var okFlag = state.gradeFlag === 'all' ||
          (state.gradeFlag === 'paste' && s.pasteAlert) ||
          (state.gradeFlag === 'low' && Number(s.score) < 50) ||
          (state.gradeFlag === 'perfect' && Number(s.score) === 100);
        return okQ && okStu && okAss && okFlag;
      });
      $('#gradeCount', root).textContent = list.length;
      $('#gradeList', root).innerHTML = list.map(function (s) {
        return '<button type="button" class="outline-item' + (sub && sub.id === s.id ? ' active' : '') + '" data-grade-pick="' + s.id + '">' +
          '<span style="flex:1"><strong>' + esc(s.studentName) + '</strong> · <span class="xs dim">' + esc(s.assignmentTitle) + '</span><br>' +
          (s.pasteAlert ? '<span class="pill bad">⚠️ Cảnh báo Paste lớn</span> ' : '<span class="pill ok">Hợp lệ</span> ') +
          '<span class="xs dim">' + esc(relativeTime(s.createdAt)) + '</span></span>' +
          '<span class="pill ' + (s.score === 100 ? 'ok' : 'warn') + '">' + s.score + 'đ</span>' +
        '</button>';
      }).join('') || '<p class="muted small">Không có bài nộp phù hợp với bộ lọc.</p>';

      $$('[data-grade-pick]', root).forEach(function (b) {
        b.addEventListener('click', function () {
          state.selectedSubmissionId = Number(b.getAttribute('data-grade-pick'));
          renderTeacherGrading(root);
        });
      });
    }
    drawSubList();

    $('#gradeSearch', root).addEventListener('input', function (e) { state.gradeSearch = e.target.value; drawSubList(); });
    $('#gradeStudent', root).addEventListener('change', function (e) { state.gradeStudent = e.target.value; drawSubList(); });
    $('#gradeAssignment', root).addEventListener('change', function (e) { state.gradeAssignment = e.target.value; drawSubList(); });
    $('#gradeFlag', root).addEventListener('change', function (e) { state.gradeFlag = e.target.value; drawSubList(); });

    var form = $('#gradeAdjustForm', root);
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var newScore = Math.max(0, Math.min(100, Number($('#gradeScoreInput', root).value)));
        var comment = $('#gradeCommentInput', root).value.trim();
        confirmDialog({
          title: 'Lưu điểm & nhận xét?',
          confirmText: 'Lưu điểm',
          rows: [
            ['Thao tác', 'Cập nhật điểm bài nộp'],
            ['Sinh viên', sub.studentName],
            ['Bài tập', sub.assignmentTitle],
            ['Điểm mới', newScore + 'đ'],
            ['Nhận xét', comment || '(Không thêm nhận xét)']
          ]
        }).then(function (ok) {
          if (!ok) return;
          sub.score = newScore;
          if (comment) {
            sub.feedback = sub.feedback || [];
            sub.feedback.unshift({ id: Date.now(), teacherName: currentUserForRole().fullName, comment: comment, createdAt: new Date().toISOString() });
          }
          saveDB();
          toast('Đã cập nhật điểm (' + newScore + 'đ) và nhận xét!');
          renderTeacherGrading(root);
        });
      });
    }
  }

  function renderTeacherAnalysis(root) {
    var topics = db.assignments.map(function (a) { return a.topic; }).filter(function (t, i, arr) { return t && arr.indexOf(t) === i; });
    root.innerHTML =
      '<div class="stack">' +
        '<section class="card">' +
          '<div class="kicker">Báo cáo năng lực lớp</div>' +
          '<h1>Phân tích Điểm nghẽn Kiến thức theo Chủ đề</h1>' +
          '<p class="muted small">Xác định các bài tập Python có tỉ lệ sinh viên gặp khó khăn cao nhất để bổ sung ví dụ kịp thời.</p>' +
          '<div class="toolbar" style="margin-top:14px">' +
            '<input id="anSearch" class="input search-box" type="search" placeholder="Tìm bài tập, chủ đề..." value="' + esc(state.analysisSearch) + '">' +
            '<select id="anTopic" class="input" aria-label="Lọc theo chủ đề">' +
              '<option value="all">Chủ đề: Tất cả</option>' +
              topics.map(function (topic) {
                return '<option value="' + esc(topic) + '"' + (state.analysisTopic === topic ? ' selected' : '') + '>' + esc(topic) + '</option>';
              }).join('') +
            '</select>' +
            '<select id="anDiff" class="input" aria-label="Lọc theo độ khó">' +
              '<option value="all">Độ khó: Tất cả</option>' +
              '<option value="Dễ"' + (state.analysisDiff === 'Dễ' ? ' selected' : '') + '>Dễ</option>' +
              '<option value="Trung bình"' + (state.analysisDiff === 'Trung bình' ? ' selected' : '') + '>Trung bình</option>' +
              '<option value="Khó"' + (state.analysisDiff === 'Khó' ? ' selected' : '') + '>Khó</option>' +
            '</select>' +
            '<select id="anSort" class="input" aria-label="Sắp xếp báo cáo">' +
              '<option value="struggle"' + (state.analysisSort === 'struggle' ? ' selected' : '') + '>Sắp xếp: Tỉ lệ sai cao nhất</option>' +
              '<option value="name"' + (state.analysisSort === 'name' ? ' selected' : '') + '>Tên bài A→Z</option>' +
              '<option value="difficulty"' + (state.analysisSort === 'difficulty' ? ' selected' : '') + '>Theo độ khó</option>' +
            '</select>' +
          '</div>' +
          '<div id="anList" class="stack" style="gap:12px"></div>' +
          '<div class="alert warn" style="margin-top:16px">🎯 <strong>Gợi ý điều chỉnh:</strong> Phần xử lý danh sách trùng lặp (<code>second_max</code>) và kiểm tra số nguyên tố có tỉ lệ sai cao nhất — nên bổ sung thêm ví dụ minh họa trạng thái biến trong bài giảng.</div>' +
        '</section>' +
      '</div>';

    function drawAnalysis() {
      var q = state.analysisSearch.trim().toLowerCase();
      var sorted = db.assignments.filter(function (a) {
        var okQ = !q || (a.title + ' ' + a.topic).toLowerCase().indexOf(q) !== -1;
        var okT = state.analysisTopic === 'all' || a.topic === state.analysisTopic;
        var okD = state.analysisDiff === 'all' || a.difficulty === state.analysisDiff;
        return okQ && okT && okD;
      }).sort(function (a, b) {
        if (state.analysisSort === 'name') return String(a.title).localeCompare(String(b.title), 'vi');
        if (state.analysisSort === 'difficulty') return ['Dễ', 'Trung bình', 'Khó'].indexOf(a.difficulty) - ['Dễ', 'Trung bình', 'Khó'].indexOf(b.difficulty);
        return (b.struggleRate || 0) - (a.struggleRate || 0);
      });
      $('#anList', root).innerHTML = sorted.map(function (a) {
        var rate = a.struggleRate || 25;
        var cls = rate > 50 ? 'bad' : rate > 30 ? 'warn' : 'ok';
        return '<div class="diff-item">' +
          '<div class="diff-btn">' +
            '<div><strong>' + esc(a.title) + '</strong><div class="xs dim">' + esc(a.topic) + ' · ' + esc(a.difficulty) + ' · ' + (a.isPublic ? 'Công khai' : 'Riêng tư') + '</div></div>' +
            '<div style="display:flex;align-items:center;gap:10px;min-width:190px">' +
              '<div class="progress-track" style="flex:1"><span class="' + cls + '" style="width:' + rate + '%"></span></div>' +
              '<strong class="small">' + rate + '% sai</strong>' +
            '</div>' +
          '</div>' +
        '</div>';
      }).join('') || '<p class="muted small">Không có bài tập phù hợp với bộ lọc.</p>';
    }
    drawAnalysis();
    $('#anSearch', root).addEventListener('input', function (e) { state.analysisSearch = e.target.value; drawAnalysis(); });
    $('#anTopic', root).addEventListener('change', function (e) { state.analysisTopic = e.target.value; drawAnalysis(); });
    $('#anDiff', root).addEventListener('change', function (e) { state.analysisDiff = e.target.value; drawAnalysis(); });
    $('#anSort', root).addEventListener('change', function (e) { state.analysisSort = e.target.value; drawAnalysis(); });
  }

  /* ---------------- ADMIN (3 screens) ---------------- */
  function renderAdminDashboard(root) {
    var pendingTeachers = db.users.filter(function (u) { return u.role === 'teacher' && u.status === 'pending'; });
    root.innerHTML =
      '<div class="stack">' +
        '<div class="grid-4">' +
          '<div class="card stat-card"><div class="stat-icon">👤</div><div><div class="stat-value">' + db.users.length + '</div><div class="stat-label">Người dùng</div></div></div>' +
          '<div class="card stat-card"><div class="stat-icon">⏳</div><div><div class="stat-value">' + pendingTeachers.length + '</div><div class="stat-label">GV chờ duyệt</div></div></div>' +
          '<div class="card stat-card"><div class="stat-icon">🐍</div><div><div class="stat-value">' + db.assignments.length + '</div><div class="stat-label">Bài tập hệ thống</div></div></div>' +
          '<div class="card stat-card"><div class="stat-icon">🛡</div><div><div class="stat-value">OK</div><div class="stat-label">CSRF & DB Lock</div></div></div>' +
        '</div>' +

        '<section class="card">' +
          '<div class="card-head"><div><div class="kicker">Tài khoản & Phân quyền</div><h2>Giảng viên chờ duyệt (' + pendingTeachers.length + ')</h2></div></div>' +
          (pendingTeachers.length
            ? '<div class="stack" style="gap:8px">' + pendingTeachers.map(function (u) {
                return '<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border:1px solid var(--line);border-radius:10px">' +
                  '<div><strong>' + esc(u.fullName) + '</strong> <span class="xs dim">· ' + esc(u.email) + '</span></div>' +
                  '<div class="btn-row"><button type="button" class="btn btn-primary btn-sm" data-app-gv="' + esc(u.id) + '">Duyệt GV</button><button type="button" class="btn btn-ghost btn-sm" data-rej-gv="' + esc(u.id) + '">Từ chối</button></div>' +
                '</div>';
              }).join('') + '</div>'
            : '<p class="small muted">Không có tài khoản giảng viên nào đang chờ duyệt.</p>') +
        '</section>' +

        '<div class="grid-2">' +
          '<section class="card">' +
            '<div class="kicker">Admin CMS</div>' +
            '<h2 style="margin-bottom:12px">Tùy chỉnh Trang chủ không cần code</h2>' +
            '<div class="field"><label for="cmsBadge">Nhãn banner</label><input id="cmsBadge" class="input" value="' + esc(db.siteConfig.badge) + '"></div>' +
            '<div class="field"><label for="cmsTitle">Tiêu đề chính</label><input id="cmsTitle" class="input" value="' + esc(db.siteConfig.heroTitle) + '"></div>' +
            '<div class="field"><label for="cmsSub">Mô tả phụ</label><textarea id="cmsSub" class="input" rows="2">' + esc(db.siteConfig.heroSubtitle) + '</textarea></div>' +
            '<div class="field"><label for="cmsAnn">Thông báo toàn hệ thống</label><input id="cmsAnn" class="input" value="' + esc(db.siteConfig.announcement) + '"></div>' +
            '<div class="btn-row"><button type="button" class="btn btn-primary" id="saveCmsBtn">Lưu thay đổi</button><button type="button" class="btn btn-ghost" id="resetCmsBtn">Khôi phục mặc định</button></div>' +
          '</section>' +

          '<section class="card">' +
            '<div class="kicker">Xem trước trực tiếp</div>' +
            '<h2 style="margin-bottom:12px">Trang chủ Codeskill</h2>' +
            '<div class="browser-frame">' +
              '<div class="browser-bar"><span></span><span></span><span></span><i>codeskill.edu.vn</i></div>' +
              '<div id="cmsPreview" style="padding:18px;background:#f8fafc"></div>' +
            '</div>' +
          '</section>' +
        '</div>' +
      '</div>';

    function drawPreview() {
      $('#cmsPreview', root).innerHTML =
        '<div style="padding:14px;border-radius:10px;background:linear-gradient(135deg,#eff6ff,#ffffff);border:1px solid var(--brand-border)">' +
          '<span class="pill brand" style="margin-bottom:6px">' + esc(db.siteConfig.badge) + '</span>' +
          '<h3 style="margin:0 0 6px">' + esc(db.siteConfig.heroTitle) + '</h3>' +
          '<p class="xs muted" style="margin:0 0 10px">' + esc(db.siteConfig.heroSubtitle) + '</p>' +
          '<span class="btn btn-primary btn-sm">Học Python ngay →</span>' +
        '</div>' +
        '<div class="xs" style="margin-top:10px;padding:8px 10px;border-radius:8px;background:#eff6ff;color:#1e3a8a">' + esc(db.siteConfig.announcement) + '</div>';
    }
    drawPreview();

    [['cmsBadge', 'badge'], ['cmsTitle', 'heroTitle'], ['cmsSub', 'heroSubtitle'], ['cmsAnn', 'announcement']].forEach(function (pair) {
      $('#' + pair[0], root).addEventListener('input', function (e) {
        db.siteConfig[pair[1]] = e.target.value;
        drawPreview();
      });
    });

    $('#saveCmsBtn', root).addEventListener('click', function () {
      confirmDialog({
        title: 'Lưu thay đổi trang chủ?',
        confirmText: 'Lưu thay đổi',
        rows: [
          ['Thao tác', 'Cập nhật nội dung trang chủ'],
          ['Tiêu đề', db.siteConfig.heroTitle],
          ['Thông báo', db.siteConfig.announcement]
        ]
      }).then(function (ok) {
        if (!ok) return;
        saveDB();
        toast('Đã lưu cấu hình trang chủ!');
      });
    });
    $('#resetCmsBtn', root).addEventListener('click', function () {
      confirmDialog({
        title: 'Khôi phục trang chủ mặc định?',
        message: 'Toàn bộ nội dung trang chủ đã chỉnh sẽ bị thay bằng bản mặc định.',
        danger: true,
        confirmText: 'Khôi phục mặc định',
        rows: [['Thao tác', 'Khôi phục trang chủ mặc định']]
      }).then(function (ok) {
        if (!ok) return;
        db.siteConfig = JSON.parse(JSON.stringify(DEFAULT_DB.siteConfig));
        saveDB();
        renderAdminDashboard(root);
        toast('Đã khôi phục trang chủ mặc định.');
      });
    });

    $$('[data-app-gv]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var u = db.users.find(function (x) { return x.id === b.getAttribute('data-app-gv'); });
        if (!u) return;
        confirmDialog({
          title: 'Duyệt giảng viên?',
          confirmText: 'Duyệt tài khoản',
          rows: [['Thao tác', 'Duyệt giảng viên'], ['Họ tên', u.fullName], ['Email', u.email]]
        }).then(function (ok) {
          if (!ok) return;
          u.status = 'active';
          saveDB();
          toast('Đã duyệt giảng viên!');
          renderAdminDashboard(root);
        });
      });
    });
    $$('[data-rej-gv]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var u = db.users.find(function (x) { return x.id === b.getAttribute('data-rej-gv'); });
        if (!u) return;
        confirmDialog({
          title: 'Từ chối giảng viên?',
          message: 'Tài khoản sẽ được chuyển về vai trò sinh viên.',
          danger: true,
          confirmText: 'Từ chối',
          rows: [['Thao tác', 'Từ chối giảng viên'], ['Họ tên', u.fullName], ['Email', u.email]]
        }).then(function (ok) {
          if (!ok) return;
          u.role = 'student';
          u.status = 'active';
          saveDB();
          toast('Đã chuyển về sinh viên.');
          renderAdminDashboard(root);
        });
      });
    });
  }

  function renderAdminUsers(root) {
    root.innerHTML =
      '<div class="stack">' +
        '<section class="card">' +
          '<div class="kicker">Quản trị viên · C/R/U/D</div>' +
          '<h1>Quản lý Người dùng & Phân quyền</h1>' +
          '<form id="addUserForm" class="grid-4" style="margin-top:12px;align-items:end">' +
            '<div class="field" style="margin:0"><label>Họ tên *</label><input id="auName" class="input" required placeholder="Nguyễn Văn B"></div>' +
            '<div class="field" style="margin:0"><label>Email *</label><input id="auEmail" class="input" type="email" required placeholder="b@sv.edu.vn"></div>' +
            '<div class="field" style="margin:0"><label>Vai trò</label><select id="auRole" class="input"><option value="student">Sinh viên</option><option value="teacher">Giảng viên</option><option value="admin">Quản trị viên</option></select></div>' +
            '<button type="submit" class="btn btn-primary">+ Thêm tài khoản</button>' +
          '</form>' +
        '</section>' +

        '<section class="card">' +
          '<div class="toolbar">' +
            '<input id="auSearch" class="input search-box" type="search" placeholder="Tìm theo họ tên hoặc email...">' +
          '</div>' +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>Họ tên</th><th>Email</th><th>Vai trò</th><th>Trạng thái</th><th style="text-align:right">Thao tác</th></tr></thead><tbody id="auTableBody"></tbody></table></div>' +
        '</section>' +
      '</div>';

    var q = '';
    function drawUsers() {
      var list = db.users.filter(function (u) {
        return !q || (u.fullName + ' ' + u.email).toLowerCase().indexOf(q) !== -1;
      });
      $('#auTableBody', root).innerHTML = list.map(function (u) {
        return '<tr>' +
          '<td><strong>' + esc(u.fullName) + '</strong></td>' +
          '<td class="small muted">' + esc(u.email) + '</td>' +
          '<td><select class="input" style="padding:5px 8px;width:auto" data-u-role="' + esc(u.id) + '">' +
            '<option value="student"' + (u.role === 'student' ? ' selected' : '') + '>Sinh viên</option>' +
            '<option value="teacher"' + (u.role === 'teacher' ? ' selected' : '') + '>Giảng viên</option>' +
            '<option value="admin"' + (u.role === 'admin' ? ' selected' : '') + '>Quản trị viên</option>' +
          '</select></td>' +
          '<td><select class="input" style="padding:5px 8px;width:auto" data-u-status="' + esc(u.id) + '">' +
            '<option value="active"' + (u.status === 'active' ? ' selected' : '') + '>Hoạt động</option>' +
            '<option value="pending"' + (u.status === 'pending' ? ' selected' : '') + '>Chờ duyệt</option>' +
            '<option value="locked"' + (u.status === 'locked' ? ' selected' : '') + '>Đã khóa</option>' +
          '</select></td>' +
          '<td style="text-align:right"><button type="button" class="btn btn-danger btn-sm" data-u-del="' + esc(u.id) + '">Xóa</button></td>' +
        '</tr>';
      }).join('');

      $$('[data-u-role]', root).forEach(function (sel) {
        sel.addEventListener('change', function () {
          var u = db.users.find(function (x) { return x.id === sel.getAttribute('data-u-role'); });
          if (!u) return;
          var nextRole = sel.value;
          var oldRole = u.role;
          var roleLabels = { student: 'Sinh viên', teacher: 'Giảng viên', admin: 'Quản trị viên' };
          confirmDialog({
            title: 'Đổi vai trò người dùng?',
            message: 'Quyền truy cập của tài khoản sẽ thay đổi ngay sau khi xác nhận.',
            confirmText: 'Đổi vai trò',
            rows: [
              ['Thao tác', 'Cập nhật vai trò'],
              ['Người dùng', u.fullName],
              ['Vai trò cũ', roleLabels[oldRole] || oldRole],
              ['Vai trò mới', roleLabels[nextRole] || nextRole]
            ]
          }).then(function (ok) {
            if (!ok) { sel.value = oldRole; return; }
            u.role = nextRole;
            saveDB();
            toast('Đã cập nhật vai trò.');
          });
        });
      });
      $$('[data-u-status]', root).forEach(function (sel) {
        sel.addEventListener('change', function () {
          var u = db.users.find(function (x) { return x.id === sel.getAttribute('data-u-status'); });
          if (!u) return;
          var nextStatus = sel.value;
          var oldStatus = u.status;
          var statusLabels = { active: 'Hoạt động', pending: 'Chờ duyệt', locked: 'Đã khóa' };
          confirmDialog({
            title: 'Đổi trạng thái tài khoản?',
            message: 'Trạng thái quyết định tài khoản có thể đăng nhập và sử dụng hệ thống hay không.',
            confirmText: 'Cập nhật trạng thái',
            rows: [
              ['Thao tác', 'Cập nhật trạng thái'],
              ['Người dùng', u.fullName],
              ['Trạng thái cũ', statusLabels[oldStatus] || oldStatus],
              ['Trạng thái mới', statusLabels[nextStatus] || nextStatus]
            ]
          }).then(function (ok) {
            if (!ok) { sel.value = oldStatus; return; }
            u.status = nextStatus;
            saveDB();
            toast('Đã cập nhật trạng thái.');
          });
        });
      });
      $$('[data-u-del]', root).forEach(function (b) {
        b.addEventListener('click', function () {
          var id = b.getAttribute('data-u-del');
          var u = db.users.find(function (x) { return x.id === id; });
          if (!u) return;
          confirmDialog({
            title: 'Xóa người dùng này?',
            message: 'Tài khoản sẽ bị xóa khỏi hệ thống và không thể hoàn tác.',
            danger: true,
            confirmText: 'Xóa người dùng',
            rows: [
              ['Thao tác', 'Xóa người dùng'],
              ['Họ tên', u.fullName],
              ['Email', u.email],
              ['Vai trò', u.role]
            ]
          }).then(function (ok) {
            if (!ok) return;
            cascadeDeleteUser(u);
            saveDB();
            toast('Đã xóa người dùng và dữ liệu bài nộp liên quan.');
            drawUsers();
          });
        });
      });
    }
    drawUsers();

    $('#auSearch', root).addEventListener('input', function (e) { q = e.target.value.trim().toLowerCase(); drawUsers(); });
    $('#addUserForm', root).addEventListener('submit', function (e) {
      e.preventDefault();
      var form = e.target;
      var newUser = {
        id: 'u-' + Date.now().toString(36),
        fullName: $('#auName', root).value.trim(),
        email: $('#auEmail', root).value.trim().toLowerCase(),
        role: $('#auRole', root).value,
        status: 'active',
        progress: 0,
        lastActive: 'Mới tạo'
      };
      var roleLabels = { student: 'Sinh viên', teacher: 'Giảng viên', admin: 'Quản trị viên' };
      confirmDialog({
        title: 'Thêm tài khoản mới?',
        message: 'Tài khoản sẽ được tạo và kích hoạt ngay sau khi xác nhận.',
        confirmText: 'Thêm tài khoản',
        rows: [
          ['Thao tác', 'Thêm tài khoản'],
          ['Họ tên', newUser.fullName],
          ['Email', newUser.email],
          ['Vai trò', roleLabels[newUser.role] || newUser.role]
        ]
      }).then(function (ok) {
        if (!ok) return;
        db.users.unshift(newUser);
        saveDB();
        form.reset();
        toast('Đã tạo tài khoản mới.');
        drawUsers();
      });
    });
  }

  function renderAdminConfig(root) {
    var cfg = db.systemConfig;
    var eventStatus = eventThemeStatus();
    var savedEvent = state.eventTheme && EVENT_THEME_KEYS.indexOf(state.eventTheme.key) !== -1
      ? state.eventTheme
      : { key: 'christmas', start: '', end: '' };
    var ev = savedEvent;
    var today = new Date();
    var evStart = ev.start || toDateInputValue(today);
    var evEnd = ev.end || toDateInputValue(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 6));
    root.innerHTML =
      '<div class="stack" style="max-width:780px">' +
        '<section class="card">' +
          '<div class="kicker">Quản trị viên · C/R/U</div>' +
          '<h1>Cấu hình Hệ thống Python (Chủ đề, Độ khó)</h1>' +
          '<form id="sysConfigForm" style="margin-top:14px">' +
            '<div class="grid-2">' +
              '<div class="field"><label for="cfgPyTimeout">Giới hạn timeout chấm Python (ms)</label><input id="cfgPyTimeout" class="input" type="number" min="200" max="5000" value="' + cfg.pythonTimeoutMs + '"></div>' +
              '<div class="field"><label for="cfgDiffs">Danh sách mức độ khó (phân cách bằng dấu phẩy)</label><input id="cfgDiffs" class="input" value="' + esc(cfg.difficulties.join(', ')) + '"></div>' +
            '</div>' +
            '<div class="field"><label for="cfgTopics">Danh sách chủ đề lập trình (mỗi dòng 1 chủ đề)</label><textarea id="cfgTopics" class="input" rows="5">' + esc(cfg.topics.join('\n')) + '</textarea></div>' +
            '<label class="btn-row small" style="margin-bottom:14px"><input type="checkbox" id="cfgGuest"' + (cfg.allowGuestPreview ? ' checked' : '') + '> Cho phép Khách xem bài tập công khai</label>' +
            '<button type="submit" class="btn btn-primary">Lưu cấu hình hệ thống</button>' +
          '</form>' +
        '</section>' +

        '<section class="card">' +
          '<div class="kicker">Giao diện khung ngoài</div>' +
          '<h2>Chủ đề cơ bản & chủ đề theo sự kiện</h2>' +
          '<p class="small muted">Chủ đề cơ bản dùng quanh năm. Chủ đề sự kiện tự kích hoạt trong khoảng ngày đã đặt, hết thời gian tự trở về chủ đề cơ bản. Mỗi gói có ảnh trang trí và màu viền nền ngoài riêng.</p>' +

          '<h3 style="margin:16px 0 8px">Chủ đề cơ bản</h3>' +
          '<div class="field"><label for="adminThemeSel">Gói chủ đề cơ bản</label><select id="adminThemeSel" class="input">' + themeOptionsHtml(state.adminTheme) + '</select></div>' +
          '<div class="btn-row"><button type="button" class="btn btn-primary" id="applyAdminThemeBtn">Lưu chủ đề cơ bản</button><span class="small muted" id="adminThemeCurrent">Đang hiển thị: ' + esc(THEME_PACKS[activeEventTheme() || state.adminTheme].label) + '</span></div>' +
          '<div class="theme-preview" data-preview-theme="' + esc(activeEventTheme() || state.adminTheme) + '"><strong>Xem trước khung ngoài</strong><span class="small">Thanh điều hướng, nền, viền và footer đổi màu theo gói chủ đề.</span></div>' +

          '<h3 style="margin:20px 0 8px">Chủ đề theo sự kiện</h3>' +
          '<div class="grid-2">' +
            '<div class="field"><label for="eventThemeSel">Sự kiện</label><select id="eventThemeSel" class="input">' + themeOptionsHtml(ev.key, EVENT_THEME_KEYS) + '</select></div>' +
            '<div class="field"><label for="eventDuration">Mốc thời gian nhanh</label><select id="eventDuration" class="input">' +
              '<option value="">-- Tùy chỉnh ngày --</option>' +
              '<option value="1">1 ngày</option>' +
              '<option value="3">3 ngày</option>' +
              '<option value="7">7 ngày</option>' +
              '<option value="30">1 tháng</option>' +
            '</select></div>' +
          '</div>' +
          '<div class="grid-2">' +
            '<div class="field"><label for="eventStart">Ngày bắt đầu</label><input id="eventStart" class="input" type="date" value="' + esc(evStart) + '"></div>' +
            '<div class="field"><label for="eventEnd">Ngày kết thúc</label><input id="eventEnd" class="input" type="date" value="' + esc(evEnd) + '"></div>' +
          '</div>' +
          '<div class="btn-row"><button type="button" class="btn btn-primary" id="saveEventBtn">Lưu lịch sự kiện</button><button type="button" class="btn btn-ghost" id="clearEventBtn">Tắt chủ đề sự kiện</button></div>' +
          '<div id="eventStatus" class="alert ' + eventStatus.cls + '" style="margin-top:10px">' + esc(eventStatus.text) + '</div>' +
          '<p class="xs dim" style="margin:8px 0 0">Có thể chọn nhanh 1, 3, 7 ngày hoặc 1 tháng, hoặc chọn “Tùy chỉnh ngày” và tự nhập ngày bắt đầu/kết thúc. Sự kiện tạm hỗ trợ: Giáng sinh, Tết, Trung thu, Quốc khánh, Ngày Nhà giáo 20/11.</p>' +
        '</section>' +
      '</div>';

    $('#sysConfigForm', root).addEventListener('submit', function (e) {
      e.preventDefault();
      cfg.primaryLanguage = 'python';
      cfg.allowedLanguages = ['python'];
      cfg.pythonTimeoutMs = Number($('#cfgPyTimeout', root).value) || 1000;
      cfg.difficulties = $('#cfgDiffs', root).value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      cfg.topics = $('#cfgTopics', root).value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
      cfg.allowGuestPreview = $('#cfgGuest', root).checked;
      saveDB();
      toast('Đã lưu cấu hình hệ thống!');
    });

    $('#applyAdminThemeBtn', root).addEventListener('click', function () {
      state.adminTheme = $('#adminThemeSel', root).value;
      saveLS('codeskill_admin_theme', state.adminTheme);
      applyThemes();
      var effective = activeEventTheme() || state.adminTheme;
      var preview = $('.theme-preview', root);
      if (preview) preview.setAttribute('data-preview-theme', effective);
      var current = $('#adminThemeCurrent', root);
      if (current) current.textContent = 'Đang hiển thị: ' + THEME_PACKS[effective].label;
      toast('Đã lưu chủ đề cơ bản ' + THEME_PACKS[state.adminTheme].label + '.');
    });

    $('#eventDuration', root).addEventListener('change', function (e) {
      var days = Number(e.target.value);
      if (!days) return;
      var start = parseDateOnly($('#eventStart', root).value) || new Date();
      var end = new Date(start);
      if (days === 30) {
        end.setMonth(end.getMonth() + 1);
        end.setDate(end.getDate() - 1);
      } else {
        end.setDate(end.getDate() + days - 1);
      }
      $('#eventStart', root).value = toDateInputValue(start);
      $('#eventEnd', root).value = toDateInputValue(end);
    });

    $('#saveEventBtn', root).addEventListener('click', function () {
      var key = $('#eventThemeSel', root).value;
      var start = $('#eventStart', root).value;
      var end = $('#eventEnd', root).value;
      if (!start || !end) { toast('Chọn đủ ngày bắt đầu và ngày kết thúc.'); return; }
      if (end < start) { toast('Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.'); return; }
      confirmDialog({
        title: 'Lưu lịch chủ đề sự kiện?',
        message: 'Giao diện khung ngoài sẽ tự dùng gói sự kiện trong khoảng thời gian đã chọn.',
        confirmText: 'Lưu lịch',
        rows: [
          ['Thao tác', 'Cấu hình chủ đề sự kiện'],
          ['Sự kiện', THEME_PACKS[key].label],
          ['Bắt đầu', start],
          ['Kết thúc', end]
        ]
      }).then(function (ok) {
        if (!ok) return;
        state.eventTheme = { key: key, start: start, end: end };
        saveLS('codeskill_event_theme', state.eventTheme);
        applyThemes();
        renderAdminConfig(root);
        toast('Đã lưu lịch ' + THEME_PACKS[key].label + '.');
      });
    });

    $('#clearEventBtn', root).addEventListener('click', function () {
      if (!state.eventTheme) { toast('Chưa có chủ đề sự kiện nào được cấu hình.'); return; }
      confirmDialog({
        title: 'Tắt chủ đề sự kiện?',
        message: 'Khung ngoài sẽ quay về chủ đề cơ bản ngay lập tức.',
        danger: true,
        confirmText: 'Tắt sự kiện',
        rows: [['Thao tác', 'Tắt chủ đề sự kiện'], ['Chủ đề cơ bản', THEME_PACKS[state.adminTheme].label]]
      }).then(function (ok) {
        if (!ok) return;
        state.eventTheme = null;
        saveLS('codeskill_event_theme', null);
        applyThemes();
        renderAdminConfig(root);
        toast('Đã tắt chủ đề sự kiện.');
      });
    });
  }

  /* ---------------- INVENTORY PAGES (Profile, Settings, Notifications, Auth stubs, 403, 404) ---------------- */
  function renderProfile(root) {
    var user = currentUserForRole();
    var isStudent = user.role === 'student';
    var isTeacher = user.role === 'teacher';
    var isAdmin = user.role === 'admin';
    var students = db.users.filter(function (u) { return u.role === 'student'; });
    var managedClasses = [];
    students.forEach(function (s) {
      if (s.majorClass && managedClasses.indexOf(s.majorClass) === -1) managedClasses.push(s.majorClass);
    });
    var statusLabel = user.status === 'active' ? 'Đang hoạt động' : user.status === 'pending' ? 'Chờ duyệt' : 'Đang theo học';

    function infoRow(label, value) {
      return '<div class="profile-info-row"><span>' + esc(label) + '</span><strong>' + esc(value || '—') + '</strong></div>';
    }

    var infoRows = '';
    if (isStudent) {
      infoRows =
        infoRow('Mã sinh viên', String(user.id || '').toUpperCase()) +
        infoRow('Lớp', user.majorClass) +
        infoRow('Email', user.email) +
        infoRow('Vai trò', 'Sinh viên') +
        infoRow('Chuỗi ngày học', (user.streak || 0) + ' ngày') +
        infoRow('Trạng thái', statusLabel);
    } else if (isTeacher) {
      infoRows =
        infoRow('Mã giảng viên', String(user.id || '').toUpperCase()) +
        infoRow('Bộ môn', user.department) +
        infoRow('Email', user.email) +
        infoRow('Vai trò', 'Giảng viên') +
        infoRow('Lớp phụ trách', managedClasses.length ? managedClasses.join(', ') : 'Chưa phân công') +
        infoRow('Sinh viên quản lý', students.length + ' sinh viên') +
        infoRow('Trạng thái', statusLabel);
    } else {
      infoRows =
        infoRow('Mã tài khoản', String(user.id || '').toUpperCase()) +
        infoRow('Email', user.email) +
        infoRow('Vai trò', isAdmin ? 'Quản trị viên' : 'Khách') +
        infoRow('Trạng thái', statusLabel);
    }

    root.innerHTML =
      '<div class="stack" style="max-width:860px;margin:0 auto">' +
        '<section class="card profile-hero">' +
          '<div class="profile-avatar-wrap">' +
            '<div class="profile-avatar" id="profileAvatar">' +
              (user.avatar
                ? '<img src="' + esc(user.avatar) + '" alt="Ảnh đại diện của ' + esc(user.fullName) + '">'
                : '<span>' + esc(initials(user.fullName)) + '</span>') +
            '</div>' +
            '<label class="btn btn-ghost btn-sm profile-avatar-btn" for="profileAvatarInput">📷 Đổi ảnh</label>' +
            '<input type="file" id="profileAvatarInput" accept="image/*" hidden>' +
            (user.avatar ? '<button type="button" class="profile-avatar-remove" id="profileAvatarRemove">Xóa ảnh</button>' : '') +
            '<div class="xs dim" style="margin-top:4px">JPG, PNG · tự thu nhỏ về 256×256</div>' +
          '</div>' +
          '<div style="flex:1;min-width:220px">' +
            '<div class="kicker">Hồ sơ cá nhân</div>' +
            '<h1 style="margin:2px 0 6px">' + esc(user.fullName) + '</h1>' +
            '<div class="small muted">' + esc(user.email) + '</div>' +
            '<div class="btn-row" style="margin-top:10px">' +
              '<span class="pill brand">' + esc(ROLE_LABELS[user.role] || 'Người dùng') + '</span>' +
              (isStudent && user.majorClass ? '<span class="pill ok">Lớp ' + esc(user.majorClass) + '</span>' : '') +
              (isTeacher && user.department ? '<span class="pill">' + esc(user.department) + '</span>' : '') +
              '<span class="pill">' + esc(statusLabel) + '</span>' +
            '</div>' +
          '</div>' +
          '<a class="btn btn-ghost btn-sm" href="settings.html">Cài đặt tài khoản</a>' +
        '</section>' +

        '<section class="card">' +
          '<div class="card-head"><div><div class="kicker">Thông tin tài khoản</div><h2>Chi tiết</h2></div></div>' +
          '<div class="profile-info-grid">' + infoRows + '</div>' +
        '</section>' +

        '<section class="card">' +
          '<h2 style="margin-bottom:10px">Sổ tay Ghi chú (đồng bộ notes.md)</h2>' +
          '<textarea id="profNotes" class="input mono" rows="7">' + esc(db.notes) + '</textarea>' +
        '</section>' +
      '</div>';

    $('#profNotes', root).addEventListener('input', function (e) { db.notes = e.target.value; saveDB(); });

    var fileInput = $('#profileAvatarInput', root);
    var removeBtn = $('#profileAvatarRemove', root);
    if (fileInput) {
      fileInput.addEventListener('change', function () {
        var file = fileInput.files && fileInput.files[0];
        if (!file) return;
        if (!/^image\//.test(file.type)) {
          toast('Vui lòng chọn file ảnh (JPG, PNG...).');
          fileInput.value = '';
          return;
        }
        if (file.size > 5 * 1024 * 1024) {
          toast('Ảnh quá lớn. Vui lòng chọn ảnh dưới 5MB.');
          fileInput.value = '';
          return;
        }
        var reader = new FileReader();
        reader.onload = function () {
          var img = new Image();
          img.onload = function () {
            var size = 256;
            var canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            var ctx = canvas.getContext('2d');
            var side = Math.min(img.width, img.height);
            ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
            saveAvatar(canvas.toDataURL('image/jpeg', 0.85));
          };
          img.onerror = function () { toast('Không đọc được ảnh này. Vui lòng chọn ảnh khác.'); };
          img.src = reader.result;
        };
        reader.onerror = function () { toast('Không đọc được file ảnh.'); };
        reader.readAsDataURL(file);
      });
    }
    if (removeBtn) {
      removeBtn.addEventListener('click', function () {
        saveAvatar('');
      });
    }

    function saveAvatar(dataUrl) {
      db.users = db.users.map(function (u) {
        return u.id === user.id ? Object.assign({}, u, { avatar: dataUrl }) : u;
      });
      var stored = db.users.find(function (u) { return u.id === user.id; });
      if (!stored) db.users.push(Object.assign({}, user, { avatar: dataUrl }));
      saveDB();
      toast(dataUrl ? 'Đã cập nhật ảnh đại diện.' : 'Đã xóa ảnh đại diện.');
      renderPage();
    }
  }

  function renderSettings(root) {
    root.innerHTML =
      '<section class="card" style="max-width:680px;margin:0 auto">' +
        '<div class="kicker">Tài khoản & Giao diện</div>' +
        '<h1>Cài đặt Hệ thống Cá nhân</h1>' +
        '<form id="settingsForm" style="margin-top:14px">' +
          '<div class="field"><label for="setTheme">Giao diện IDE mặc định</label><select id="setTheme" class="input"><option value="dark"' + (state.ideTheme === 'dark' ? ' selected' : '') + '>VS Code Dark+</option><option value="monokai"' + (state.ideTheme === 'monokai' ? ' selected' : '') + '>Monokai Pro</option><option value="light"' + (state.ideTheme === 'light' ? ' selected' : '') + '>Light Modern</option></select></div>' +
          '<div class="field"><label for="setFont">Cỡ chữ Code (px)</label><input id="setFont" class="input" type="number" min="11" max="18" value="' + state.settings.fontSize + '"></div>' +
          '<label class="btn-row small" style="margin-bottom:10px"><input type="checkbox" id="setAuto"' + (state.settings.autoSave ? ' checked' : '') + '> Tự động lưu code vào trình duyệt</label>' +
          '<label class="btn-row small" style="margin-bottom:16px"><input type="checkbox" id="setRemind"' + (state.settings.remindDeadline ? ' checked' : '') + '> Nhận thông báo nhắc hạn nộp bài</label>' +
          '<button type="submit" class="btn btn-primary">Lưu cài đặt</button>' +
        '</form>' +
      '</section>';

    $('#settingsForm', root).addEventListener('submit', function (e) {
      e.preventDefault();
      state.ideTheme = $('#setTheme', root).value;
      saveLS('codeskill_ide_theme', state.ideTheme);
      state.settings = {
        fontSize: Number($('#setFont', root).value) || 13,
        tabSize: 4,
        autoSave: $('#setAuto', root).checked,
        remindDeadline: $('#setRemind', root).checked
      };
      saveLS('codeskill_settings', state.settings);
      toast('Đã lưu cài đặt cá nhân!');
    });
  }

  function renderNotifications(root) {
    root.innerHTML =
      '<section class="card" style="max-width:760px;margin:0 auto">' +
        '<div class="card-head"><div><div class="kicker">Trung tâm thông báo</div><h1>Thông báo của bạn</h1></div><button type="button" class="btn btn-ghost btn-sm" id="markAllReadBtn">Đánh dấu đã đọc tất cả</button></div>' +
        '<div class="stack" style="gap:10px">' +
          db.notifications.map(function (n) {
            return '<div style="padding:12px;border-radius:10px;border:1px solid var(--line);background:' + (n.unread ? 'var(--brand-soft)' : 'var(--card-2)') + '">' +
              '<div style="display:flex;justify-content:space-between;gap:8px"><strong>' + esc(n.title) + '</strong><span class="xs dim">' + esc(n.time) + '</span></div>' +
              '<p class="small muted" style="margin:4px 0 0">' + esc(n.detail) + '</p>' +
            '</div>';
          }).join('') +
        '</div>' +
      '</section>';
    $('#markAllReadBtn', root).addEventListener('click', function () {
      db.notifications.forEach(function (n) { n.unread = false; });
      saveDB();
      toast('Đã đánh dấu tất cả thông báo là đã đọc.');
      renderPage();
    });
  }

  function renderAuthStub(root, kind) {
    var titles = {
      login: 'Đăng nhập (Tạm ẩn ở chế độ Demo)',
      register: 'Đăng ký tài khoản (Tạm ẩn ở chế độ Demo)',
      forgot: 'Quên mật khẩu (Tạm ẩn ở chế độ Demo)'
    };
    root.innerHTML =
      '<section class="card" style="max-width:480px;margin:32px auto">' +
        '<span class="pill warn" style="margin-bottom:10px">Demo Mode · Bỏ đăng nhập tạm thời</span>' +
        '<h1>' + esc(titles[kind] || titles.login) + '</h1>' +
        '<p class="small muted">Theo yêu cầu bản demo, chức năng xác thực đăng nhập/đăng ký đang tạm bỏ qua để bạn trải nghiệm ngay tất cả giao diện Khách, Sinh viên, Giảng viên và Quản trị viên. API backend vẫn giữ nguyên kiểm tra phân quyền & CSRF token.</p>' +
        '<div class="btn-row" style="margin-top:16px">' +
          '<a class="btn btn-primary" href="index.html">Vào ngay Trang chủ LMS →</a>' +
          '<a class="btn btn-ghost" href="student-code-editor.html">Mở IDE Python</a>' +
        '</div>' +
      '</section>';
  }

  function renderErrorPage(root, code) {
    var is403 = code === '403';
    root.innerHTML =
      '<section class="card error-card">' +
        '<div class="error-code">' + code + '</div>' +
        '<h1>' + (is403 ? 'Không có quyền truy cập' : 'Không tìm thấy trang') + '</h1>' +
        '<p class="muted">' + (is403
          ? 'Tài khoản hoặc vai trò hiện tại không có quyền thực hiện thao tác này. API máy chủ sẽ từ chối các yêu cầu vượt quyền.'
          : 'Đường dẫn bạn truy cập không tồn tại hoặc đã được di chuyển.') + '</p>' +
        '<div class="btn-row" style="justify-content:center;margin-top:18px">' +
          '<a class="btn btn-primary" href="index.html">Về Trang chủ</a>' +
          '<a class="btn btn-ghost" href="student-problem-list.html">Xem danh sách bài tập</a>' +
        '</div>' +
      '</section>';
  }

  /* =========================================================
     6. Router & Khởi tạo
     ========================================================= */
  var RENDERERS = {
    home: renderHome,
    'visitor-overview': renderVisitorOverview,
    'visitor-statements': renderVisitorStatements,
    'visitor-feedback': renderVisitorFeedback,
    'student-dashboard': renderStudentDashboard,
    'student-today': renderStudentToday,
    'student-learning-path': renderStudentLearningPath,
    'student-game': renderStudentGame,
    'student-quiz': renderStudentQuiz,
    'student-attendance': renderStudentAttendance,
    'student-problems': renderStudentProblems,
    'student-editor': renderStudentEditor,
    'student-results': renderStudentResults,
    'student-explain': renderStudentExplain,
    'teacher-dashboard': renderTeacherDashboard,
    'teacher-attendance': renderTeacherAttendance,
    'teacher-analysis': renderTeacherDashboard,
    'teacher-problems': renderTeacherProblems,
    'teacher-tests': renderTeacherTestCases,
    'teacher-quiz-bank': renderTeacherQuizBank,
    'teacher-grading': renderTeacherGrading,
    'teacher-analysis': renderTeacherAnalysis,
    'admin-dashboard': renderAdminDashboard,
    'admin-users': renderAdminUsers,
    'admin-config': renderAdminConfig,
    profile: renderProfile,
    settings: renderSettings,
    notifications: renderNotifications,
    login: function (r) { renderAuthStub(r, 'login'); },
    register: function (r) { renderAuthStub(r, 'register'); },
    'forgot-password': function (r) { renderAuthStub(r, 'forgot'); },
    '403': function (r) { renderErrorPage(r, '403'); },
    '404': function (r) { renderErrorPage(r, '404'); },
    help: renderHelp
  };

  // Giảng viên xem giao diện của đúng sinh viên mình quản lý.
  function exitStudentPreview() {
    state.previewStudentId = '';
    saveLS('codeskill_preview_student', '');
    state.role = 'teacher';
    saveLS('codeskill_demo_role', 'teacher');
    window.location.href = 'teacher-dashboard.html';
  }

  function mountStudentPreviewBanner(root, pageId) {
    if (!state.previewStudentId || pageId.indexOf('student-') !== 0) return;
    var student = db.users.find(function (u) { return u.id === state.previewStudentId && u.role === 'student'; });
    if (!student) return;
    var banner = document.createElement('div');
    banner.className = 'preview-banner';
    banner.innerHTML =
      '<div class="preview-banner-copy">' +
        '<span class="preview-banner-icon">👁</span>' +
        '<div><strong>Chế độ xem giao diện sinh viên</strong>' +
        '<div class="xs">' + esc(student.fullName) + ' · ' + esc(student.majorClass || 'Chưa xếp lớp') + ' · ' + esc(student.email) + '</div></div>' +
      '</div>' +
      '<div class="btn-row">' +
        '<a class="btn btn-ghost btn-sm" href="teacher-dashboard.html" id="previewBackBtn">← Về bảng điều khiển GV</a>' +
        '<button type="button" class="btn btn-dark btn-sm" id="exitPreviewBtn">Thoát chế độ xem</button>' +
      '</div>';
    root.insertBefore(banner, root.firstChild);
    $('#exitPreviewBtn', banner).addEventListener('click', exitStudentPreview);
    $('#previewBackBtn', banner).addEventListener('click', function () {
      state.previewStudentId = '';
      saveLS('codeskill_preview_student', '');
      state.role = 'teacher';
      saveLS('codeskill_demo_role', 'teacher');
    });
  }

  function renderPage() {
    var pageId = document.body.getAttribute('data-page') || 'home';
    renderChrome(pageId);
    applyThemes();
    var root = $('#app-root');
    if (!root) return;
    var fn = RENDERERS[pageId] || RENDERERS.home;
    fn(root);
    mountStudentPreviewBanner(root, pageId);
  }

  window.addEventListener('DOMContentLoaded', function () {
    ensureCsrfToken();
    renderPage();
    // Tự kiểm tra lịch sự kiện mỗi phút để bật/tắt chủ đề đúng hạn.
    setInterval(applyThemes, 60 * 1000);
  });
})();
