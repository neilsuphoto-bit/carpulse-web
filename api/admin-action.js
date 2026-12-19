<!DOCTYPE html>
<html lang="zh-TW" class="dark">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>THECARFOLIO — Admin Command Center</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;700&family=Space+Grotesk:wght@400;500;600;700&family=Syne:wght@600;700;800&display=swap" rel="stylesheet">
<script src="https://cdn.tailwindcss.com"></script>
<script>
tailwind.config = {
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        display: ['Syne', 'Noto Sans TC', 'sans-serif'],
        hud: ['Space Grotesk', 'Noto Sans TC', 'sans-serif'],
        sans: ['Noto Sans TC', 'Space Grotesk', 'system-ui', 'sans-serif']
      }
    }
  }
}
</script>
<style>
  :root {
    --glass-bg: linear-gradient(135deg, rgba(255, 255, 255, 0.10) 0%, rgba(255, 255, 255, 0.03) 55%, rgba(255, 255, 255, 0.07) 100%);
    --glass-dark: linear-gradient(135deg, rgba(16, 18, 24, 0.82) 0%, rgba(8, 10, 14, 0.72) 100%);
  }
  html, body {
    background-color: #050608;
    color: #f5f7fa;
    -webkit-font-smoothing: antialiased;
  }
  .no-scrollbar::-webkit-scrollbar { display: none; }
  .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
  .liquid-glass {
    background: var(--glass-bg);
    backdrop-filter: blur(26px) saturate(165%);
    -webkit-backdrop-filter: blur(26px) saturate(165%);
    border: 1px solid rgba(255, 255, 255, 0.14);
    box-shadow: inset 0 1px 0 0 rgba(255, 255, 255, 0.2), 0 20px 50px -18px rgba(0, 0, 0, 0.85);
  }
  .liquid-glass-dark {
    background: var(--glass-dark);
    backdrop-filter: blur(28px) saturate(150%);
    -webkit-backdrop-filter: blur(28px) saturate(150%);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: inset 0 1px 0 0 rgba(255, 255, 255, 0.14), 0 20px 50px -18px rgba(0, 0, 0, 0.9);
  }
  .liquid-pill {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.12);
    transition: all 0.2s ease;
  }
  .liquid-pill:hover {
    background: rgba(255, 255, 255, 0.13);
    border-color: rgba(255, 255, 255, 0.25);
  }
  .nav-btn.active {
    background: #ffffff;
    color: #050608;
    font-weight: 700;
  }
</style>
</head>
<body class="min-h-screen bg-[#050608] text-[#f5f7fa] font-sans selection:bg-white selection:text-black">

<!-- 伺服器端金鑰驗證閘門 -->
<div id="auth-gate" class="fixed inset-0 z-50 bg-[#050608] flex items-center justify-center p-4">
  <div class="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.08),transparent_55%)] pointer-events-none"></div>
  <div class="relative z-10 w-full max-w-sm liquid-glass-dark rounded-3xl p-7 text-center">
    <div class="w-12 h-12 rounded-full bg-white text-black font-display font-extrabold text-lg flex items-center justify-center mx-auto mb-4 shadow-xl">C</div>
    <p class="text-[10px] font-hud tracking-[0.26em] text-white/45 uppercase mb-1">THECARFOLIO COMMAND</p>
    <h1 class="text-xl font-bold text-white mb-1.5">管理總控台驗證</h1>
    <p class="text-xs text-white/50 mb-6">請輸入 Vercel 設定的 <span class="font-hud text-white/75">ADMIN_MASTER_KEY</span></p>

    <form id="login-form" class="space-y-3.5 text-left">
      <input type="password" id="auth-token" autocomplete="current-password" required placeholder="輸入管理員金鑰" class="w-full bg-white/[0.05] border border-white/15 rounded-2xl px-4 py-3 text-center text-white font-hud tracking-widest text-sm focus:outline-none focus:border-white/50 transition">
      <button type="submit" id="login-btn" class="w-full bg-white hover:bg-white/90 text-black font-bold text-xs tracking-wider py-3.5 rounded-2xl transition cursor-pointer">
        解鎖進入總控台
      </button>
    </form>
    <p id="login-error" class="hidden text-xs text-red-400 mt-3"></p>
    <a href="/" class="inline-block mt-5 text-[11px] text-white/40 hover:text-white transition">← 返回前台首頁</a>
  </div>
</div>

<!-- 主控台介面 -->
<div id="admin-layout" class="hidden min-h-screen flex flex-col lg:flex-row">

  <!-- 桌機左側導覽列 -->
  <aside class="hidden lg:flex lg:w-64 lg:flex-col lg:justify-between border-r border-white/[0.08] bg-[#07080c] p-5 sticky top-0 h-screen flex-shrink-0">
    <div>
      <div class="flex items-center gap-2.5 px-2 pb-6 border-b border-white/[0.08]">
        <span class="w-8 h-8 rounded-full bg-white text-black font-display font-extrabold text-xs flex items-center justify-center">C</span>
        <div>
          <div class="font-display font-bold text-xs tracking-[0.18em] text-white">THECARFOLIO</div>
          <div class="text-[10px] font-hud text-white/40 tracking-widest uppercase">ADMIN CENTER</div>
        </div>
      </div>

      <nav class="mt-5 space-y-1.5">
        <button type="button" onclick="switchTab('overview')" data-tab="overview" class="nav-btn active w-full text-left px-3.5 py-2.5 rounded-xl text-xs text-white/70 hover:text-white flex items-center justify-between cursor-pointer transition">
          <span>總覽與 Z4 戰況</span>
          <span class="text-[10px] font-hud opacity-60">LIVE</span>
        </button>
        <button type="button" onclick="switchTab('fleet')" data-tab="fleet" class="nav-btn w-full text-left px-3.5 py-2.5 rounded-xl text-xs text-white/70 hover:text-white flex items-center justify-between cursor-pointer transition">
          <span>車主與產權救援</span>
          <span id="nav-count-fleet" class="text-[10px] font-hud opacity-70">0</span>
        </button>
        <button type="button" onclick="switchTab('albums')" data-tab="albums" class="nav-btn w-full text-left px-3.5 py-2.5 rounded-xl text-xs text-white/70 hover:text-white flex items-center justify-between cursor-pointer transition">
          <span>最新相簿巡檢</span>
          <span id="nav-count-albums" class="text-[10px] font-hud opacity-70">0</span>
        </button>
        <button type="button" onclick="switchTab('events')" data-tab="events" class="nav-btn w-full text-left px-3.5 py-2.5 rounded-xl text-xs text-white/70 hover:text-white flex items-center justify-between cursor-pointer transition">
          <span>車聚活動管理</span>
          <span id="nav-count-events" class="text-[10px] font-hud opacity-70">0</span>
        </button>
      </nav>
    </div>

    <div class="space-y-2 pt-4 border-t border-white/[0.08]">
      <a href="/" target="_blank" class="w-full liquid-pill rounded-xl py-2.5 px-3 text-xs text-white/75 hover:text-white flex items-center justify-between">
        <span>開啟前台首頁</span>
        <span>↗</span>
      </a>
      <button type="button" onclick="logoutAdmin()" class="w-full bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-300 rounded-xl py-2.5 text-xs font-medium transition cursor-pointer">
        登出並鎖定
      </button>
    </div>
  </aside>

  <!-- 手機頂部導覽列 -->
  <header class="lg:hidden sticky top-0 z-30 bg-[#050608]/85 backdrop-blur-2xl border-b border-white/[0.08] px-4 pt-3 pb-2.5">
    <div class="flex items-center justify-between mb-2.5">
      <div class="flex items-center gap-2">
        <span class="w-7 h-7 rounded-full bg-white text-black font-display font-extrabold text-xs flex items-center justify-center">C</span>
        <span class="font-display font-bold text-xs tracking-[0.16em] text-white">ADMIN</span>
      </div>
      <div class="flex items-center gap-2">
        <button type="button" onclick="loadDashboard(true)" class="liquid-pill rounded-full px-3 py-1 text-[11px] text-white/80 cursor-pointer">重整</button>
        <button type="button" onclick="logoutAdmin()" class="liquid-pill rounded-full px-3 py-1 text-[11px] text-red-300 cursor-pointer">登出</button>
      </div>
    </div>
    <div class="flex gap-1.5 overflow-x-auto no-scrollbar">
      <button type="button" onclick="switchTab('overview')" data-tab="overview" class="nav-btn active px-3 py-1.5 rounded-full text-xs text-white/70 flex-shrink-0 cursor-pointer">總覽</button>
      <button type="button" onclick="switchTab('fleet')" data-tab="fleet" class="nav-btn px-3 py-1.5 rounded-full text-xs text-white/70 flex-shrink-0 cursor-pointer">車主救援</button>
      <button type="button" onclick="switchTab('albums')" data-tab="albums" class="nav-btn px-3 py-1.5 rounded-full text-xs text-white/70 flex-shrink-0 cursor-pointer">相簿巡檢</button>
      <button type="button" onclick="switchTab('events')" data-tab="events" class="nav-btn px-3 py-1.5 rounded-full text-xs text-white/70 flex-shrink-0 cursor-pointer">車聚活動</button>
    </div>
  </header>

  <!-- 右側內容工作區 -->
  <main class="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-8">

    <!-- 頂部工具列（桌機） -->
    <div class="hidden lg:flex items-center justify-between mb-7">
      <div>
        <p id="page-eyebrow" class="text-[10px] font-hud tracking-[0.22em] text-white/40 uppercase">LIVE OVERVIEW</p>
        <h2 id="page-heading" class="text-2xl font-bold text-white tracking-tight mt-0.5">總覽與即時戰況</h2>
      </div>
      <button type="button" onclick="loadDashboard(true)" class="liquid-pill rounded-full px-4 py-2 text-xs text-white/85 hover:text-white flex items-center gap-2 cursor-pointer">
        <svg id="sync-icon" class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path></svg>
        <span>同步最新 S3 資料</span>
      </button>
    </div>

    <!-- ==================== 模組 1：總覽與 Z4 戰況 ==================== -->
    <section id="tab-overview" class="space-y-6">
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div class="liquid-glass-dark rounded-2xl p-4 sm:p-5">
          <p class="text-[10px] font-hud tracking-[0.18em] text-white/45 uppercase">建檔車主總數</p>
          <div id="kpi-profiles" class="text-2xl sm:text-3xl font-hud font-bold text-white mt-2">0</div>
          <p class="text-[11px] text-white/40 mt-1">AWS S3 profiles/</p>
        </div>
        <div class="liquid-glass-dark rounded-2xl p-4 sm:p-5">
          <p class="text-[10px] font-hud tracking-[0.18em] text-white/45 uppercase">首頁精選曝光</p>
          <div id="kpi-home-cars" class="text-2xl sm:text-3xl font-hud font-bold text-white mt-2">0</div>
          <p class="text-[11px] text-white/40 mt-1">cars.json 排序顯示</p>
        </div>
        <div class="liquid-glass-dark rounded-2xl p-4 sm:p-5">
          <p class="text-[10px] font-hud tracking-[0.18em] text-white/45 uppercase">車聚活動場次</p>
          <div id="kpi-events" class="text-2xl sm:text-3xl font-hud font-bold text-white mt-2">0</div>
          <p class="text-[11px] text-white/40 mt-1">events.json 歸檔</p>
        </div>
        <div class="liquid-glass-dark rounded-2xl p-4 sm:p-5">
          <p class="text-[10px] font-hud tracking-[0.18em] text-white/45 uppercase">收錄總照片數</p>
          <div id="kpi-photos" class="text-2xl sm:text-3xl font-hud font-bold text-white mt-2">0</div>
          <p id="kpi-photos-sub" class="text-[11px] text-white/40 mt-1">活動 0 · 車主 0</p>
        </div>
      </div>

      <!-- 2027 Z4 & Z3 大會師即時戰況（直連 /api/z4-meet） -->
      <div class="liquid-glass rounded-3xl p-5 sm:p-6">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
          <div>
            <div class="inline-flex items-center gap-2 text-[10px] font-hud tracking-[0.2em] text-amber-300 uppercase">
              <span class="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span>
              <span>2027 BMW Z4 &amp; Z3 ANNUAL MEET</span>
            </div>
            <h3 class="text-base sm:text-lg font-bold text-white mt-0.5">2027 大會師即時投票與贊助戰況</h3>
          </div>
          <div class="flex items-center gap-2">
            <span id="z4-sync-badge" class="text-[10px] font-hud px-2.5 py-1 rounded-full bg-white/10 text-white/70">讀取中...</span>
            <a href="/z4.html" target="_blank" class="bg-white text-black text-xs font-bold px-3.5 py-1.5 rounded-full">前往投票頁 ↗</a>
          </div>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4">
          <div class="bg-black/40 border border-white/10 rounded-2xl p-3.5">
            <div class="text-[10px] text-white/45">已登記車輛</div>
            <div id="z4-cars" class="text-xl font-hud font-bold text-white mt-1">-</div>
          </div>
          <div class="bg-black/40 border border-white/10 rounded-2xl p-3.5">
            <div class="text-[10px] text-white/45">預計出席人數</div>
            <div id="z4-guests" class="text-xl font-hud font-bold text-white mt-1">-</div>
          </div>
          <div class="bg-black/40 border border-white/10 rounded-2xl p-3.5">
            <div class="text-[10px] text-white/45">推薦場地筆數</div>
            <div id="z4-venues" class="text-xl font-hud font-bold text-white mt-1">-</div>
          </div>
          <div class="bg-black/40 border border-white/10 rounded-2xl p-3.5">
            <div class="text-[10px] text-white/45">贊助累計意向</div>
            <div id="z4-sponsor" class="text-xl font-hud font-bold text-amber-300 mt-1">-</div>
          </div>
        </div>
      </div>

      <!-- 快速操作卡片 -->
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <button type="button" onclick="switchTab('fleet')" class="liquid-glass-dark hover:border-white/25 rounded-2xl p-5 text-left transition cursor-pointer group">
          <p class="text-[10px] font-hud tracking-widest text-white/40 uppercase">RESCUE &amp; ORDER</p>
          <h4 class="text-sm font-bold text-white mt-1 group-hover:translate-x-0.5 transition">處理車主忘記 PIN 碼 →</h4>
          <p class="text-xs text-white/50 mt-1">一鍵重置密碼、置頂精選車或下架假帳號</p>
        </button>
        <button type="button" onclick="switchTab('albums')" class="liquid-glass-dark hover:border-white/25 rounded-2xl p-5 text-left transition cursor-pointer group">
          <p class="text-[10px] font-hud tracking-widest text-white/40 uppercase">POST MODERATION</p>
          <h4 class="text-sm font-bold text-white mt-1 group-hover:translate-x-0.5 transition">巡檢最新車主相簿 →</h4>
          <p class="text-xs text-white/50 mt-1">檢視縮圖，發現垃圾照或廣告立即強制下架</p>
        </button>
        <button type="button" onclick="switchTab('events')" class="liquid-glass-dark hover:border-white/25 rounded-2xl p-5 text-left transition cursor-pointer group">
          <p class="text-[10px] font-hud tracking-widest text-white/40 uppercase">EVENT ARCHIVES</p>
          <h4 class="text-sm font-bold text-white mt-1 group-hover:translate-x-0.5 transition">編輯車聚活動資訊 →</h4>
          <p class="text-xs text-white/50 mt-1">直接改標題、日期、地點、封面與首頁順序</p>
        </button>
      </div>
    </section>

    <!-- ==================== 模組 2：車主與產權救援 ==================== -->
    <section id="tab-fleet" class="hidden space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="flex items-center gap-1.5">
          <button type="button" onclick="setFleetFilter('all')" data-ff="all" class="ff-btn px-3 py-1.5 rounded-full text-xs font-medium bg-white text-black cursor-pointer">全部</button>
          <button type="button" onclick="setFleetFilter('home')" data-ff="home" class="ff-btn px-3 py-1.5 rounded-full text-xs font-medium liquid-pill text-white/75 cursor-pointer">首頁曝光中</button>
          <button type="button" onclick="setFleetFilter('hidden')" data-ff="hidden" class="ff-btn px-3 py-1.5 rounded-full text-xs font-medium liquid-pill text-white/75 cursor-pointer">未上首頁</button>
        </div>
        <input type="text" id="fleet-search" oninput="renderFleet()" placeholder="搜尋車牌 / 車型 / 暱稱..." class="w-full sm:w-64 bg-white/[0.05] border border-white/15 rounded-full px-4 py-2 text-xs text-white placeholder-white/40 focus:outline-none focus:border-white/45">
      </div>

      <div id="fleet-list" class="space-y-3"></div>
    </section>

    <!-- ==================== 模組 3：最新相簿事後巡檢 ==================== -->
    <section id="tab-albums" class="hidden space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p class="text-xs text-white/55">顯示所有車主展間內已上架的相簿，點擊縮圖可放大檢查，異常內容可一鍵強制移除。</p>
        <input type="text" id="album-search" oninput="renderAlbumsFeed()" placeholder="篩選車牌或相簿名稱..." class="w-full sm:w-64 bg-white/[0.05] border border-white/15 rounded-full px-4 py-2 text-xs text-white placeholder-white/40 focus:outline-none focus:border-white/45">
      </div>

      <div id="albums-feed-grid" class="grid grid-cols-1 md:grid-cols-2 gap-4"></div>
    </section>

    <!-- ==================== 模組 4：車聚活動管理 ==================== -->
    <section id="tab-events" class="hidden space-y-4">
      <div class="flex items-center justify-between">
        <p class="text-xs text-white/55">排在最上方的活動會作為首頁北區主視覺主角；可直接微調標題、地點、封面與順序。</p>
      </div>

      <div id="events-admin-list" class="space-y-3.5"></div>
    </section>

  </main>
</div>

<!-- PIN 碼救援彈窗 -->
<div id="pin-modal" class="fixed inset-0 z-50 bg-black/80 backdrop-blur-xl hidden flex items-center justify-center p-4">
  <div class="liquid-glass-dark rounded-3xl max-w-sm w-full p-6 relative">
    <button type="button" onclick="closePinModal()" class="absolute top-4 right-4 w-8 h-8 rounded-full liquid-pill text-white/70 hover:text-white flex items-center justify-center cursor-pointer">×</button>
    <p class="text-[10px] font-hud tracking-[0.2em] text-white/45 uppercase mb-1">OWNER PIN RESCUE</p>
    <h3 class="text-base font-bold text-white">救援管理密碼：<span id="pin-modal-plate" class="font-hud"></span></h3>
    <p class="text-xs text-white/55 mt-1.5 mb-4 leading-relaxed">輸入新的臨時密碼交給真實車主，或直接留空按「清除鎖定」讓車主自行重新設定。</p>

    <input type="text" id="pin-modal-input" placeholder="輸入新 PIN 碼（留空＝解除綁定）" class="w-full bg-white/[0.05] border border-white/15 rounded-xl px-3.5 py-2.5 text-sm font-hud tracking-widest text-white focus:outline-none focus:border-white/50 mb-4">

    <div class="flex gap-2">
      <button type="button" onclick="submitPinRescue(true)" class="flex-1 liquid-pill text-amber-300 hover:text-amber-200 text-xs font-medium py-2.5 rounded-xl cursor-pointer">清除鎖定</button>
      <button type="button" onclick="submitPinRescue(false)" class="flex-1 bg-white hover:bg-white/90 text-black text-xs font-bold py-2.5 rounded-xl cursor-pointer">套用新密碼</button>
    </div>
  </div>
</div>

<!-- 編輯車聚活動彈窗 -->
<div id="event-edit-modal" class="fixed inset-0 z-50 bg-black/80 backdrop-blur-xl hidden flex items-center justify-center p-4 overflow-y-auto">
  <div class="liquid-glass-dark rounded-3xl max-w-lg w-full p-6 relative my-6">
    <button type="button" onclick="closeEventEditModal()" class="absolute top-4 right-4 w-8 h-8 rounded-full liquid-pill text-white/70 hover:text-white flex items-center justify-center cursor-pointer">×</button>
    <p class="text-[10px] font-hud tracking-[0.2em] text-white/45 uppercase mb-1">EDIT EVENT ARCHIVE</p>
    <h3 class="text-lg font-bold text-white mb-4">編輯車聚活動資訊</h3>

    <form id="event-edit-form" class="space-y-3.5">
      <input type="hidden" id="edit-ev-id">
      <div>
        <label class="block text-[11px] text-white/55 mb-1">活動標題 *</label>
        <input type="text" id="edit-ev-title" required class="w-full bg-white/[0.05] border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-white/50">
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label class="block text-[11px] text-white/55 mb-1">活動日期</label>
          <input type="text" id="edit-ev-date" placeholder="例：2026-04-12" class="w-full bg-white/[0.05] border border-white/15 rounded-xl px-3.5 py-2.5 text-sm font-hud text-white focus:outline-none focus:border-white/50">
        </div>
        <div>
          <label class="block text-[11px] text-white/55 mb-1">活動地點</label>
          <input type="text" id="edit-ev-location" placeholder="例：宜蘭 / 佐登妮絲" class="w-full bg-white/[0.05] border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-white/50">
        </div>
      </div>
      <div>
        <label class="block text-[11px] text-white/55 mb-1">封面圖片路徑（相對路徑或完整網址）</label>
        <input type="text" id="edit-ev-cover" class="w-full bg-white/[0.05] border border-white/15 rounded-xl px-3.5 py-2.5 text-xs font-hud text-white focus:outline-none focus:border-white/50">
      </div>
      <div>
        <label class="block text-[11px] text-white/55 mb-1">活動簡介（選填）</label>
        <textarea id="edit-ev-desc" rows="2" class="w-full bg-white/[0.05] border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-white/50"></textarea>
      </div>
      <div class="pt-2 flex justify-end gap-2">
        <button type="button" onclick="closeEventEditModal()" class="liquid-pill px-4 py-2.5 rounded-xl text-xs text-white/75 cursor-pointer">取消</button>
        <button type="submit" id="edit-ev-submit" class="bg-white hover:bg-white/90 text-black font-bold px-5 py-2.5 rounded-xl text-xs cursor-pointer">儲存變更</button>
      </div>
    </form>
  </div>
</div>

<!-- 圖片快速預覽燈箱 -->
<div id="img-preview-modal" onclick="this.classList.add('hidden')" class="fixed inset-0 z-50 bg-black/92 backdrop-blur-xl hidden flex items-center justify-center p-4 cursor-zoom-out">
  <img id="img-preview-src" src="" class="max-h-[88vh] max-w-full object-contain rounded-xl shadow-2xl">
</div>

<!-- Toast 容器 -->
<div id="toast-container" class="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-2 pointer-events-none"></div>

<script>
const S3_DOMAIN = 'https://thecarfolio-images-2026.s3.ap-northeast-1.amazonaws.com';
const SESSION_KEY = 'tcf_admin_master_key';

let adminKey = sessionStorage.getItem(SESSION_KEY) || '';
let dashboardData = { stats: {}, cars: [], profiles: [], albumsFeed: [], events: [] };
let currentFleetFilter = 'all';
let rescueTargetPlate = '';

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveS3Url(path, plate = '') {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) return path;
  const clean = path.replace(/^\/+/, '');
  if (!plate || clean.startsWith(`${plate}/`) || clean.startsWith('events/')) {
    return `${S3_DOMAIN}/${clean}`;
  }
  return `${S3_DOMAIN}/${plate}/${clean}`;
}

async function callAdminApi(action, payload = {}) {
  const res = await fetch('/api/admin-action', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-key': adminKey
    },
    body: JSON.stringify({ action, ...payload })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function showToast(msg, type = 'ok') {
  const box = document.getElementById('toast-container');
  const el = document.createElement('div');
  const tone = type === 'err'
    ? 'border-red-500/40 text-red-200 bg-red-950/80'
    : 'border-white/20 text-white bg-black/80';
  el.className = `backdrop-blur-xl border ${tone} text-xs font-medium px-4 py-2.5 rounded-full shadow-2xl transition-all duration-300 whitespace-nowrap`;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 300);
  }, 2600);
}

function openImagePreview(url) {
  document.getElementById('img-preview-src').src = url;
  document.getElementById('img-preview-modal').classList.remove('hidden');
}

// ========================
// 登入驗證與登出
// ========================
document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = document.getElementById('auth-token');
  const btn = document.getElementById('login-btn');
  const errEl = document.getElementById('login-error');
  const candidate = input.value.trim();
  if (!candidate) return;

  btn.disabled = true;
  btn.textContent = '驗證伺服器金鑰中...';
  errEl.classList.add('hidden');
  adminKey = candidate;

  try {
    await callAdminApi('verify');
    sessionStorage.setItem(SESSION_KEY, adminKey);
    enterAdminApp();
  } catch (err) {
    adminKey = '';
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = '解鎖進入總控台';
  }
});

function logoutAdmin() {
  sessionStorage.removeItem(SESSION_KEY);
  adminKey = '';
  location.reload();
}

async function enterAdminApp() {
  document.getElementById('auth-gate').classList.add('hidden');
  document.getElementById('admin-layout').classList.remove('hidden');
  await loadDashboard(false);
  loadZ4Stats();
}

// 頁面重整自動續接 sessionStorage 金鑰
window.addEventListener('DOMContentLoaded', async () => {
  if (adminKey) {
    try {
      await callAdminApi('verify');
      enterAdminApp();
    } catch {
      sessionStorage.removeItem(SESSION_KEY);
      adminKey = '';
    }
  }
});

// ========================
// 分頁切換
// ========================
const TAB_TITLES = {
  overview: ['LIVE OVERVIEW', '總覽與即時戰況'],
  fleet: ['FLEET & PIN RESCUE', '車主名片與產權救援'],
  albums: ['POST MODERATION', '最新車主相簿巡檢'],
  events: ['EVENT ARCHIVES', '車聚活動管理']
};

function switchTab(tabId) {
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });
  ['overview', 'fleet', 'albums', 'events'].forEach(id => {
    document.getElementById(`tab-${id}`).classList.toggle('hidden', id !== tabId);
  });
  const [eyebrow, heading] = TAB_TITLES[tabId] || TAB_TITLES.overview;
  document.getElementById('page-eyebrow').textContent = eyebrow;
  document.getElementById('page-heading').textContent = heading;
}

// ========================
// 載入真實 S3 儀表板資料
// ========================
async function loadDashboard(notify = false) {
  const icon = document.getElementById('sync-icon');
  if (icon) icon.classList.add('animate-spin');

  try {
    const data = await callAdminApi('dashboard');
    dashboardData = data;

    const s = data.stats || {};
    document.getElementById('kpi-profiles').textContent = s.totalProfiles ?? 0;
    document.getElementById('kpi-home-cars').textContent = s.totalHomeCars ?? 0;
    document.getElementById('kpi-events').textContent = s.totalEvents ?? 0;
    document.getElementById('kpi-photos').textContent = s.totalPhotos ?? 0;
    document.getElementById('kpi-photos-sub').textContent = `活動 ${s.totalEventPhotos ?? 0} · 車主 ${s.totalOwnerPhotos ?? 0}`;

    document.getElementById('nav-count-fleet').textContent = s.totalProfiles ?? 0;
    document.getElementById('nav-count-albums').textContent = (data.albumsFeed || []).length;
    document.getElementById('nav-count-events').textContent = s.totalEvents ?? 0;

    renderFleet();
    renderAlbumsFeed();
    renderEventsList();

    if (notify) showToast('已同步最新雲端資料');
  } catch (err) {
    showToast(`載入失敗：${err.message}`, 'err');
  } finally {
    if (icon) icon.classList.remove('animate-spin');
  }
}

async function loadZ4Stats() {
  const badge = document.getElementById('z4-sync-badge');
  try {
    const res = await fetch(`/api/z4-meet?t=${Date.now()}`);
    if (!res.ok) throw new Error('offline');
    const data = await res.json();

    const votes = Array.isArray(data.votes) ? data.votes : [];
    const venues = Array.isArray(data.venues) ? data.venues : [];
    const sponsors = Array.isArray(data.sponsors) ? data.sponsors : [];

    const totalCars = data.stats?.totalCars ?? votes.length;
    const totalGuests = data.stats?.totalGuests ?? votes.reduce((s, v) => s + (Number(v.guests || v.Guests) || 1), 0);
    const totalSponsor = data.stats?.totalSponsorAmount ?? sponsors.reduce((s, sp) => s + (Number(sp.amount || sp.Amount) || 0), 0);

    document.getElementById('z4-cars').textContent = `${totalCars} 台`;
    document.getElementById('z4-guests').textContent = `${totalGuests} 人`;
    document.getElementById('z4-venues').textContent = `${venues.length} 筆`;
    document.getElementById('z4-sponsor').textContent = `NT$ ${Number(totalSponsor).toLocaleString()}`;
    badge.textContent = 'AIRTABLE LIVE';
    badge.className = 'text-[10px] font-hud px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300';
  } catch {
    badge.textContent = '暫無連線';
  }
}

// ========================
// 模組 2：車主名片與產權救援
// ========================
function setFleetFilter(mode) {
  currentFleetFilter = mode;
  document.querySelectorAll('.ff-btn').forEach(btn => {
    const active = btn.dataset.ff === mode;
    btn.className = active
      ? 'ff-btn px-3 py-1.5 rounded-full text-xs font-medium bg-white text-black cursor-pointer'
      : 'ff-btn px-3 py-1.5 rounded-full text-xs font-medium liquid-pill text-white/75 cursor-pointer';
  });
  renderFleet();
}

function renderFleet() {
  const wrap = document.getElementById('fleet-list');
  const q = (document.getElementById('fleet-search').value || '').trim().toLowerCase();
  const list = (dashboardData.profiles || []).filter(p => {
    if (currentFleetFilter === 'home' && !p.onHome) return false;
    if (currentFleetFilter === 'hidden' && p.onHome) return false;
    if (!q) return true;
    return (
      p.plate.toLowerCase().includes(q) ||
      (p.car_model || '').toLowerCase().includes(q) ||
      (p.owner_name || '').toLowerCase().includes(q) ||
      (p.location || '').toLowerCase().includes(q)
    );
  });

  if (!list.length) {
    wrap.innerHTML = `<div class="liquid-glass-dark rounded-2xl p-10 text-center text-xs text-white/45">沒有符合條件的車主資料</div>`;
    return;
  }

  wrap.innerHTML = list.map(p => {
    const thumb = resolveS3Url(p.bestCover || p.avatar, p.plate) || `https://placehold.co/160x160/0b0d11/ffffff?text=${encodeURIComponent(p.plate)}`;
    const homeTag = p.onHome
      ? `<span class="text-[10px] font-hud bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full">首頁 #${p.homeIndex + 1}</span>`
      : `<span class="text-[10px] font-hud bg-white/[0.06] text-white/45 px-2 py-0.5 rounded-full">未上首頁</span>`;
    const pinTag = p.hasPin
      ? `<span class="text-[10px] font-hud bg-white/[0.08] text-white/75 px-2 py-0.5 rounded-full">已設 PIN</span>`
      : `<span class="text-[10px] font-hud bg-amber-500/15 text-amber-300 px-2 py-0.5 rounded-full">未鎖定</span>`;

    return `
      <div class="liquid-glass-dark rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div class="flex items-center gap-3.5 min-w-0">
          <img src="${escHtml(thumb)}" onclick="openImagePreview('${escHtml(thumb)}')" class="w-14 h-14 rounded-xl object-cover bg-black border border-white/10 flex-shrink-0 cursor-zoom-in" onerror="this.src='https://placehold.co/120x120/0b0d11/ffffff?text=CAR'">
          <div class="min-w-0">
            <div class="flex items-center flex-wrap gap-1.5">
              <span class="font-hud font-bold text-sm tracking-wider text-white">${escHtml(p.plate)}</span>
              ${homeTag}
              ${pinTag}
            </div>
            <div class="text-xs text-white/75 truncate mt-0.5">${escHtml(p.car_model || p.name || '未填寫車型')}</div>
            <div class="text-[11px] text-white/45 truncate mt-0.5">
              ${escHtml([p.owner_name, p.location, p.ig_handle ? '@' + p.ig_handle : '', `${p.albumCount} 相簿 / ${p.photoCount} 張`].filter(Boolean).join(' · '))}
            </div>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-1.5 sm:justify-end flex-shrink-0">
          <button type="button" onclick="pinToHome('${escHtml(p.plate)}')" class="liquid-pill px-3 py-1.5 rounded-xl text-[11px] text-white/85 hover:text-white cursor-pointer">置頂首頁</button>
          ${p.onHome ? `<button type="button" onclick="hideFromHome('${escHtml(p.plate)}')" class="liquid-pill px-3 py-1.5 rounded-xl text-[11px] text-white/65 hover:text-white cursor-pointer">移出首頁</button>` : ''}
          <button type="button" onclick="openPinModal('${escHtml(p.plate)}')" class="liquid-pill px-3 py-1.5 rounded-xl text-[11px] text-amber-300 hover:text-amber-200 cursor-pointer">救援 PIN</button>
          <a href="/?plate=${encodeURIComponent(p.plate)}" target="_blank" class="liquid-pill px-3 py-1.5 rounded-xl text-[11px] text-white/85 hover:text-white">展間 ↗</a>
          <button type="button" onclick="deleteProfile('${escHtml(p.plate)}')" class="bg-red-500/10 hover:bg-red-500/25 border border-red-500/25 px-3 py-1.5 rounded-xl text-[11px] text-red-300 cursor-pointer transition">刪除</button>
        </div>
      </div>
    `;
  }).join('');
}

async function pinToHome(plate) {
  try {
    const res = await callAdminApi('pin_to_home', { plate });
    showToast(res.message);
    await loadDashboard(false);
  } catch (err) {
    showToast(err.message, 'err');
  }
}

async function hideFromHome(plate) {
  try {
    const res = await callAdminApi('hide_from_home', { plate });
    showToast(res.message);
    await loadDashboard(false);
  } catch (err) {
    showToast(err.message, 'err');
  }
}

async function deleteProfile(plate) {
  if (!confirm(`確定要徹底刪除車牌「${plate}」的車籍檔案並從首頁移除嗎？此操作無法復原。`)) return;
  try {
    const res = await callAdminApi('delete_profile', { plate });
    showToast(res.message);
    await loadDashboard(false);
  } catch (err) {
    showToast(err.message, 'err');
  }
}

function openPinModal(plate) {
  rescueTargetPlate = plate;
  document.getElementById('pin-modal-plate').textContent = plate;
  document.getElementById('pin-modal-input').value = '';
  document.getElementById('pin-modal').classList.remove('hidden');
}

function closePinModal() {
  document.getElementById('pin-modal').classList.add('hidden');
}

async function submitPinRescue(clearLock) {
  const newPin = clearLock ? '' : document.getElementById('pin-modal-input').value.trim();
  if (!clearLock && !newPin) {
    showToast('請輸入新的 PIN 碼，或點選「清除鎖定」', 'err');
    return;
  }
  try {
    const res = await callAdminApi('reset_pin', { plate: rescueTargetPlate, newPin });
    closePinModal();
    showToast(res.message);
    await loadDashboard(false);
  } catch (err) {
    showToast(err.message, 'err');
  }
}

// ========================
// 模組 3：最新相簿事後巡檢
// ========================
function renderAlbumsFeed() {
  const grid = document.getElementById('albums-feed-grid');
  const q = (document.getElementById('album-search').value || '').trim().toLowerCase();
  const list = (dashboardData.albumsFeed || []).filter(item => {
    if (!q) return true;
    return (
      item.plate.toLowerCase().includes(q) ||
      (item.title || '').toLowerCase().includes(q) ||
      (item.owner_name || '').toLowerCase().includes(q)
    );
  });

  if (!list.length) {
    grid.innerHTML = `<div class="col-span-full liquid-glass-dark rounded-2xl p-10 text-center text-xs text-white/45">目前沒有車主上傳的相簿</div>`;
    return;
  }

  grid.innerHTML = list.map(item => {
    const thumbs = (item.photos || []).slice(0, 4).map(ph => {
      const url = resolveS3Url(ph, item.plate);
      return `<img src="${escHtml(url)}" loading="lazy" onclick="openImagePreview('${escHtml(url)}')" class="aspect-square w-full object-cover rounded-lg bg-black cursor-zoom-in hover:opacity-90 transition" onerror="this.src='https://placehold.co/200x200/0b0d11/ffffff?text=IMG'">`;
    }).join('');

    return `
      <div class="liquid-glass-dark rounded-2xl p-4 flex flex-col justify-between gap-3">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <a href="/?plate=${encodeURIComponent(item.plate)}" target="_blank" class="font-hud font-bold text-sm text-white hover:underline">${escHtml(item.plate)}</a>
              <span class="text-[10px] font-hud text-white/45">${(item.photos || []).length} 張</span>
            </div>
            <div class="text-xs text-white/80 font-medium truncate mt-0.5">${escHtml(item.title)}</div>
            <div class="text-[11px] text-white/40 truncate">${escHtml([item.car_model, item.owner_name].filter(Boolean).join(' · '))}</div>
          </div>
          <button type="button" onclick="forceDeleteAlbum('${escHtml(item.plate)}', ${item.albumIndex}, '${escHtml(item.title)}')" class="bg-red-500/10 hover:bg-red-500/25 border border-red-500/30 text-red-300 text-[11px] font-medium px-3 py-1.5 rounded-xl flex-shrink-0 cursor-pointer transition">
            強制下架
          </button>
        </div>

        <div class="grid grid-cols-4 gap-1.5">
          ${thumbs || '<div class="col-span-4 py-6 text-center text-[11px] text-white/35">空相簿</div>'}
        </div>
      </div>
    `;
  }).join('');
}

async function forceDeleteAlbum(plate, albumIndex, title) {
  if (!confirm(`確定要強制下架 ${plate} 的相簿「${title}」嗎？`)) return;
  try {
    const res = await callAdminApi('delete_album', { plate, albumIndex });
    showToast(res.message);
    await loadDashboard(false);
  } catch (err) {
    showToast(err.message, 'err');
  }
}

// ========================
// 模組 4：車聚活動管理
// ========================
function renderEventsList() {
  const wrap = document.getElementById('events-admin-list');
  const events = dashboardData.events || [];
  if (!events.length) {
    wrap.innerHTML = `<div class="liquid-glass-dark rounded-2xl p-10 text-center text-xs text-white/45">目前 S3 的 events.json 尚無車聚活動</div>`;
    return;
  }

  wrap.innerHTML = events.map((ev, idx) => {
    const photos = Array.isArray(ev.photos) ? ev.photos : [];
    const linkedPlates = new Set(photos.map(p => (typeof p === 'object' ? p.plate : '')).filter(Boolean)).size;
    const coverUrl = resolveS3Url(ev.cover || (photos[0]?.url || photos[0] || ''));

    return `
      <div class="liquid-glass-dark rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div class="flex items-center gap-4 min-w-0">
          <img src="${escHtml(coverUrl)}" onclick="openImagePreview('${escHtml(coverUrl)}')" class="w-24 sm:w-32 aspect-[16/10] rounded-xl object-cover bg-black border border-white/10 flex-shrink-0 cursor-zoom-in" onerror="this.src='https://placehold.co/320x200/0b0d11/ffffff?text=EVENT'">
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <span class="text-[10px] font-hud bg-white/10 text-white/80 px-2 py-0.5 rounded-full">#${idx + 1}</span>
              <span class="text-[11px] font-hud text-white/50">${escHtml(ev.date || '未填日期')}</span>
            </div>
            <h4 class="text-sm sm:text-base font-bold text-white truncate mt-1">${escHtml(ev.title || '未命名活動')}</h4>
            <p class="text-xs text-white/50 truncate mt-0.5">${escHtml(ev.location || '台灣')} · ${photos.length} 張相片 · ${linkedPlates} 台關聯車牌</p>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-1.5 md:justify-end flex-shrink-0">
          <button type="button" onclick="moveEvent('${escHtml(ev.id)}', -1)" ${idx === 0 ? 'disabled' : ''} class="liquid-pill disabled:opacity-30 px-2.5 py-1.5 rounded-xl text-xs text-white cursor-pointer" title="上移">↑</button>
          <button type="button" onclick="moveEvent('${escHtml(ev.id)}', 1)" ${idx === events.length - 1 ? 'disabled' : ''} class="liquid-pill disabled:opacity-30 px-2.5 py-1.5 rounded-xl text-xs text-white cursor-pointer" title="下移">↓</button>
          <button type="button" onclick="openEventEditModal('${escHtml(ev.id)}')" class="liquid-pill px-3 py-1.5 rounded-xl text-[11px] text-white cursor-pointer">編輯資訊</button>
          <a href="/?event=${encodeURIComponent(ev.id)}" target="_blank" class="liquid-pill px-3 py-1.5 rounded-xl text-[11px] text-white/85">相簿 ↗</a>
          <button type="button" onclick="deleteEvent('${escHtml(ev.id)}', '${escHtml(ev.title || ev.id)}')" class="bg-red-500/10 hover:bg-red-500/25 border border-red-500/25 px-3 py-1.5 rounded-xl text-[11px] text-red-300 cursor-pointer">移除</button>
        </div>
      </div>
    `;
  }).join('');
}

async function moveEvent(eventId, direction) {
  try {
    const res = await callAdminApi('move_event', { eventId, direction });
    showToast(res.message);
    await loadDashboard(false);
  } catch (err) {
    showToast(err.message, 'err');
  }
}

function openEventEditModal(eventId) {
  const ev = (dashboardData.events || []).find(e => e.id === eventId);
  if (!ev) return;
  document.getElementById('edit-ev-id').value = ev.id;
  document.getElementById('edit-ev-title').value = ev.title || '';
  document.getElementById('edit-ev-date').value = ev.date || '';
  document.getElementById('edit-ev-location').value = ev.location || '';
  document.getElementById('edit-ev-cover').value = ev.cover || '';
  document.getElementById('edit-ev-desc').value = ev.description || '';
  document.getElementById('event-edit-modal').classList.remove('hidden');
}

function closeEventEditModal() {
  document.getElementById('event-edit-modal').classList.add('hidden');
}

document.getElementById('event-edit-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('edit-ev-submit');
  btn.disabled = true;
  btn.textContent = '儲存中...';
  try {
    const res = await callAdminApi('update_event', {
      eventId: document.getElementById('edit-ev-id').value,
      title: document.getElementById('edit-ev-title').value,
      date: document.getElementById('edit-ev-date').value,
      location: document.getElementById('edit-ev-location').value,
      cover: document.getElementById('edit-ev-cover').value,
      description: document.getElementById('edit-ev-desc').value
    });
    closeEventEditModal();
    showToast(res.message);
    await loadDashboard(false);
  } catch (err) {
    showToast(err.message, 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = '儲存變更';
  }
});

async function deleteEvent(eventId, title) {
  if (!confirm(`確定要將「${title}」從前台活動列表下架嗎？（S3 裡的原始照片資料夾不會被誤刪）`)) return;
  try {
    const res = await callAdminApi('delete_event', { eventId });
    showToast(res.message);
    await loadDashboard(false);
  } catch (err) {
    showToast(err.message, 'err');
  }
}
</script>
</body>
</html>
