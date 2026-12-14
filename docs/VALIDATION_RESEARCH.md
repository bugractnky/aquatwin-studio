# Donanım öncesi araştırma doğrulaması

Tarih: 2026-12-13. Başlangıç: güncel `origin/main` ile eşit `c28f95e23c8067c4dd66ea5f490155162b89b3bc`; dal: `feat/pre-hardware-research`.

Kapsam: mevcut React/Vite/Three.js ve FastAPI/PostgreSQL içinde bilimsel model karşılaştırması, koşullu GP belirsizliği, model uyuşmazlığı adayları, örnekleme önerileri, gözlenen UTC dönemlerinden 2D/3D tarihsel inceleme. Ölçüm v1 ve eski IDW uç noktası korunur. NumPy bağımlılığı kilitlenir.

Bu belge geliştirme sırasında hazırlanmıştır. Çalıştırılan test komutları ve gerçek sonuçlar teslimden önce aşağıya kaydedilir; belgenin varlığı başarı kanıtı değildir.

## Doğrulama sonucu

Windows üzerinde Node 22.19.0, Python 3.12.14, NumPy 2.5.5, Docker PostgreSQL 16 ve sistem Chrome kullanıldı. Geliştirme DB'sinden ayrı `aquatwin_test_unit` ve `aquatwin_test_browser` kullanıldı.

- Frontend: `npm test` ile **21 test geçti**; üretim derlemesi başarılı. Three.js bağımlılığı için mevcut 500 kB chunk uyarısı sürüyor.
- Backend: **80 test birlikte geçti** (24.01 s). Sonradan eklenen sayısal hata sınıflandırma regresyonu ayrıca **1 test geçti**; böylece mevcut 81 backend testi doğrulandı. Mevcut Starlette/httpx deprecation uyarısı sürüyor.
- Tarayıcı: **8 Playwright senaryosu geçti** (ilk koşu 41.5 s; Windows süreç ağacı cleanup düzeltmesi sonrası son koşu 40.4 s). Yeni senaryo gerçek API/PostgreSQL ile IDW/GP karşılaştırması, UTC dönem değişimi, ayrı model SD görünümü, 3D canvas, JSON indirme, 390 px taşma ve pageerror kontrolünü kapsıyor. Masaüstü/3D/mobil ekran görüntüleri ayrıca görsel olarak incelendi. Windows'ta `npm.cmd` altındaki Vite'ı yalnız ebeveyn PID ile sonlandırmanın yetersiz olduğu gözlendi; doğrulama artık kendisinin başlattığı canlı ebeveynin süreç ağacını kapatıyor. Son koşudan sonra test API/Vite portlarının kapandığı ayrıca kontrol edildi.
- İlk `scripts/verify.py` koşusunda unit/build/backend aşamaları geçti; Windows varsayılan E2E portuna bind işlemi `WinError 10013` ile engellendi. Boş olduğu doğrulanan API `8081`, frontend `5187` portlarında `scripts/verify.py --e2e-only` ile yalnız tarayıcı aşaması çalıştırıldı. Geçen testler bu hata nedeniyle gereksiz tekrarlanmadı. Seçenek normal verify akışını değiştirmez ve atlanan aşamaları başarılı diye raporlamaz.
- `pip check`, Python sözdizimi derlemesi ve üretim derlemesi başarılı. Hiçbir GitHub CI koşusu bu yerel sonuçlardan başarılı kabul edilmedi.
- Güncelleme öncesi üç sentetik kayıt içeren yerel DB'nin `pg_dump` arşivi ve SHA-256 manifesti oluşturuldu; arşiv `pg_restore --list` ile okundu. Ayrıca yeni UUID isimli ayrı `aquatwin_test_restore_*` veritabanına tam geri yükleme yapıldı; aynı üç sentetik kayıt sayıldı ve yalnız bu geçici veritabanı kaldırıldı. Bu, belirtilen yedeğin yerel geri yükleme provasının kanıtıdır; düzenli/off-site yedekleme kurulmuş değildir.

Model testleri kapalı form GP ortalama/varyansı, çakışan konumlar, eğitim-dışı normalizasyon sızıntısı, koşullu varyans azaltımı, aynı fiziksel istasyonu bütün derinlik/zamanlarıyla dışarıda bırakma, kaynak/kalite/koordinat süzme, açık kökenli WGS84 dönüşümü ve kısmi takvim aralığının dışına taşmayan replay'i kapsar. Tüm sayısal sonuçlar model varsayımlarına koşulludur.

## Kurulu uygulamada son kontrol

Doğrulanan kaynaklar yerel kurulu uygulamaya aktarıldı. 12 `simulated` aylık görev ve toplam 180 sentetik ölçüm oluşturuldu; aynı gönderici yeniden çalıştırıldığında 12 görev/180 ölçüm `existing` döndü, yeni kayıt oluşmadı. UTC aylık özet 12 dönem/180 kabul edilmiş gözlem gösterdi. Ocak DO örneğinde 15 gözlemden 105 sorgu noktası, 5 öneri ve 1 açıkça model uyuşmazlığı adayı üretildi; IDW ve GP metrikleri gerçek hesaplamadan geldi. Önceden bulunan üç kurulum kontrol kaydı korundu. Normal uygulamanın 8000/5173 portlarında açık kaldığı, test 8081/5187 ve eski test 5177 portlarının kapalı olduğu doğrulandı.

## Açık kalan işler

- Gerçek sensör edinimi, fiziksel kalibrasyon, stabilizasyon ve cihaz/saha bağlantısının ölçülmesi.
- Gerçek gölet kıyısı/batimetrisi ve GNSS doğruluk değerlendirmesi.
- Gerçek verilerle model/hiperparametre seçimi, belirsizlik kalibrasyonu, anomali adaylarının çevresel doğrulaması ve önerilerin saha uygulanabilirliği.
- PostGIS/TimescaleDB kurulumu, internet kullanıcı/cihaz yönetimi ve HTTPS işletimi.
- Düzenli yedekleme takvimi, ayrı depolama ve tam geri yükleme tatbikatı. `scripts/backup.py` yerel Compose veritabanının arşivini ve SHA-256 manifestini üretip `pg_restore --list` ile okunabilirliğini denetler; volume kalıcılığı veya yalnız arşiv listesi tam kurtarma kanıtı değildir.
- Gerçek günlük/haftalık/mevsimlik/yıllık izleme verileri, kalibrasyon drift'i, gecikme, eksiksizlik ve uzun dönem dayanıklılık ölçümleri. Sentetik yıl verisi bunların yerine geçmez.
