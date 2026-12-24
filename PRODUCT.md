# KDR-12 · Refleks sistemi

## Çalıştırma

Node 22.13+ ile ilk kurulumda `npm ci`, ardından `npm run build` ve `npm run preview`. Geliştirme için `npm run dev`. Kontroller için `npm run typecheck` ve `npm test`.

1. Bilgisayarda http://localhost:4174 aç. Projeksiyona yansıt. F tuşu tam ekranı, ayar simgesi yan paneli açıp kapatır.
2. Telefon ve bilgisayarı aynı güvenilir yerel ağa bağla. Telefon bağla düğmesiyle QR kodunu aç. Telefonla kodu okut. İlk bağlantıda pencere kapanır. Telefondan mod, tur uzunluğu, ses ve parkur temposunu ayarlayabilirsin. Rapor ekranında tekrar başlatabilir veya seçim ekranına dönebilirsin. Oturum kodu sayfa yenilendiğinde değişir.
3. Tur uzunluğu 1–999 veya sınırsız. Karar ve orman modlarında beklemeler de birer adım. Bitir düğmesi tamamlanmış adımları kaydeder. Sıfırla veya R turu kaydetmeden iptal eder.
4. Telefonda büyük düğmeye dokun. Masaüstü denemelerinde boşluk tuşu da çalışır. Orman Parkuru yalnızca telefonla, silahsız kullanım içindir. Kumanda bağlantısı kesilirse parkur durur.

## Ses

Bilgisayarın mikrofonu localhost veya güvenilir HTTPS gerektirir. Kuru tetik menüsünde önce silahsız ses testini seç. Ses ayarından oda seviyesini ölç, test sayacını kontrol et ve ayarı kapat. Onay her turda yenilenir. Sekme gizlendiğinde mikrofon turu iptal edilir.

Mikrofon modunda uygulama efektleri varsayılan olarak kapalı başlar; istenirse sağ üstteki ses düğmesinden açılıp kapatılabilir. Algılayıcı sessizlikten sonra eşik, ortam seviyesi, tepe/RMS oranı ve bekleme süresini denetler. Bir sesin kaynağını tanımaz. Ani dış sesler ve hoparlör efektleri de sayılabilir. Testler yapay ölçüm verisiyle çalışır.

## Modlar

- Çelik Hat — rastgele beş plakadan biri yanar.
- Sıralı Geçiş — beş plaka soldan sağa tekrarlanır.
- Ani Hedef — 1,9 saniyelik açılır plakalar.
- Karar Testi — 1,8 saniye içinde turuncuda tepki, kırmızı çarpıda bekleme.
- Seri Ritim — tek plaka, kısa aralık.
- Orman Parkuru — 2,4 saniyelik sağ ve sol karar işaretleri. B hedefi (vurulacak, daha sık) geldiğinde telefona dokun, A hedefi (vurulmayacak, daha nadir) geldiğinde bekle. İki 3B model gerçekçi orman ışığı, gölgelendirme ve siperden çıkış animasyonlarıyla Three.js üzerinde çizilir. Hız yaklaşık 3, 4 veya 5 km/sa olarak seçilir. Zemin hareketine göre yeniden zamanlanan video, ayarlar açıkken de oynar. Görüntü akışını %50–150 aralığında projeksiyonuna göre ayarla. Koşu bandı ile veri bağlantısı yoktur.
- Uzak Hat — 25, 40, 50, 60 ve 75 m simülasyonu. Görsel boyutlar okunabilirlik için ölçeklenir. Ses gecikmesi, seviyesi ve tizleri sanal mesafeye göre değişir.

- Çift Ritim — A, B ve C çelik levhalarında çift ve tek tepkiler. Her yeni ışık bir adım sayılır.

## Ölçüm

Fiziksel isabet veya yön ölçülmez. Doğru karar, geçerli tepki ya da gerektiğinde beklemedir. Ortalama yalnızca geçerli tepkilerden hesaplanır. Rekor karşılaştırmasında mod, giriş türü, silahsız test durumu ve adım sayısı eşleşir. Tarayıcı alanı elverdiğince son 80 rapor yerel olarak kaydedilir. CSV ve JSON dışa aktarımı vardır.

## Varlıklar

- [Orman çekimi ve efekt lisansları](public/credits.txt). Yerel video public/trail-flow.mp4, kaynak sesi kaldırıldı.
- Ortam ve ön plan ImageGen, orman hedefleri (A/B) özel 3B GLB modelleri, plakalar Three.js. Metal sesleri Freesound, sayaç ve bildirim efektleri Sound kaynaklıdır.


## Görüntü ve ses ayarı

Bilgisayar ve telefon aynı kaydırıcıları kullanır. Efekt seviyesi %0–200 aralığındadır. %100 kaynak kazancı, %125 varsayılandır. Ses çıkışında bir dinamik aralık sıkıştırıcı bulunur. Mikrofon modunda efektler varsayılan olarak kapalı başlar ve sağ üstteki ses düğmesiyle istenirse açılıp kapatılabilir.

5 km/sa seçeneği düzeltilmiş videoyu %100 görüntü ayarında yaklaşık 1,79 kat hızla oynatır. Bu değer bir görsel başlangıç ayarıdır. Kamera kalibrasyonu veya gerçek bant hızı ölçümü yoktur. Görsel alanın algılanan tempoya etkisi için [görüş alanı araştırması](https://www.sciencedirect.com/science/article/pii/S0042698926001707), hata türleri için [Go/No-Go performansının raporlanması](https://pmc.ncbi.nlm.nih.gov/articles/PMC5422529/) incelendi.

Hazır video projeye dahildir. Yeniden üretim için OpenCV, NumPy ve libx264 destekli FFmpeg ile `python3 scripts/measure_flow.py` çalıştırılabilir.
