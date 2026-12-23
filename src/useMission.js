import { trEn, isEnglish } from "./language.js";
import { useEffect, useRef, useState } from "react";
import {
  INITIAL_RECORDS,
  initialMission,
  advanceMission,
  PHASES,
  validateSaved,
} from "./model.js";
const KEY = "aquatwin-session-v2",
  SPEED_KEY = "aquatwin-demo-speed";
export const SPEEDS = [1, 3, 8];
function savedSpeed() {
  try {
    const value = Number(localStorage.getItem(SPEED_KEY));
    return SPEEDS.includes(value) ? value : 1;
  } catch {
    return 1;
  }
}
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? validateSaved(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}
export function useMission() {
  const [saved] = useState(load),
    [mission, setMission] = useState(() => saved?.mission || initialMission()),
    [records, setRecords] = useState(() => saved?.records || INITIAL_RECORDS),
    [running, setRunning] = useState(false),
    [speed, setSpeed] = useState(savedSpeed),
    [scenario, setScenario] = useState("normal"),
    [lastPacket, setLastPacket] = useState(Date.now()),
    [clock, setClock] = useState(Date.now()),
    [storageError, setStorageError] = useState(""),
    [logs, setLogs] = useState(() => [
      {
        id: 0,
        time: new Date().toLocaleTimeString(trEn("tr-TR", "en-GB")),
        text: () => saved
          ? saved.mission.completed
            ? trEn("Tamamlanan demo geri yüklendi; kayıtlar korundu.", "Completed demo restored; records preserved.")
            : trEn("Yerel görev geri yüklendi; güvenli şekilde duraklatıldı.", "Local mission restored and safely paused.")
          : trEn("Demo hazır. S01 ve S02 için 6 başlangıç ölçümü var.", "Demo ready. Six initial measurements are available for S01 and S02."),
      },
    ]);
  const state = useRef(mission);
  state.current = mission;
  const snapshot = useRef({ mission, records });
  snapshot.current = { mission, records };
  const log = (text) =>
    setLogs((prev) =>
      [
        {
          id: Date.now() + Math.random(),
          time: new Date().toLocaleTimeString(trEn("tr-TR", "en-GB")),
          text,
        },
        ...prev,
      ].slice(0, 40),
    );
  const setState = (next) => {
    state.current = next;
    setMission(next);
  };
  useEffect(() => {
    const timer = setInterval(() => {
      setClock(Date.now());
      if (scenario !== "link") setLastPacket(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [scenario]);
  useEffect(() => {
    if (!running || scenario === "link" || scenario === "winch") return;
    let previous = performance.now();
    const timer = setInterval(() => {
      const now = performance.now(),
        dt = Math.min(0.3, (now - previous) / 1000) * speed;
      previous = now;
      const old = state.current,
        result = advanceMission(old, dt, scenario);
      setState(result.state);
      if (old.phase !== result.state.phase) log(() => PHASES[result.state.phase]);
      if (result.record) {
        setRecords((prev) => [...prev, result.record]);
        log(() =>
          (isEnglish() ? `${result.record.station} · ${result.record.depth} m: ${result.record.quality === "ok" ? "measurement accepted" : "unstable measurement, excluded from model"}.` : `${result.record.station} · ${result.record.depth} m: ${result.record.quality === "ok" ? "ölçüm kabul edildi" : "kararsız ölçüm, modelden çıkarıldı"}.`),
        );
      }
      if (result.state.phase === "review" || result.state.completed) {
        setRunning(false);
        if (result.state.phase === "review") setScenario("normal");
      }
    }, 100);
    return () => clearInterval(timer);
  }, [running, speed, scenario]);
  useEffect(() => {
    const save = () => {
      try {
        localStorage.setItem(
          KEY,
          JSON.stringify({ version: 2, ...snapshot.current }),
        );
        setStorageError("");
      } catch {
        setStorageError(
          trEn("Tarayıcıya kaydedilemiyor. Kayıtları CSV olarak indirin.", "Unable to save in this browser. Download the records as CSV."),
        );
      }
    };
    save();
    const timer = setInterval(save, 1000);
    window.addEventListener("pagehide", save);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pagehide", save);
    };
  }, []);
  function chooseSpeed(value) {
    setSpeed(value);
    try {
      localStorage.setItem(SPEED_KEY, value);
    } catch {
      // The choice still applies until the page is reloaded.
    }
  }
  function toggle() {
    if (
      mission.completed ||
      mission.phase === "review" ||
      scenario === "link" ||
      scenario === "winch"
    )
      return;
    log(() => running ? trEn("Demo duraklatıldı.", "Demo paused.") : trEn("Demo sürdürülüyor.", "Demo resuming."));
    setRunning((v) => !v);
  }
  function changeScenario(value) {
    setScenario(value);
    if (value === "link" || value === "winch") {
      setRunning(false);
      log(() =>
        value === "link"
          ? trEn("Demo: telemetri bağlantısı kesildi. Son değerler donduruldu.", "Demo: telemetry connection lost. Last values frozen.")
          : trEn("Demo: vinç hata durumuna geçti; görev durduruldu.", "Demo: winch fault; mission stopped."),
      );
    } else
      log(() =>
        value === "unstable"
          ? trEn("Bir sonraki ölçüm kararsız olacak.", "The next measurement will be unstable.")
          : trEn("Demo normal duruma getirildi.", "Demo returned to normal."),
      );
  }
  function recover() {
    setScenario("normal");
    setLastPacket(Date.now());
    log(() =>
      trEn("Demo hata durumu giderildi. Devam etmek için kullanıcı komutu bekleniyor.", "Demo fault cleared. Waiting for the user to resume."),
    );
  }
  function retry() {
    setState({ ...state.current, phase: "settling", progress: 0 });
    setScenario("normal");
    setRunning(true);
    log(() => trEn("Aynı derinlikte tekrar ölçüm başlatıldı. Önceki kayıt korunuyor.", "Measurement restarted at the same depth. The previous record is preserved."));
  }
  function reset() {
    setRunning(false);
    setScenario("normal");
    setRecords(INITIAL_RECORDS);
    setState(initialMission());
    log(() => trEn("Yeni demo başlatıldı. Önceki demo kayıtları sıfırlandı.", "New demo started. Previous demo records cleared."));
  }
  function abort() {
    setState({
      ...state.current,
      aborted: true,
      phase: "retracting",
      progress: 0,
    });
    setScenario("normal");
    setRunning(true);
    log(() => trEn("Demo erken bitiriliyor. Sensör toplandıktan sonra görev sona erecek.", "Ending the demo early. The mission ends after the sensor is retracted."));
  }
  return {
    mission,
    records,
    running,
    speed,
    setSpeed: chooseSpeed,
    scenario,
    changeScenario,
    lastPacket,
    age: Math.max(0, Math.floor((clock - lastPacket) / 1000)),
    storageError,
    logs,
    toggle,
    recover,
    retry,
    reset,
    abort,
  };
}
