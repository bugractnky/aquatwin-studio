# AquaTwin ölçüm API'si

Python 3.12+ ve PostgreSQL 16+ gerekir. API yalnız localhost'ta çalıştırılır. Docker yalnız isteğe bağlı PostgreSQL başlatma yöntemidir; mevcut PostgreSQL ile `DATABASE_URL` kullanabilirsiniz. Veritabanı önceden oluşturulmuş olmalıdır.

## Kurulum

Repo kökünde:

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install -r backend/requirements.txt
cp backend/.env.example backend/.env
```

`backend/.env` içindeki veritabanı parolasını, URL'yi ve ingest token'ını yerel değerlerle değiştirin. Parolada URL'ye uygun karakterler kullanın veya URL-encode edin. Aynı token örnek gönderici ve API tarafından kullanılır; React tarafına yazılmaz.

İsteğe bağlı Docker PostgreSQL:

```bash
docker compose --env-file backend/.env up -d db
```

API (bash; `.env` yalnız sizin düzenlediğiniz güvenilir yerel dosya olmalı):

```bash
set -a
. backend/.env
set +a
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Migration'lar API açılışında işlem içinde ve migration kilidiyle uygulanır. Veri silinmez. API veritabanı rolü ilk açılışta tablo oluşturma yetkisi gerektirir. İleride üretim migration rolü ayrılmalıdır.

- Sağlık: `http://127.0.0.1:8000/api/v1/health`
- Etkileşimli sözleşme: `http://127.0.0.1:8000/docs`
- Okuma uçları yerel geliştirme için açık; mevcut ölçüm/görev ingest POST uçları Bearer token gerektirir. Tarayıcı planlama uçları ayrı operatör oturumu, Origin ve CSRF doğrulaması kullanır. Bu sürüm internete yayınlanmak için hazırlanmış değildir.

## Örnek ölçüm gönderme

Başka terminalde aynı ortam değişkenlerini yükledikten sonra:

```bash
. .venv/bin/activate
set -a
. backend/.env
set +a
python backend/send_sample.py --mission first-api-session --count 3
```

Üç sentetik ölçüm, sıcaklık/pH/DO ile gönderilir. EC bilerek yoktur. Aynı komut tekrarında 200 dönmeli; kayıt sayısı artmamalıdır. Görev adını değiştirerek ayrı görev oluşturun. Fixture zamanları sabittir; bu program canlı telemetri simülatörü değildir.

Frontend ayrı terminalde `npm ci` ve `npm run dev` ile açılır. **Kayıtlı veriler** düğmesine basın; en son kaydedilen görev açılır, başka görevi üstteki **Görev** listesinden seçin. Vite `/api` isteklerini varsayılan olarak `127.0.0.1:8000` adresine aktarır. Farklı API için Vite başlatılırken `AQUATWIN_API_PROXY_TARGET` ayarlanabilir. Production build için `/api` reverse proxy ayrıca gereklidir; API modu statik dosya hostinginde tek başına çalışmaz.

## Test

Geliştirme veritabanından ayrı `aquatwin_test` isimli bir veritabanı oluşturun. Örneğin Docker ile:

```bash
docker compose --env-file backend/.env exec db createdb -U aquatwin aquatwin_test
TEST_DATABASE_URL=postgresql://aquatwin:YOUR_PASSWORD@127.0.0.1:54329/aquatwin_test PYTHONPATH=backend python -m pytest -q backend/tests
```

Testler yalnız adı `aquatwin_test` ile başlayan veritabanında çalışır. UUID'lerle ayrılmış fixture kayıtları ekler, var olan verileri silmez. Test veritabanını geliştirme veya saha verisi için kullanmayın.

Sözleşme: [MEASUREMENT_CONTRACT.md](../docs/MEASUREMENT_CONTRACT.md). Kararlar: [DEVELOPMENT_DECISIONS.md](../DEVELOPMENT_DECISIONS.md).

## Arayüzden görev planlama

`backend/.env` içine cihaz token'ından farklı, en az 16 karakterli `AQUATWIN_OPERATOR_PASSWORD` ekleyin; sunucuyu bu ortamla yeniden başlatın. API alanında operatör girişi yapıp **Yeni görev oluştur** ile istasyonları ve hedef derinlikleri kaydedin. Parola yoksa API ölçüm okuma çalışır, planlama girişi kapalıdır.

Vite başka port kullanıyorsa `AQUATWIN_OPERATOR_ORIGINS` içine tam frontend Origin adresini ekleyin. Varsayılanlar localhost/127.0.0.1 için 5173 ve 5176'dır. HttpOnly/SameSite oturumu 8 saat geçerlidir. Bu yerel operatör girişi çok kullanıcılı internet yetkilendirmesi değildir.

Ayrıntılı plan sözleşmesi, düzenleme/kilit kuralları ve konum biçimleri: [MISSION_PLANNING.md](../docs/MISSION_PLANNING.md).

Planlama E2E senaryoları için ayrı E2E API/veritabanı kullanın ve `E2E_OPERATOR_PASSWORD` değerini o API'nin operatör parolasıyla eşleştirin. `E2E_BASE_URL` ve `E2E_API_URL` farklı portları destekler; Origin izin listesi de buna uygun olmalı. Test parolasını gerçek kullanıcı parolası olarak kullanmayın; ingest token'ını React tarafına vermeyin.

## Telemetri ve görev olayları

Migration 003 API yeniden başlatılınca uygulanır. Ölçüm sözleşmesi değişmez. Yeni POST `/api/v1/telemetry` ve `/api/v1/events` mevcut ingest token'ını ister. Son snapshot ve olaylar **Kayıtlı veriler** alanında görev bazında görüntülenir. [Sözleşme ve sıralama kuralları](../docs/TELEMETRY_CONTRACT.md).

Yerel API ile aynı token ortamda yüklüyken tek seferlik sentetik örnek:

```bash
python backend/send_telemetry.py --mission telemetry-fixture
```

Yeni komut çağrısı yeni sentetik oturum oluşturur. Gönderici durunca rapor 15 saniyede gecikmiş, 60 saniyede telemetri yok durumuna geçer. Bu fiziksel bağlantı kanıtı değildir. Plan replay'i ve kalıcı outbox ayrı [simülatör rehberinde](../docs/SIMULATOR.md) tanımlanır; bu tek seferlik araç canlı cihaz değildir. Token frontend'e verilmez.

## Donanım öncesi akış

Plan rezervasyonu ve kalıcı cihaz outbox’ı: [SIMULATOR.md](../docs/SIMULATOR.md). Ölçüm ayrıntısında parametre kalite/kalibrasyon: [QUALITY.md](../docs/QUALITY.md). Görev/zaman/referans kontrollü IDW, profil ve karşılaştırma: [API_ANALYSIS.md](../docs/API_ANALYSIS.md). Yeni migration 004–005 için API’yi yeniden başlatın. Ölçüm v1 değişmez.

Tekrarlanabilir kurulum ve tek komut unit/build/backend/E2E doğrulama: [TEAM_SETUP.md](../docs/TEAM_SETUP.md). API PostgreSQL kalır; SQLite yalnız harici gönderim kuyruğudur. Yerel arayüz valid sayısı ilk ingest kalite beyanıdır; API analizi son parametre review'ını kullanır.

## Donanım öncesi araştırma

`POST /api/v1/research` IDW/GP karşılaştırması, model SD/aralıkları, CV, uyuşmazlık adayları ve beklenen varyans azaltımı önerilerini; `/research/timeline` gözlenen UTC dönemlerini sağlar. Yeni NumPy bağımlılığı kilitli requirements içinde bulunur. Açık orijinle WGS84 yerel metre dönüşümü desteklenir; gerçek kıyı/batimetri uydurulmaz. Ayrıntılar: [RESEARCH_API.md](../docs/RESEARCH_API.md).

`python backend/send_research_fixture.py --months 12` aynı ingest token ile 12 aylık/180 ölçümlük açıkça sentetik veriyi API'ye gönderir. Aynı yıl/aylar tekrarında UUID ve içerik korunur. 2026-12-25 öncesinde yüklenen örnek veri bulanıklık da içerir; o veritabanına yeniden gönderim 409 ile durur ve eski kayıtları değiştirmez. API'ye yazmadan incelemek için `--generate-only --output .aquatwin/research-fixture.json` kullanın. Bu veri bir saha yılı değildir. `--layout pond` ayrı bir set gönderir: gölet kıyısının içine yayılmış 24 uydurma istasyon, 12 ay, 696 ölçüm; ilk setin görev ve ölçümlerine dokunmaz. Yerel Compose veritabanının yeni arşivini `python scripts/backup.py` ile oluşturun; mevcut arşiv üzerine yazılmaz. Otomatik bir yedekleme takvimi veya internet yayını kurulmaz.
