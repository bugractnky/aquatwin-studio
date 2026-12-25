# Ölçüm sözleşmesi v1

`POST /api/v1/missions`: UUID `id`, `name` (1–120 karakter), `source` (`simulated`/`device`).

`POST /api/v1/measurements`: aşağıdaki alanlar. Yazma işlemleri `Authorization: Bearer <AQUATWIN_INGEST_TOKEN>` ister. JSON şeması `/docs` içinde.

| Alan | Anlam |
| --- | --- |
| schema_version | Sabit `1` |
| id / mission_id | UUID; ölçüm kimliği tekrar gönderimde değişmez |
| device_id / station_id | Cihaz ve istasyon adı; cihaz modeli varsayılmaz |
| source | Görev kaynağıyla aynı olmalı |
| measured_at | Saat dilimli ISO tarih; UTC olarak saklanır |
| target_depth_m / actual_depth_m | Hedef ve ölçülen derinlik, pozitif aşağı yön, metre |
| position | `latitude`, `longitude` birlikte; isteğe bağlı `accuracy_m`. `local_x_m`, `local_north_m`, `reference_id` birlikte. En az bir konum biçimi gerekir. |
| parameters | En az bir `temp`, `ph`, `do`, `ec`. Her biri `value`, `unit`, `sensor_id` içerir. |
| quality / quality_reason | `unreviewed`, `valid`, `unstable`, `invalid`; gerekçe zorunlu |
| calibration_id | İsteğe bağlı; kalibrasyon yapıldığını varsaymaz |
| raw_samples | İsteğe bağlı ham değerler; her öğe göreli `offset_s` ve `parameters` içerir |
| received_at | Sunucunun atadığı UTC tarih, istemci göndermez |

Birimler: temp=`degC`, ph=`1`, do=`mg/L`, ec=`uS/cm`. Sayılar sonlu olmalıdır. GNSS `accuracy_m` isteğe bağlıdır; konum için en az enlem/boylam çifti veya referanslı yerel koordinatlar gerekir. `actual_depth_m` zorunludur: bilinmiyorsa bu ilk sözleşmede hedef derinlikten türetilerek ölçüm gönderilmez; cihaz adaptörü veri eksikliğini ayrıca ele almalıdır. Buradaki `actual_depth_m` sensörün ölçüm derinliğidir, gölet taban derinliği değildir.

2026-12-25'te bulanıklık (`turb`, NTU) kapsamdan çıkarıldı. `schema_version` 1 kalır, ancak `turb` içeren yeni ölçüm veya kalibrasyon 422 alır. Daha önce saklanan kayıtlar değiştirilmez: API özgün içeriği döndürür, ekranlar ve CSV `turb` değerini göstermez, kalite değerlendirmesi yalnız desteklenen dört parametreyi kapsar.


Değer sınırları: temp −5–60 °C, ph 0–14, do 0–50 mg/L, ec 0–100000 µS/cm. Bunlar arızalı okumayı yakalayan geniş sınırlardır, sensör özelliği değildir. Sınır dışındaki `parameters` değeri yalnız `quality=invalid` ile saklanır, aksi halde 422 döner; kalite incelemesinde de `valid` sayılamaz. Ham örneklerin değerleri kanıt olarak sınırlanmaz.

`source=device` ölçümlerinde `measured_at` sunucu saatinden 30 saniyeden fazla ileride olamaz ve `demo-pond-v1` referansı kullanılamaz (422). Sentetik görevler ileri tarih taşıyabilir. Daha önce saklanmış aynı kaydın tekrar gönderimi bu iki kontrole takılmaz. PostgreSQL'in saklayamadığı metin (ör. NUL karakteri) 422 alır.

Aynı ölçüm kimliği + aynı normalize içerik → 200; yeni kayıt → 201; aynı kimlik + farklı içerik → 409. Bilinmeyen görev → 404. Uyumsuz kaynak → 409. Hatalı JSON/alan/birim → 422.

`GET /api/v1/missions` ve `GET /api/v1/measurements?mission_id=...&limit=100&offset=0` kalıcı kayıtları döndürür. İkinci yanıt `items`, `total`, `limit`, `offset` içerir. Sayfalama sırası ölçüm zamanı ve UUID'dir.

İlk sürümde doğrudan ölçümler saklanır; interpolasyon sonuçları ölçüm tablosuna yazılmaz. 3D sahne `demo-pond-v1` referanslı kayıtları gösterebilir; bu referans gerçek GNSS veya batimetri değildir.
