import { isEnglish, trEn } from "./language.js";

// Turkish for explanations the API is known to send. Any other text is shown unchanged.
const turkish = new Map([
  ["Invalid operator password", "Operatör parolası yanlış."],
  ["Operator login is not configured", "Bu sunucuda operatör girişi ayarlanmamış."],
  ["Operator login required", "Operatör oturumu kapanmış. Yeniden giriş yapın."],
  ["Invalid CSRF token", "Oturum doğrulanamadı. Sayfayı yenileyip yeniden giriş yapın."],
  ["Operator request origin is not allowed", "Sunucu bu adresten operatör girişine izin vermiyor."],
  ["Mission not found", "Görev bulunamadı."],
  ["Mission ID already has different content", "Bu görev kimliği başka bir içerikle kayıtlı."],
  ["Plan changed; reload before editing", "Plan bu arada değişti. Düzenlemeden önce yeniden yükleyin."],
  ["Plan is locked by measurements or a reserved simulation; create a new mission", "Plan kilitli: ölçüm veya ayrılmış simülasyon var. Yeni görev oluşturun."],
  ["Device plans cannot use the schematic demo-pond-v1 reference", "Cihaz görevinde şematik demo-pond-v1 referansı kullanılamaz."],
  ["Measurement not found", "Ölçüm bulunamadı."],
  ["Calibration not found", "Kalibrasyon kaydı bulunamadı."],
  ["Calibration ID has different content", "Bu kalibrasyon kimliği başka bir içerikle kayıtlı."],
  ["An implausible value cannot be marked valid", "Olası sınırların dışındaki bir değer geçerli sayılamaz."],
  ["Request contains a value the database cannot store", "Girilen metinde kaydedilemeyen bir karakter var."],
  ["Quality review changed; reload before saving", "Kalite değerlendirmesi bu arada değişti. Kaydetmeden önce yeniden yükleyin."],
  ["One or more selected missions do not exist", "Seçilen görevlerden en az biri bulunamadı."],
  ["Research cannot combine simulated and device missions", "Sentetik görevler ile cihaz görevleri birlikte hesaplanamaz."],
  ["Narrow the time/mission selection (more than 10000 raw measurements)", "Seçimde 10.000'den fazla ham ölçüm var. Tarih aralığını veya görevleri daraltın."],
  ["Narrow the selection (more than 1000 GP observations)", "Bu dönemde 1000'den fazla ölçüm var. Daha kısa dönem seçin veya görevleri azaltın."],
  ["More than 120 observed calendar bins; choose a coarser period or narrower dates", "120'den fazla dönem oluştu. Daha uzun dönem veya daha dar tarih aralığı seçin."],
  ["Selected observations exceed the research numeric limits; narrow/review the selection", "Seçilen ölçümler hesap sınırlarını aşıyor. Seçimi daraltın veya ölçümleri gözden geçirin."],
  ["Research calculation exceeded finite numeric limits; adjust the selection/settings", "Hesap sayısal sınırları aştı. Seçimi veya model ayarlarını değiştirin."],
  ["GP calculation is numerically unstable; review observations/settings", "GP hesabı sayısal olarak kararsız. Ölçümleri ve model ayarlarını gözden geçirin."],
]);

export const serverMessage = (text) => (isEnglish() ? text : turkish.get(text) ?? text);

// Notes written by this project's own sample senders. The stored record keeps its original text.
const sampleNotes = new Map([
  ["Synthetic fixture; not a field validation.", "Sentetik örnek; saha doğrulaması değildir."],
  ["Synthetic fixture, not field validation", "Sentetik örnek; saha doğrulaması değildir."],
  ["Synthetic fixture; quality/calibration must be reviewed", "Sentetik örnek; kalite ve kalibrasyon incelenmelidir."],
  ["Synthetic research fixture; valid is a fixture label, not a calibration or field validation.", "Sentetik araştırma örneği. “Geçerli” yalnızca örnek etiketidir; kalibrasyon veya saha doğrulaması değildir."],
  ["Synthetic research fixture; valid is a fixture label, not a calibration or field validation. Deliberate synthetic DO model outlier.", "Sentetik araştırma örneği; oksijen değeri modeli sınamak için bilerek aykırı seçildi. Kalibrasyon veya saha doğrulaması değildir."],
  ["Synthetic one-shot telemetry fixture", "Tek seferlik sentetik cihaz bildirimi"],
  ["Synthetic replay", "Sentetik görev kaydı"],
  ["Synthetic retraction", "Sentetik toplama kaydı"],
]);
export const recordNote = (text) => (isEnglish() ? text : sampleNotes.get(text) ?? text);

// fetch, except that an unreachable server is explained instead of the browser's own error text.
export async function serverFetch(url, options) {
  try {
    return await fetch(url, options);
  } catch (error) {
    if (error instanceof TypeError)
      throw new Error(trEn("Sunucuya ulaşılamadı.", "The server could not be reached."));
    throw error;
  }
}
