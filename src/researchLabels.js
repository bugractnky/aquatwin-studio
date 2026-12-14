import { isEnglish, trEn } from "./language.js";

// Match only known server explanations. Preserve unknown text and exported data.
const explanations = new Map([
  ["Fixed unit-amplitude RBF GP; train-only mean/SD normalization (one-unit amplitude for constant folds), no hyperparameter optimization. gp_noise is normalized observation-noise SD; Cholesky jitter is 1e-10.", "GP, birim genlikli sabit RBF çekirdeği kullanır. Ortalama ve standart sapma yalnızca eğitim verilerinden hesaplanır. Sabit eğitim kümelerinde genlik 1 alınır. Hiperparametreler optimize edilmez. gp_noise normalize gözlem gürültüsünün standart sapmasıdır. Cholesky düzeltmesi 1e-10 değerindedir."],
  ["GP uses all selected observations; outputs are masked outside the nearest-support radius. IDW uses radius-local neighbors. Radius is not a pond boundary or confidence guarantee.", "GP seçilen tüm gözlemleri kullanır. En yakın gözlem destek yarıçapının dışındaysa tahmin gizlenir. IDW yalnızca yarıçap içindeki komşuları kullanır. Yarıçap gölet sınırını göstermez ve güven garantisi vermez."],
  ["Prediction SD and 95% intervals are conditional latent-model uncertainty, not calibrated field confidence. CV intervals include declared noise; anomalies are model/data discrepancy candidates, not environmental diagnoses.", "Tahmin standart sapması ve %95 aralıkları model varsayımlarına bağlıdır. Sahada kalibre edilmemiştir. Çapraz doğrulama aralıkları beyan edilen gürültüyü içerir. Anomaliler, incelenmesi gereken model ve veri uyuşmazlıklarıdır."],
  ["Selections may combine explicitly chosen same-source missions; station CV withholds all selected times/depths of a station, not an independent future-time validation.", "Aynı kaynaktan seçilmiş görevler birleştirilebilir. İstasyon bazlı çapraz doğrulama, bir istasyonun seçilen tüm zaman ve derinliklerini dışarıda bırakır. Bu yöntem gelecekteki ölçümleri bağımsız olarak doğrulamaz."],
  ["Recommendations concern only supplied candidates, do not assess pond boundary, bathymetry, hazards, route feasibility or physical sampling safety, and issue no device commands.", "Öneriler yalnızca verilen adayları kapsar. Gölet sınırı, batimetri, tehlikeler, rota uygunluğu ve örnekleme güvenliği değerlendirilmez. Cihazlara komut gönderilmez."],
  ["WGS84 ENU requires an explicit origin, assumes ellipsoid height zero and is restricted to 5 km. Tangent-plane coordinates are not surveyed bathymetry or verified field GNSS accuracy.", "WGS84 ENU için başlangıç noktası belirtilmelidir. Elipsoit yüksekliği sıfır varsayılır ve mesafe 5 km ile sınırlıdır. Teğet düzlem koordinatları saha batimetrisini veya GNSS doğruluğunu kanıtlamaz."],
  ["UTC calendar bins: day; Monday-start week; month; Jan/Apr/Jul/Oct quarter (season); calendar year. Frame end is exclusive; the overall request end is inclusive.", "UTC takvim dönemleri gün, pazartesi başlayan hafta, ay, ocak/nisan/temmuz/ekim başlangıçlı çeyrek ve yıldır. Dönem bitişi hariç, sorgu bitişi dahildir."],
  ["Only nonempty accepted-observation bins are returned. Within each bin choose the latest attempt per mission/station/target before parameter, review quality and coordinate filtering; invalid latest attempts do not resurrect earlier valid ones.", "Yalnızca kabul edilmiş gözlem içeren dönemler döner. Her dönemde görev, istasyon ve hedef başına son deneme seçilir. Ardından parametre, kalite ve koordinat filtreleri uygulanır. Son deneme geçersizse eski denemeye dönülmez."],
  ["Statistics summarize accepted observations, not a reconstructed continuous pond state, temporal interpolation or field-validated seasonal inference. SD is sample SD; one observation has no SD.", "İstatistikler kabul edilen gözlemleri özetler. Sürekli gölet durumu, zamansal interpolasyon veya sahada doğrulanmış mevsimsel çıkarım sunmaz. Örnek standart sapması tek gözlem için hesaplanamaz."],
  ["At most 24 same-source missions, 10000 raw rows and 120 observed bins. GNSS ENU needs explicit origin within 5 km; no surveyed bathymetry is inferred.", "En çok 24 aynı kaynaklı görev, 10.000 ham satır ve 120 gözlem dönemi kullanılabilir. GNSS ENU için 5 km içinde bir başlangıç noktası gerekir. Batimetri çıkarılmaz."],
  ["Held-out station residual exceeds 3 model predictive SD; investigate model/data discrepancy, not a confirmed environmental alert.", "Dışarıda bırakılan istasyondaki hata, model tahmininin üç standart sapmasını aşıyor. Model ve veri uyumunu inceleyin. Bu bulgu doğrulanmış bir çevresel alarm değildir."],
]);

export function researchExplanation(text) {
  return isEnglish() ? text : explanations.get(text) ?? text;
}

export function exclusionLabel(key) {
  switch (key) {
    case "parameter_missing": return trEn("Eksik parametre", "Missing parameter");
    case "quality": return trEn("Kalite", "Quality");
    case "coordinate_reference": return trEn("Koordinat referansı", "Coordinate reference");
    case "outside_origin": return trEn("Başlangıç noktasından çok uzak", "Outside origin range");
    default: return key;
  }
}
