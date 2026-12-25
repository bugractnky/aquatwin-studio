# AquaTwin yazılım geliştirme kararları

## 2026-11-25 — Ölçüm API temeli

Bu kararları mevcut React/Three.js prototipini ilerletmek için aldım. Donanım henüz teslim edilmedi; sensör modeli ve fiziksel kontrol protokolü varsayılmıyor.

1. React/Vite arayüzünü koruyup Python FastAPI ve PostgreSQL ekliyorum. Aynı repoda `backend/` kullanılacak.
2. Önce kalıcı ölçüm akışını tamamlıyorum: harici örnek üretici → API → PostgreSQL → tablo/3D. MQTT ve fiziksel komutlar bu aşamanın dışında.
3. Demo ve API çalışma alanları ayrı tutulacak. API erişilemezken sessizce demo verisine dönülmeyecek. API ekranındaki 3D gölet şematiktir.
4. Veri sözleşmesi sürümlü; görev ve ölçüm UUID ile tanımlanacak. UTC ölçüm zamanı ve sunucu alım zamanı ayrı. Hedef ve gerçek derinlik ayrı.
5. Sensör parametreleri isteğe bağlı; eksik değer sıfırla doldurulmayacak. Her parametrede birim ve sensör kimliği bulunacak. Genel kalite durumu ve gerekçe korunacak; gerçek sensör eşikleri henüz belirlenmedi.
6. Kaynak `simulated` veya `device`; bir görev iki kaynağı karıştıramayacak. Kimlik tekrar gönderildiğinde aynı içerik tek kayıt; değişik içerik 409 olacak.
7. GNSS ile yerel metre koordinatları ayrı. Şimdilik yalnız `demo-pond-v1` referanslı yerel noktalar mevcut şematik 3D sahneye yerleştirilecek. GNSS-only kayıt tabloya gelir; sahte dönüşüm yapılmaz.
8. API modu izleme içindir: gerçek bot hareketi, vinç durumu veya komut başarısı animasyondan türetilmeyecek.
9. PostgreSQL tek kalıcı kaynak; localStorage yalnız demo/tercihler için. Yazma uçları ortamdan gelen cihaz token'ı ile korunacak; token frontend'e konulmayacak.
10. Şema migration dosyalarıyla izlenecek. Otomatik test ayrı test veritabanında çalışacak. Erişim localhost ile sınırlandırılacak; internet yayını bu aşamada yapılmıyor.

## Uygulama ve doğrulama günlüğü

- Aşama 1: kararlar ve veri sözleşmesi kaydedildi.
- Aşama 2 tamamlandı: FastAPI uçları, PostgreSQL migration, token korumalı yazma, idempotent kayıt ve harici örnek gönderici eklendi. PostgreSQL 16 üzerinde 17 backend testi geçti (doğrulama, kaynak/görev ayrımı, zaman normalizasyonu, tekrar gönderim, kalıcılık). Docker mevcut olmadığı için testler izole yerel PostgreSQL sunucusunda çalıştırıldı; Compose tarifi ayrıca sunuldu.
- Aşama 3 tamamlandı: ayrı API çalışma alanı, görev seçimi, 5 saniyelik iptal edilebilir sorgulama, eksik sensör gösterimi, kayıt ayrıntısı, CSV metaverisi ve mevcut Three.js sahnesinde ölçüm noktaları eklendi. Demo korunuyor; API alanında sahte hareket veya demo fallback yok. 12 frontend birim testi, 2 gerçek API/PostgreSQL tarayıcı senaryosu ve production build geçti. Masaüstü/mobil ekranlar görsel olarak kontrol edildi.

Tamamlanan geliştirmeler ve test sonuçları sonraki commit'lerde bu bölüme yazılacak. Fiziksel sensör doğruluğu ve saha performansı iddia edilmiyor.

## Doğrulama ve kapsam

- Gerçek PostgreSQL 16 ile kalıcılık, yeniden açılan API uygulaması, UTC normalizasyonu, birim/konum doğrulama, kaynak/görev ayrımı, aynı kimlikte aynı/farklı içerik davranışları test edildi.
- Tarayıcıda harici gönderim → API → DB → ortak tablo ve 3D akışı doğrulandı. Kaydı açma, eksik parametre, sayfa yenileme, 503 hata uyarısı, toparlanma, boş görev listesi ve 390 px görünüm test edildi.
- Mevcut IDW `accepted` anahtarı görev kimliğini de içerecek şekilde düzeltildi; farklı görevler aynı istasyon/derinlikte birbirini ezmiyor. API alanında interpolasyon henüz açılmadı.
- PostGIS ilk aşamada eklenmedi: henüz gerçek gölet/GNSS dönüşümü yok. Ham GNSS konumu saklanıyor; şematik yerel referansla karıştırılmıyor.
- Örnek gönderici deterministik fixture gönderir; tam bot/telemetri simülatörü değildir. Donanım adaptörleri, çevrimdışı cihaz kuyruğu, fiziksel komutlar ve kalibrasyon deneyleri sonraki aşamadır.
- Bağımlılıklar kilitlendi. Build, mevcut Three.js parçası için 500 kB uyarısı veriyor; build başarısız değil. Backend testlerinde Starlette/httpx deprecation uyarısı bulunuyor; testler geçiyor.
- Doğrulama PostgreSQL'i sistemdeki mevcut veritabanına dokunmadan ayrı geçici cluster üzerinde çalıştırıldı. Günlük kullanım için `backend/README.md` ile kalıcı PostgreSQL kurulmalıdır. Docker bulunmadığından Compose çalıştırılarak doğrulanmadı.
- İlk teslim geliştirme branch'ine gönderildi; bu teslim sırasında main merge veya internet yayını yapılmadı. Daha sonra PR #1, `1dd1114` ile main'e merge edildi (2026-11-25 uzak Git geçmişinden doğrulandı).

## 2026-11-25 — Ekip ve AI devir rehberi

- Ortak giriş dosyası `AGENTS.md` ve ayrıntılı `docs/AI_HANDOFF.md` eklendi. Claude/Copilot girişleri aynı kaynaklara yönleniyor; ayrı mimari kuralları çoğaltılmıyor.
- Tamamlanan ölçüm temeli ile gelecekteki görev/telemetri/simülatör/kalite/analiz/donanım aşamaları ayrıldı. Önerilen sıradaki iş temiz clone ortamı ve CI doğrulaması; bu dokümantasyon değişikliğinde o işler uygulanmadı.
- Kurulum, dosya sorumlulukları, sözleşme sınırları, test ortamları, Git/commit/push düzeni ve gelecek geliştiricinin belge güncelleme yöntemi kaydedildi.
- Ölçüm sözleşmesindeki GNSS doğruluğu cümlesi gerçek şemayla hizalandı: `accuracy_m` isteğe bağlı; referanslı yerel koordinat alternatifi geçerli; gerçek derinlik zorunlu. Runtime davranışı değiştirilmedi.
- Bu teslim yalnız dokümantasyondur. Kaynak ve belge bağlantı tutarlılığı kontrol edilecek; eski 12/17/2 test sonucu yeni çalıştırılmış gibi sunulmayacak.

## 2026-11-25 — M3 kalıcı görev planlama

- Kullanıcı, ortam/CI işi M2 yerine yazılım özelliği M3'ün ilerletilmesini istedi. M2 tamamlandı sayılmıyor.
- Planlar ölçümlerden ayrı, migration 002 ile sürümlü JSON olarak saklanacak. Mevcut ingest sözleşmesi korunuyor.
- İlk ölçüme kadar revision kontrollü düzenleme; ölçüm geldikten sonra plan kilidi. Yeni plan için yeni görev açılır. Böylece geçmiş ölçümlerin hedefi sonradan değiştirilmez.
- Operatör girişi cihaz Bearer token'ından ayrı parola ile; HttpOnly/SameSite oturum çerezi, izinli Origin ve CSRF doğrulaması kullanılır. Oturumun yalnız hash'i DB'de 8 saat tutulur. Parola/cihaz token'ı localStorage'a yazılmaz.
- Plan oluşturmak veya kaydetmek hiçbir fiziksel hareket başlatmaz. Karşılaştırma istasyon kimliği ve hedef derinlik üzerinden kayıt varlığını gösterir; botun konumunu veya derinlik doğruluğunu onaylamaz.
- Uygulandı: yeni operatör/plan route modülleri, migration 002, çok istasyonlu create/edit formu, kalıcı plan okuma, hedef/gerçek derinlik karşılaştırması ve plansız geçmiş görevlerle uyumluluk.
- Açık düzenleme formu ilk revision snapshot'ını korur; arka planda yeni plan okunması eski taslağın güncel planı ezmesine izin vermez. Geçerli hedef eşleştirmesi fiziksel tolerans değildir.
- Doğrulandı: 30 backend testi, 16 frontend birim testi, gerçek API ve ayrı E2E PostgreSQL DB'siyle 4 tarayıcı senaryosu, production build. İki yeni tarayıcı senaryosu plan oluşturma/düzenleme/yeniden açma/ölçümle kilit ve eşzamanlı revision çakışmasını kapsar.
- Masaüstü ve mobil ekranlar incelendi. Sonraki yazılım özelliği M4 telemetri/olay sözleşmesi; M2 ortam/CI işi ertelendi, yapılmış sayılmıyor.

## 2026-11-25 — Her AI oturumunda güvenli Git başlangıcı

- Kullanıcı ekip merge'lerinin geliştirmeden önce otomatik kontrol edilmesini istedi. SESSION_START.md ortak prosedürü AGENTS, Claude, Copilot, README ve handoff'a bağlandı.
- Yeni iş: temiz main fast-forward, origin/main ile eşitlik kontrolü, yeni branch. Devam eden iş: branch korunur, main farkları güvenli entegre edilir; yayımlanmış history otomatik rebase edilmez.
- Dirty alan, başarısız fetch ve ayrışmış history sessiz reset/stash/overwrite ile aşılmaz. Arka plan pull servisi kurulmadı; her AI'ın rehberleri otomatik okuması garanti edilemez.
- Yalnız belgeler değişti; runtime test sonucu iddia edilmiyor.

## 2026-11-26 — M4 telemetri ve görev olayları

- Güncel main 9866e52 üzerinden feat/telemetry-events açıldı. Kullanıcı bir sonraki yazılım adımını istedi; M2 ertelenmiş durumu korunuyor.
- HTTP/5 saniye sorgu yeterli görüldü; ölçülmüş ihtiyaç olmadan MQTT/WebSocket eklenmedi. Snapshot ve olaylar ölçümlerden ayrı, migration 003 ile kalıcı.
- Telemetri ve olay ingest yetkisi ortak auth modülüne taşınan mevcut Bearer kontrolüyle korunuyor; tarayıcıya token eklenmedi.
- UUID/idempotency, değişmez oturum başlangıcı, ayrı sıra sayaçları; son cihaz snapshot'ı oturum başlangıcı + sequence ile seçiliyor. Geç gelen eski paket güncel durumu değiştirmiyor. Clock/session sınırlamaları TELEMETRY_CONTRACT.md'de.
- Bilinmeyen alanlar null, invalid son rapor önceki valid raporla gizlenmez. Yaş sunucunun cihaz/alım zamanından türetilir; retry yaşı sıfırlamaz. 15/60 saniye eşikleri ve 30 saniye ileri saat toleransı saha doğrulanmış gereksinim değil, geçici yazılım kararlarıdır.
- UI son raporu API hatasında korur, API erişimi ve telemetri güncelliğini ayırır. İlk liste yüklenirken manuel görev seçimini ezebilen stale closure, functional state update ile düzeltildi.
- Tek seferlik sentetik gönderici eklendi; gerçek motor/sensör entegrasyonu ve çevrimdışı kuyruk yapılmadı. Ayrıntılı güncel test kanıtı VALIDATION_TELEMETRY.md'de tutulur.

## 2026-11-26 — M5 plan replay ve kalıcı kuyruk

- Plan revision'ı server-side simulation_runs rezervasyonuyla kilitlenir; yeni migration 004. Yalnız simulated görevler. Replay aşamaları ve ölçümler plan snapshot'ından üretilir.
- Timestamp'lar geçmiş sentetik timeline; fiziksel/canlı cihaz başarımı iddia edilmez. Yeni canlı kontrol veya otopilot yok.
- SQLite yalnız harici cihaz outbox'ı içindir, API DB fallback değildir. Atomik build, kalıcı UUID/payload, 200/201 sonrası ack, backoff, blocked 4xx ve yetki hatasında durma sağlandı. Tek consumer varsayımı belgeli.
- 49 backend testi geçti: normal/missing/unstable/restart/fault replay, diskten yeniden açılış, tekrar gönderim, backoff ve 409/401 davranışı dahil. UI/testler plan kilidinin yeni sebebini açıklar.

## 2026-11-26 — M6 parametre kalite ve kalibrasyon altyapısı

- Migration 005: append-only kalibrasyon kayıtları ve ölçüm bazlı revision kontrollü parametre değerlendirmeleri. Ham ölçüm ve ingest kalite beyanı değişmez.
- Özetler ham veriden hesaplanır; eşik yoksa stabilite kararı yok. Eşikler gerekçesiyle açıkça girilir. Kalibrasyon eşleşmesi sensör/parametre/source/tarih/outcome üzerinden doğrulanır; otomatik saha değeri veya kalibrasyon katsayısı üretilmez.
- Operatör girişi/Origin/CSRF ile yazım; ölçüm ayrıntısında review/history ve kalibrasyon formu. Kayıt tablosu ilk kalite beyanını korur, analiz son parametre review'ını kullanacaktır.
- 52 backend testi geçti; review çakışması, ham veri koruması, kalibrasyon retry ve hatalı/expired bağlantılar kapsandı. UI uçtan uca doğrulaması bütün aşamalarla birlikte yapılacak.

## 2026-11-26 — M7 yerel koordinat API analizi

- Tek görev/zaman/parametre/referans seçimi; son istasyon/hedef denemesi seçildikten sonra son parametre review'ı (yoksa ingest) kalite kaynağıdır. Son deneme geçersizse eski valid'e sessiz fallback yapılmaz.
- idw-local-v1: normalize IDW ağırlıkları, açık power/depth_scale/radius, measured/interpolated/no-support ayrımı ve istasyon bazında dışarıda bırakma. Yarıçap maskesi istatistiksel belirsizlik veya dışbükey zarf değildir.
- UI 11×11 tahmin ızgarası, gerçek ölçülen derinlik profili, kaynak/ayar snapshot'ı ve ayrı görev tahmin farkı gösterir. GNSS derece verisi metre olarak kullanılmaz; gerçek kıyı/batimetri ve doğrulanmış dönüşüm hâlâ veri/donanım bekler.
- İnceleme sırasında kardeş panel key çakışması ve kalibrasyon eklenirken açık review taslağının yenilenmesi düzeltildi. Milisaniyeli collocated zaman sırası datetime olarak karşılaştırılıyor. Sayısal uç değer özetleri overflow'u açık bırakır; uydurma SD üretmez.
- Backend toplamı 56 test; son temiz ortam E2E/CI kanıtı VALIDATION_PRE_HARDWARE.md'ye kaydedilir.

## 2026-11-26 — M2 ekip kurulumu ve otomatik kontroller

- scripts/setup.py: kilitli bağımlılıklar, mevcut .env korunması; temiz kaynak kopyasında yeni venv/node_modules ile kurulum doğrulandı.
- scripts/verify.py: ayrı aquatwin_test* unit/E2E DB doğrulaması, frontend/build/backend kontrolleri, yalnız kendisinin açtığı localhost API/Vite süreçleri ve sonunda cleanup. TIME_WAIT port kontrolü ve ayrı log klasörü ele alındı.
- GitHub Actions aynı verify komutunu PostgreSQL16/Python3.12/Node20 ortamında çalıştıracak; izin contents:read, checkout credential persistence kapalı, üretim sırrı yok. Test kanıtı artefact olarak tutulur. CI sonucu yerel başarıdan ayrı kaydedilir.
- Yerel temiz ortamda 56 backend, 18 frontend, 7 E2E ve build geçti; Docker yok, Compose doğrulanmış sayılmıyor. M7 gerçek harita/GNSS ve fiziksel kalite eşikleri hâlâ veriye/donanıma bağlıdır.

- M2 CI kanıtı: 27fe2a8 üzerinde PR run 45719048255 ve push run 45718923840 success tamamlandı; yerel kanıttan ayrı GitHub ortamı doğrulandı. Linkler VALIDATION_PRE_HARDWARE.md'de.

## 2026-12-13 — Donanım öncesi araştırma ve proje kapsamı

- Kullanıcı henüz hiçbir donanım olmadığını ve paylaşılan ESC 491/492 önerisindeki drone yerine bot kullanılacağını doğruladı; donanımdan bağımsız geliştirmeleri istedi. Önerideki GP/Kriging karşılaştırması, belirsizlik ve uyarlamalı örnekleme hedeflerinin isteğe bağlıya indirilmesi kaldırıldı. Saha eşikleri, gerçek harita veya sensör yetenekleri uydurulmadı.
- Güncel `origin/main` ile eşit `c28f95e` üzerinden `feat/pre-hardware-research` açıldı. Yerel kurulum ZIP kopyası korunarak geliştirme gerçek Git clone içinde yapıldı. Uygulama yığını, ingest v1, UUID retry, kalite geçmişi ve eski `/analysis` davranışı korundu.
- Ayrı salt-okuma araştırma API'si ve React alanı eklendi: açık aynı-kaynak görev/zaman seçimi, sabit RBF GP + IDW, yalnız eğitim verisiyle normalizasyon, fiziksel istasyon gruplarıyla CV, ortak tahmin alt kümesi metrikleri, koşullu model SD/aralıkları, model uyuşmazlığı adayları ve açgözlü beklenen varyans azaltımı önerileri. NumPy 2.5.5 kilitlendi. Hiperparametre optimizasyonu veya saha kalibre güven iddia edilmez.
- Açık orijinle WGS84 ECEF→ENU yerel metre dönüşümü (5 km sınırı) ve özgün GPS korunması eklendi. Kıyı/batimetri oluşturulmadı. Aynı-kaynak veri seçimi ve son parametre review'ı hem analiz hem UTC dönem özetinde uygulanır; invalid son deneme eski valid'i diriltmez. Kısmi dönemlerin replay sınırları ilk seçimin dışına çıkmaz.
- 2D değer/model SD haritası, ayrık gözlem/tahminli 3D voxel görünümü, gözlenen UTC dönemlerinden tarihsel alan incelemesi, sayısal tablolar ve ayar snapshot'lı JSON dışa aktarma eklendi. Tarihsel eksik dönemlere veri üretilmez. Son kalite incelemesi geçmişe uygulanır; geçmiş review durumunun as-of rekonstrüksiyonu yoktur.
- Sabit UUID'li 12 aylık/180 ölçümlük beş parametreli, ham pencereli sentetik veri üreticisi eklendi. Gerçek GPS, kalibrasyon veya saha yılı temsil etmez; aynı yıl tekrarında payload değişmez ve 200/201 retry korunur. Ayrı yerel DB yedekleme utility'si, arşiv kontrolü ve üç sentetik kayıtla tam izole geri yükleme provası yapıldı.
- Doğrulama: 21 frontend, 80 backend toplu + 1 ek backend regresyonu, 8 gerçek API/PostgreSQL tarayıcı senaryosu ve üretim derlemesi başarılı. Windows E2E port rezervasyonu `--e2e-only` ve açık boş portlarla aşıldı. Masaüstü/3D/390 px ekranlar incelendi. Yeni CI sonucu, internet yayını veya donanım başarımı iddia edilmez. Ayrıntılar `docs/VALIDATION_RESEARCH.md` içinde.
- Windows doğrulama cleanup'ı, `npm.cmd`/venv başlatıcı alt süreçlerini de kendi canlı ebeveyn ağacıyla kapatacak şekilde düzeltildi; 8 E2E tekrar geçti ve test portları gerçekten kapandı. Kurulu uygulamada 12 aylık 180 sentetik kaydın idempotent tekrarı, gerçek araştırma API çıktısı ve eski üç kaydın korunması ayrıca doğrulandı.

## 2026-12-13 — Turkish and English interface

The demo and API workspace share a language setting in localStorage under aquatwin-language. Changing it rerenders the current React tree in place, preserving filters, selected missions and research results. Labels and generated fixture titles change at display time. Original measurements, free text, API contracts, UTC values and numeric model inputs remain unchanged. The fallback is Turkish when no supported preference is available. The selector still works for the session when storage is disabled.

## 2026-12-23 — Daha kolay arayüz ve tek tıkla 4D görünüm

- Kullanıcı 4D görünümünün tek tıkla açılmasını ve arayüzün genel olarak daha kullanıcı dostu olmasını istedi. Güncel `origin/main` (7a99f86) üzerinden `feat/friendlier-interface` açıldı. Backend, ölçüm/plan/telemetri sözleşmeleri, veritabanı ve bağımlılıklar değişmedi; hesaplama kuralları aynıdır.
- Demo ve API alanı aynı çerçeveyi (`src/Shell.jsx`) kullanır: solda menü, telefonda açılır menü, üstte dil/tema. API alanındaki tek uzun sayfa altı sayfaya ayrıldı: Genel bakış, 4D görünüm, Ölçüm kayıtları, Analiz, Cihaz durumu, Görev planı. Seçili görev, veri kaynağı ve son okuma saati bütün sayfalarda üsttedir. Teknik ayar, tablo ve model sınırları silinmedi; açılır bölümlere taşındı.
- **Yerine geçen karar:** 2026-12-13 kaydındaki "açık aynı-kaynak görev/zaman seçimi" artık boş formla başlamaz. 4D sayfası, seçili görev ve onunla aynı kaynak türünde en son kaydedilen görevlerle (toplam en fazla 24, API sınırı) hazır gelir, kendiliğinden hesaplar ve 3D açılır. Seçilen görev/dönem/ölçüm sayısı ve dışarıda kalan kayıtlar ekranda yazar; seçim değiştirilebilir. Sentetik ve cihaz görevleri birlikte seçilmez. API'nin açık UUID listesi beklentisi değişmedi.
- 4D tahmin alanı varsayılan olarak ±30 m doğu, ±20 m kuzey, 1–3 m derinliktir; ölçümler bu kutunun dışındaysa kutu ölçümlere göre kurulur. Bu yalnız görüntüleme/sorgu alanıdır; gölet sınırı veya batimetri değildir.
- Hesap bir anlık görüntüdür. 4D ve Analiz sayfasında hesaptan sonra yeni ölçüm gelirse bu yazılır; sonuç kendiliğinden değişmez. Her dönem ayrı hesaplanır, dönemler arası tahmin yoktur.
- Ekrandaki sayılar dile uyar (Türkçe virgül, İngilizce nokta). CSV, form alanları ve API değerleri noktalı kalır. Hedef derinlik alanında virgül hâlâ ayırıcıdır: `1,5` 1 m ve 5 m demektir; form okunan derinlikleri ve ondalık için nokta kuralını yanında gösterir.
- Bilinen sunucu iletileri Türkçe gösterilir (`src/serverMessages.js`), bilinmeyen ileti değiştirilmeden yazılır. Sunucuya ulaşılamayınca tarayıcının "Failed to fetch" metni yerine açıklama çıkar; demo verisine dönülmez.
- Son açılan API sayfası ve kullanıcının seçtiği görev tarayıcıda hatırlanır (`aquatwin-api-page`, `aquatwin-api-mission`). Görev listesi yüklenirken yapılan seçimin ilk göreve dönebildiği yarış durumu düzeltildi. Sıralamada eksik değerler sona yazılır.
- Doğrulama (Windows, yerel): 32 frontend birim testi, üretim derlemesi ve ayrı, geçici `aquatwin_test*` veritabanına bağlı 10 Playwright senaryosu geçti. Harici simülatör senaryosu bir kez, makine yoğunken 20 saniyelik süre sınırında kaldı; tek başına üç kez geçti. Backend değişmediği için backend testleri yinelenmedi. Türkçe/İngilizce, açık/koyu tema ve 390–1920 px genişlikler tarayıcıda incelendi. Temsilî kullanıcılarla kullanılabilirlik testi yapılmadı; CI bu değişiklik için henüz çalışmadı.

### 2026-12-23 — İkinci arayüz incelemesi

- Demo sayfaları çalışırken, hata senaryolarında, pencereler açıkken, telefon/tablet genişliğinde ve İngilizce olarak tek tek gezildi; dolu cihaz durumu, plan, kalite ve kalibrasyon formları da incelendi. Backend ve sözleşmeler değişmedi.
- Demo: hız başlatma düğmesinin yanındadır; hız ve DO eşiği hatırlanır (`aquatwin-demo-speed`, `aquatwin-do-threshold`). Eşiğe `4.5` yazılabilir. "Demoyu bitir" yalnız demo başladıktan sonra görünür. Geçmiş, ölçüm ölçüm gezilir. Derinlik etiketleri istasyonları örtmez.
- API sayfalarında gösterilen saatler TRT'dir; 4D dönemleri UTC takvim aralıkları olduğu için UTC kalır. Tek "Yenile" düğmesi cihaz ve plan sayfalarını da yeniler. Projenin kendi sentetik notları Türkçe gösterilir; özgün metin kayıtta değişmez.
- Kalite formunda gerekçe yalnız karar verilen parametrede istenir. "İncelenmedi" bırakılan parametre için sunucunun zorunlu gerekçe alanına "Değerlendirilmedi" yazılır. Kalite ve kalibrasyon kaydı onay iletisi gösterir; plan hatası görünür alana getirilir.
- Doğrulama: 34 frontend birim testi, üretim derlemesi ve 10 Playwright senaryosu (biri harici simülatör) geçti. Temsilî kullanıcı ve donanım testi yapılmadı; CI çalışmadı.

### 2026-12-25 — Bulanıklık kapsamdan çıkarıldı

- Gölet suyu önceden arıtıldığı için ekip bulanıklığı kapsamdan çıkardı. Sıcaklık, pH, çözünmüş oksijen ve EC kalır.
- Arayüz, CSV, API sözleşmesi ve sentetik örnek veri `turb` içermez; API yeni `turb` değerini 422 ile reddeder.
- Saklanan kayıtlar silinmez veya değiştirilmez. Eski sentetik kayıtların özgün içeriğinde `turb` kalır; ekranlar bu değeri atlar ve kayıtlar açılıp değerlendirilebilir.
- Doğrulama: 35 frontend ve 82 backend testi, üretim derlemesi ve 10 Playwright senaryosu yerelde geçti. `turb` içeren 180 eski sentetik kayıtla sayfalar açıldı ve bir kayıt değerlendirildi; saklanan içerik değişmedi. Gerçek cihazla denenmedi.

### 2026-12-25 — Demo sahnesinde bot modeli

- Demo 3D/2D sahnesindeki küçük bot işareti, çift gövdeli ve vinçli temsilî bir modelle değiştirildi (`src/boat.js`). Model ölçekli değildir ve donanım tasarımını göstermez; sahnede bu yazar.
- İstasyon ve "0 m" etiketleri botu örtmeyecek yere kayar. API çalışma alanında konum telemetrisi olmadığı için bot gösterilmez.

### 2026-12-25 — Ölçüm kabul kontrolleri

- API, olası sınırların dışındaki değerleri yalnız `quality=invalid` ile kabul eder. Böylece arıza kanıtı saklanır, fakat değer analize giremez. Sınırlar bilerek geniştir; sensör seçimi kesinleşince ekip daraltabilir.
- Cihaz ölçümleri telemetriyle aynı 30 saniyelik saat payını kullanır ve şematik demo koordinatı taşıyamaz. Örnek veri aracı bütün bir takvim yılını üretebildiği için sentetik görevlerde ileri tarih serbesttir.
- Saklanamayan metin 500 yerine 422, ASCII olmayan anahtar 401, ASCII olmayan CSRF değeri 403 alır.
- Doğrulama: 91 backend ve 35 frontend testi, üretim derlemesi ve 10 Playwright senaryosu yerelde geçti. Gerçek cihazla denenmedi.

### 2026-12-25 — Arayüz kullanım düzeltmeleri

- 3D görünümlerin üstünde fare tekerleği sayfayı kaydırır; yakınlaştırma Ctrl + tekerlek, iki parmak veya düğmelerledir (`src/pageScroll.js`).
- Yüksekliği 900 pikselin altındaki geniş ekranlarda demo ve 4D sayfaları sıkışık düzen kullanır: bot ve 4D Oynat düğmesi kaydırmadan görünür.
- 4D renkleri varsayılan olarak bütün dönemlerde aynı ölçeği kullanır. İsteğe bağlı "Bu dönem" ölçeği dönem içi farkı gösterir; dönemler arası karşılaştırma için kullanılamayacağı ekranda yazar.
- Arayüzde "API çalışma alanı" yerine "Kayıtlı veriler" denir; kaynak ve davranış aynıdır. Eski kayıtlardaki "API çalışma alanı" bu alandır.
- Doğrulama: 37 frontend ve 91 backend testi, üretim derlemesi ve 10 Playwright senaryosu yerelde geçti. Gerçek kullanıcıyla denenmedi.

### 2026-12-25 — Su ve doğa görünümü

- Demo sahnesindeki tel kafes dip yerine su yüzeyi, kum kıyı, dolu dip ve bitkiler çizilir (`src/pond.js`). Bunlar temsilîdir, ölçüm değildir; sahnede bu yazar. Derinlik çizgileri şematik dip modelinden gelir.
- Ölçüm noktaları suyun üstüne, gerçek Cividis renkleriyle ve beyaz kenarla çizilir; su rengi değerleri değiştirmez. Hareket azaltma açıkken su durur.
- Arayüz renkleri açık mavi, yaprak ve kum tonlarına çekildi; veri renkleri değişmedi.
- Göletin kıyısı artık oval değil: ikinci ilerleme raporundaki Şekil 2.1 uydu çiziminden yaklaşık çıkarıldı (`src/shoreline.js`, yaklaşık 97 × 103 m ve 6.300 m²). Saha ölçümü değildir. Derinlik ölçülmediği için dip temsilî kalır; görsel abartı 5×'ten 8×'e çıktı ve ekranda yazar.
- Yerel koordinatlarda `z` kuzeydir. Sahne bunu daha önce ters çiziyordu, düzeltildi. Demo istasyonları gerçek şekle yayıldı; tarayıcıda saklı demo kayıtları istasyonlarının yeni yerini alır. API kayıtları değişmez.
- Doğrulama: 39 frontend ve 91 backend testi, üretim derlemesi ve 10 Playwright senaryosu yerelde geçti. Gerçek kullanıcıyla denenmedi.

### 2026-12-25 — 4D görünümün gölete uyarlanması

- `demo-pond-v1` referanslı görevlerde 4D sahne ve 2D harita kutu yerine göletin kıyısını kullanır. Hesap 5 m aralıklı, yalnız kıyının içinde ve temsilî dibin üstündedir. Diğer referanslar kutu görünümünde kalır.
- `send_research_fixture.py --layout pond` 24 uydurma istasyonlu ayrı bir yapay veri seti üretir. Rapordaki deneylerin dayandığı 5 istasyonlu set değişmedi.
- Bir görev serisi açılınca yalnız o serinin ayları seçilir; "Tüm görevler" hepsini seçer.
- Araştırma sınırları dönem başına 1.000 gözlem ve 800 noktaya çıktı. Yerel ölçümde bir ay yaklaşık 0,3 sn, bütün yıl tek dönem olarak yaklaşık 8 sn sürdü.
- Doğrulama: 42 frontend ve 92 backend testi, üretim derlemesi ve 10 Playwright senaryosu yerelde geçti. İstasyon yerleri ve değerler saha verisi değildir.
