# Design System: KDR-12 Atış Talim & Karar Platformu

Bu doküman `stitch-skills` (`taste-design` & `design-md`) ve `impeccable` metodolojisiyle hazırlanmış tek kaynak tasarım sistemidir.

## 1. Visual Theme & Atmosphere
- **Use Scene:** Karanlık veya loş odada bilgisayardan duvara yansıtılan (projeksiyon) geniş ekranlı talim poligonu ve aynı ortamda elde/masada duran mobil PWA kumanda.
- **Mood:** Taktiksel disiplin, yüksek okunabilirlik, askeri ölçüm cihazı ciddiyeti. Oyun/neon estetiğinden tamamen uzak; sakin, net, güven veren koyu mat yüzeyler.
- **Density:** 6 / 10 (Saha görünümünde minimum chrome, kontrol ve rapor ekranlarında yüksek taranabilirlik).
- **Variance:** 5 / 10 (Sol/sağ asimetrik kurulum ve saha-odaklı tam ekran düzen).
- **Motion:** 4 / 10 (Sadece ölçülü, net tepkiler; hedef geçişlerinde keskin `transform` ve `opacity`, `prefers-reduced-motion` desteği).

## 2. Color Palette & Roles
Tek ana vurgu rengi (doygunluk < %80), mor/mavi neon ve saf siyah (`#000000`) yasaktır.

- **Range Obsidian (`#0A0D10`)** — Ana arka plan ve projeksiyon çevresi. Duvar yansımasında göz yormaz.
- **Armored Slate (`#12161B`)** — Yükseltilmiş panel, kart, modal ve rapor yüzeyleri.
- **Baffle Charcoal (`#1A2028`)** — Gömülü kontrol kutuları, slider kanalları, tablo başlıkları.
- **Steel Hairline (`#28323E`)** — 1px yapısal kenarlıklar ve ayırıcılar.
- **Chalk White (`#F1F5F9`)** — Ana başlıklar, hedef numaraları, aktif zamanlayıcı değerleri (kontrast > 14:1).
- **Muted Pewter (`#96A2AF`)** — İkincil açıklamalar, etiketler, metadata (kontrast > 6:1).
- **Signal Amber (`#D99B26`)** — **Tek ana vurgu rengi.** Sıradaki aktif hedef vurgusu, birincil aksiyonlar, odak halkaları (focus ring) ve aktif mod göstergeleri.
- **Signal Amber Hover (`#E6AE3F`)** — Hover/aktif dokunma durumu.
- **Range Olive (`#4E9A6F`)** — Güvenli/doğru isabet, "ATEŞ" yeşil komutu, tamamlanan hedefler ve sağlıklı bağlantı göstergesi.
- **Alert Crimson (`#C94A4A`)** — Zorunlu emniyet uyarısı, Dost/Düşman tehdit işareti, kaçan/hatalı tetik ihlalleri.
- **Friendly Cobalt (`#4A7BA7`)** — Sadece Dost/No-Shoot sivil hedef ayrımı (dekoratif kullanım yasak).

## 3. Typography Rules
- **Display & UI:** `Outfit` (Google Fonts, `latin-ext` Türkçe karakter tam destekli: `ç, ğ, ı, İ, ö, ş, ü`). Tight tracking (`-0.02em`), ağırlıkla hiyerarşi. `Inter` ve sistem fontları ana ses olarak kullanılmaz.
- **Measurement & Mono:** `JetBrains Mono` (`tabular-nums`, `latin-ext`). Yalnızca süreler (`0.824 s`), gecikme (`14 ms`), split tabloları, hedef numaraları, oda kodu ve ses dB ölçümleri için kullanılır.
- **Scale:**
  - Saha Kronometre / Par Timer: `clamp(2rem, 5vw, 4rem)`, weight 700, `JetBrains Mono`.
  - Sayfa Başlıkları: `clamp(1.5rem, 2.8vw, 2.25rem)`, weight 600, `Outfit`.
  - Gövde: `0.95rem–1rem`, line-height `1.55`, max `65ch`.
  - Mobil Dokunma Hedefleri: Minimum `48px` (ana tetik butonu ≥ `220px`).

## 4. Component Stylings
- **Buttons:** Düz ve net; dış neon parlama yok. `active` durumunda hafif `translateY(1px)` dokunsal baskı. Birincil aksiyonlar Signal Amber (`#D99B26`) dolgu + `#0A0D10` koyu yazı (kontrast > 8:1).
- **Cards/Panels:** `12px–16px` köşe yarıçapı, tek elevation kuralı (ya `1px solid #28323E` kenarlık ya yumuşak gölge — ikisi birlikte abartılmaz). İç içe kart yığını yasaktır.
- **Forms & Checklists:** Büyük dokunulabilir emniyet onay satırları, etiket üstte/solda, fokus halkası `2px solid #D99B26`.
- **Tables (AAR Split Raporu):** Gerçek semantik `<table>`, `JetBrains Mono` sayısal sütunlar, `border-bottom` ayırıcılar.
- **Empty & Error States:** Gerçek problemi ve çözüm adımını Türkçe olarak doğrudan söyleyen temiz durum blokları.

## 5. Layout Principles
- **Tam Yükseklik:** `min-h-[100dvh]` kullanılır (`h-screen` kullanılmaz; iOS Safari atlamasını önler).
- **İki Rol, Tek Uygulama:**
  - **Projeksiyon / Saha Görünümü:** Üstte kompakt ve gizlenebilir HUD, merkezde kesintisiz 3D Three.js poligon canvası.
  - **Mobil Kumanda (`/remote` / `?role=remote`):** Dikey tek sütun, büyük başparmak bölgesi, `touch-action: manipulation`, sıfır yatay taşma.
- **Responsive Breakpoints:** `375px` (mobil kumanda), `768px` (tablet), `1280px+` (PC / projeksiyon duvarı).

## 6. Motion & Interaction
- `pointerdown` ile sıfır gecikmeli tetik algılama (300ms tıklama gecikmesi yok).
- Sadece `transform`, `opacity` ve `box-shadow` geçişleri (120–220ms `cubic-bezier(0.22, 1, 0.36, 1)`).
- `prefers-reduced-motion: reduce` altında sarsıntı, darbe ve geçiş animasyonları kapatılır.

## 7. Anti-Patterns (Banned)
- Emoji ikon kullanımı (tüm ikonlar `lucide-react` SVG setinden, tek çizgi kalınlığıyla).
- `Inter`, saf `#000000`, mor/pembe/camgöbeği neon parlamalar.
- Gerçek olmayan sahte "99.98% accuracy" veya uydurma istatistikler.
- Tek bir karta hem kalın kenarlık hem geniş renkli halo gölge ekleme.
- Mobil kumandada küçük `<44px` dokunma hedefleri veya yatay kaydırma.
