# Kalıcı ölçümlerde araştırma API'si

`POST /api/v1/research` ve `POST /api/v1/research/timeline` salt okuma hesaplama uçlarıdır. Var olan ingest v1, kalite kayıtları ve `/analysis` sözleşmesi değişmez. Sentetik demodan veri alınmaz. Bu araştırma API'si mevcut localhost erişim sınırını devralır; internet yetkilendirmesi veya saha doğrulaması değildir.

## Açık veri ve koordinat seçimi

Ortak alanlar: 1–24 farklı `mission_ids` (UUID), `parameter` (`temp/ph/do/ec/turb`), `reference_id`, isteğe bağlı dahilî UTC `start/end`, isteğe bağlı `origin: {latitude,longitude}`. Seçilen bütün görevler mevcut ve aynı `source` türünde olmalıdır; cihaz ile sentetik görev birleşimi 422 olur. Bilinmeyen görev 404, aşılmış kaynak sınırı 413, geçersiz ayar/sayısal sonuç 422 döner.

Seçim sırası: zaman penceresi → **görev + istasyon + hedef derinliğin son denemesi** (`measured_at`, UUID tie-break) → parametre → son parametre review'ı (yoksa ilk ingest kalite beyanı) `valid` → aynı açık koordinat referansı. Son deneme geçersizse eski geçerli kayıt diriltilmez. Farklı görevlerin kayıtları ancak kullanıcı UUID'lerini birlikte seçerse birleştirilir. Ham ölçüm ve gerçek derinlik korunur; tahminler ölçüm tablosuna yazılmaz.

Yerel referansta `local_x_m/local_north_m` aynı `reference_id` ile kullanılır, `origin` verilmez. GNSS için yalnız `reference_id="wgs84-enu-v1"` ve kullanıcının açıkça belirttiği `origin` kabul edilir. WGS84 elipsoidi üzerinde sıfır yükseklikle ECEF → yerel doğu/kuzey dönüşümü yapılır. Gözlemin tam ECEF kiriş uzaklığı ve sorgu noktasının yatay uzaklığı başlangıçtan en fazla 5 km olabilir; uzaktaki gözlemler `outside_origin` sayılır. Özgün enlem/boylam cevapta kalır. Köken tahmin edilmez; farklı kökenli yerel koordinatlar sessizce karıştırılmaz. Bu teğet düzlem hesabı ölçülmüş kıyı/batimetri, GNSS doğruluk sertifikası veya saha dönüşüm doğrulaması değildir.

## IDW, Gaussian process ve doğrulama

Araştırma isteğine şu alanlar eklenir:

```json
{
  "mission_ids": ["00000000-0000-0000-0000-000000000001"],
  "parameter": "temp",
  "reference_id": "demo-pond-v1",
  "start": null,
  "end": null,
  "origin": null,
  "points": [{"x_m": 0, "north_m": 0, "depth_m": 1}],
  "depth_scale": 1,
  "power": 2,
  "radius_m": 20,
  "gp_length_m": 10,
  "gp_noise": 0.1,
  "recommendation_count": 5
}
```

Örnek UUID yerine mevcut görevin gerçek UUID'sini verin. Sınırlar: 10.000 ham ölçüm, 200 seçili gözlem, 400 sorgu/adayı, 32 fiziksel istasyon CV grubu, en fazla 10 öneri. Sayısal araştırma sınırları `|x|/|north|≤10^7 m`, `depth≤10000 m`, `|value|≤10^100` şeklindedir; bunlar fiziksel güvenli derinlik/konum aralığı değildir. `depth_scale>0` (≤100), `power=1..4`, `radius_m>0` (≤100000), `gp_length_m=10^-6..100000`, `gp_noise=0..10` gerekir.

IDW aynı legacy hesaplamadır: ölçekli 3D metre mesafesi, yarıçap içindeki destek, ölçülen tam noktada en yeni gerçek gözlem, diğer noktalarda en az iki farklı destek konumu. GP birim genlikli **sabit RBF** çekirdeği ve Cholesky çözümü kullanır. Hiperparametre optimizasyonu yapılmaz. Hedefin ortalama/standart sapması sadece eğitim kümesinden hesaplanır; sabit eğitim değerlerinde açık 1 birim genlik kullanılır. `gp_noise`, normalize hedef birimindeki gözlem gürültüsünün standart sapmasıdır; fiziksel sensör kalibrasyonu değildir. Kararlılık köşegenine `10^-10` eklenir. `gp_length_m`, derinlik çarpanı uygulandıktan sonraki mesafe ölçeğidir.

GP seçilen bütün gözlemlerle eğitilir; en yakın desteğin istenen yarıçap dışında olduğu yerde tahmin ve belirsizlik verilmez. IDW yalnız yarıçap içi komşuları kullanır. Destek yarıçapı gölet sınırı/dışbükey zarf maskesi değildir. `gp.value` gürültü nedeniyle gözlem noktasında da yumuşatılmış tahmin olabilir; gerçek gözlem ayrıca `gp.observation` içinde gösterilir. GP `kind="gp_estimate"`, IDW gerçek noktada `kind="measured"` döner. Destek yoksa değer/SD/aralık null olur.

Her tahminde `idw` ile `gp` ayrı döner. GP `std`, `lower95`, `upper95` **latent modelin koşullu belirsizliğidir**; saha doğrulanmış güven aralığı değildir. `validation` aynı seçimi kullanan IDW/GP RMSE, MAE, değerlendirilen/toplam ve GP `coverage95` içerir. GP tek komşuyla da tahmin üretebildiğinden modellerin `evaluated` sayıları farklı olabilir; doğrudan eşit gözlem karşılaştırması için `validation.common.idw/gp` yalnız iki modelin de tahmin ürettiği gözlemleri kullanır. CV bütün seçili görevlerde aynı istasyon kimliğinin bütün zaman/derinliklerini dışarıda bırakır; farklı adlarla aynı doğu/kuzeyde olan istasyonlar da 1 mikrometreye yuvarlanmış XY üzerinden birlikte tutulur. İstasyon konum değiştirirse aynı kimliğin grubu yine birlikte çıkarılır. Her fold normalizasyonu yalnız kalan eğitim verisinden yapar. GP CV aralığı bildirilen gözlem gürültüsünü de içerir. Bu ölçüt bağımsız gelecek zaman testi veya kalibre edilmiş %95 kapsam iddiası değildir.

## Öneriler ve anomali adayları

`points` hem tahmin noktaları hem araştırılacak aday ızgaradır. Öneriler, destek içindeki adaylarda **ortalama posterior latent varyansının beklenen azalmasını** ençoklayan açgözlü sıralamadır. Adayın gürültülü bir yeni ölçüm olarak eklenmesinden sonraki kovaryans güncellemesi hesaplanır; önceki öneriler de koşullamaya alınır. `score` parametre biriminin karesiyle beklenen ortalama azalmadır; `std` adayın başlangıç GP SD'sidir. Ölçülen ve yinelenen noktalar çıkarılır; seçilenler arasında ölçekli 3D mesafede `length/4` asgari aralık tutulur. Sonuç, yalnız verilen ızgaraya ve seçili GP ayarlarına bağlıdır; fiziksel güvenli örnekleme planı, rota veya cihaz komutu değildir.

`anomalies`, dışarıda bırakılmış istasyon gözlemiyle GP tahmini arasında `|z|≥3` bulunan **model/veri uyuşmazlığı adaylarıdır**. Paydada fold'un latent SD'si ile bildirilen gürültünün birleşik SD'si kullanılır. Gerçek çevresel anomali, mevzuat eşiği veya doğrulanmış sensör hatası olarak sunulmaz; ayrı inceleme gerektirir. Ham kayıt silinmez veya kalite durumu değiştirilmez.

## UTC takvim özeti

`POST /research/timeline`, ortak seçim alanlarına `period="day|week|month|season|year"` ekler. Hafta pazartesi başlar; season açıkça Ocak/Nisan/Temmuz/Ekim başlangıçlı takvim çeyreğidir. Çerçeve aralıkları `[start,end)` şeklindedir; bitiş hariçtir. Dönen `start/end`, istek zaman aralığıyla kırpılır; `calendar_start/calendar_end` tam takvim sınırlarını taşır. Dahilî istek bitişi için dışlayıcı sınır bir mikrosaniye eklenerek hesaplanır; temsil edilemeyen en büyük zaman sınırı 422 olur. Böylece kısmi ay çerçevesini oynatmak seçimin dışındaki kayıtları getirmez. Genel istek `end` değeri dahilî kaldığından tam gece yarısı yalnız sonraki kovaya girer. Ham gözlem içeren en fazla 120 takvim kovası kabul edilir; daha ince/uzun seçim 413 olur. GP'nin 200 gözlem sınırı zaman özetine uygulanmaz; 10.000 ham kayıt sınırı korunur.

Her kovada görev/istasyon/hedef için son deneme seçildikten sonra kalite/koordinat süzülür. Aynı kovadaki yeni invalid kayıt önceki valid'i geri getirmez; sonraki kovadaki invalid kayıt önceki kovadaki geçerli geçmişi silmez. Son kalite review'ı bütün zaman özetine uygulanır; geçmişteki review durumunun as-of rekonstrüksiyonu değildir. Yalnız kabul edilmiş gözlemi olan kovalar döner. `frames` öğeleri `start/end/count/mean/min/max/std` taşır; SD örnek SD'sidir, tek gözlemde null. İstatistikler ölçümleri özetler; sürekli gölet alanının tarihsel rekonstrüksiyonu veya zaman interpolasyonu değildir.

## Doğrulama kapsamı

`backend/tests/test_research.py`: kapalı form GP ortalama/varyansı, ölçülen-yumuşatılmış ayrımı, yoğunlukla varyans azalması, çakışan konum ve sıfır gürültü, CV sızıntısı ve fiziksel istasyon grupları, bütünleşik varyans önerileri, WGS84 dönüşüm/köken mesafesi, gerçek PostgreSQL seçimi/retry/kaynak/kalite/koordinat sınırları ve UTC kova sınırları. Test komutu mevcut ayrı `aquatwin_test*` veritabanı kurallarıyla çalıştırılır. Sentetik test sonucu saha başarımı değildir; güncel çalıştırma kanıtı ana doğrulama kaydında ayrıca tutulur.

Teknik dayanaklar: [GP posterioru, RBF ve gürültü parametresi açıklaması](https://scikit-learn.org/stable/modules/generated/sklearn.gaussian_process.GaussianProcessRegressor.html), [NumPy Cholesky ayrışımı](https://numpy.org/doc/stable/reference/generated/numpy.linalg.cholesky.html). Uygulama sklearn kullanmaz; sabit çekirdeğin posteriorunu NumPy ile hesaplar ve kapalı form testleriyle denetler.
