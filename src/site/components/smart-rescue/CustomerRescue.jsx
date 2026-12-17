import React, { useEffect, useRef, useState, useId } from "react";
import {
  api,
  Icon,
  RescueMap,
  ISSUES,
  STEPS,
  fmt,
  phoneLink,
  usePolling,
} from "./shared.jsx";
import "./rescue.css";
const titleSteps = [
  "Đã gửi yêu cầu",
  "Đã tiếp nhận",
  "Đang di chuyển đến bạn",
  "Đã đến vị trí",
  "Hoàn thành cứu hộ",
];
const issueIcons = {
  no_start: "engine",
  flat_tire: "tire",
  breakdown: "car",
  accident: "accident",
  other: "more",
};
const randomToken = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
const terminal = (x) => ["completed", "cancelled"].includes(x);
function getSaved(key) {
  try {
    return JSON.parse(sessionStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}
function store(key, v) {
  try {
    if (v) sessionStorage.setItem(key, JSON.stringify(v));
    else sessionStorage.removeItem(key);
  } catch {}
}
function Turnstile({ siteKey, onToken }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!siteKey || !ref.current) return;
    let cancelled = false,
      id;
    const render = () => {
      if (!cancelled && ref.current && window.turnstile)
        id = window.turnstile.render(ref.current, {
          sitekey: siteKey,
          callback: onToken,
          "expired-callback": () => onToken(""),
          "error-callback": () => onToken(""),
        });
    };
    if (window.turnstile) render();
    else {
      let s = document.querySelector("script[data-sr-turnstile]");
      if (!s) {
        s = document.createElement("script");
        s.src =
          "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        s.async = true;
        s.dataset.srTurnstile = "1";
        document.head.appendChild(s);
      }
      s.addEventListener("load", render, { once: true });
    }
    return () => {
      cancelled = true;
      if (id !== undefined) window.turnstile?.remove(id);
    };
  }, [siteKey]);
  return <div ref={ref} />;
}
export default function CustomerRescue({
  apiBase = "/api/customer",
  hotline = "",
  demo = true,
  initialOpen = false,
}) {
  const key = "vq-smart-rescue:" + apiBase,
    dialogId = useId();
  const [open, setOpen] = useState(initialOpen),
    [cfg, setCfg] = useState(null),
    [pos, setPos] = useState(null),
    [issue, setIssue] = useState(""),
    [phone, setPhone] = useState(""),
    [address, setAddress] = useState(""),
    [desc, setDesc] = useState(""),
    [consent, setConsent] = useState(false),
    [turnstile, setTurnstile] = useState(""),
    [captchaKey, setCaptchaKey] = useState(0),
    [busy, setBusy] = useState(false),
    [locating, setLocating] = useState(false),
    [error, setError] = useState(""),
    [geoError, setGeoError] = useState(""),
    [saved, setSaved] = useState(() => getSaved(key)),
    [current, setCurrent] = useState(null);
  const dialog = useRef(null),
    launcher = useRef(null),
    token = useRef(null),
    submitted = useRef(null),
    gpsGeneration = useRef(0),
    locationAttempt = useRef(false);
  function gps() {
    setGeoError("");
    if (!navigator.geolocation) {
      setGeoError("Thiết bị không hỗ trợ GPS. Hãy chọn điểm trên bản đồ.");
      return;
    }
    setLocating(true);
    const generation = ++gpsGeneration.current;
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (generation !== gpsGeneration.current) return;
        setPos({
          latitude: p.coords.latitude,
          longitude: p.coords.longitude,
          accuracy: p.coords.accuracy,
        });
        setLocating(false);
      },
      () => {
        if (generation !== gpsGeneration.current) return;
        setLocating(false);
        setGeoError("GPS chưa khả dụng. Chọn vị trí trên bản đồ.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  }
  useEffect(() => {
    if (!open) {
      locationAttempt.current = false;
      gpsGeneration.current++;
      setLocating(false);
      return;
    }
    let live = true;
    api(apiBase + "/config")
      .then((x) => {
        if (live) setCfg(x);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    if (!saved && !locationAttempt.current) {
      locationAttempt.current = true;
      gps();
    }
    return () => {
      live = false;
    };
  }, [open, apiBase, !!saved]);
  useEffect(() => {
    if (open && dialog.current && !dialog.current.open)
      dialog.current.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);
  async function refresh() {
    if (!saved) return;
    try {
      const x = await api(apiBase + "/requests/" + saved.id, {
        token: saved.token,
      });
      setCurrent(x);
      setError("");
    } catch (e) {
      setError(e.message);
      if (e.status === 404) {
        store(key, null);
        setSaved(null);
        setCurrent(null);
      }
    }
  }
  useEffect(() => {
    if (open && saved) refresh();
  }, [open, saved?.id]);
  usePolling(refresh, 6000, open && !!saved && !terminal(current?.status));
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (!pos || !issue || !consent) {
      setError("Hãy chọn vị trí, tình trạng xe và đồng ý chia sẻ thông tin.");
      return;
    }
    if (!cfg) {
      setError("Hệ thống chưa kết nối.");
      return;
    }
    if (cfg.turnstileSiteKey && !turnstile) {
      setError("Vui lòng hoàn thành xác minh chống spam.");
      return;
    }
    const data = {
      ...pos,
      issue,
      phone,
      address,
      description: desc,
      consent: true,
    };
    const fingerprint = JSON.stringify(data);
    if (submitted.current && submitted.current !== fingerprint) {
      setError(
        "Lần gửi trước chưa xác định kết quả. Hãy gửi lại đúng thông tin cũ để tránh tạo yêu cầu trùng.",
      );
      return;
    }
    token.current ??= randomToken();
    submitted.current = fingerprint;
    setBusy(true);
    try {
      const x = await api(apiBase + "/requests", {
        method: "POST",
        data: {
          ...data,
          trackingToken: token.current,
          turnstileToken: turnstile,
        },
      });
      const tracking = { id: x.id, token: token.current };
      store(key, tracking);
      setSaved(tracking);
      setCurrent(x);
      token.current = null;
      submitted.current = null;
      setPhone("");
      setDesc("");
      setAddress("");
      setPos(null);
      setIssue("");
      setConsent(false);
    } catch (e) {
      setError(e.message);
      if (e.status && e.status < 500 && e.status !== 409) {
        token.current = null;
        submitted.current = null;
      }
      setTurnstile("");
      setCaptchaKey((x) => x + 1);
    } finally {
      setBusy(false);
    }
  }
  async function cancel() {
    if (
      !saved ||
      !current ||
      !window.confirm("Bạn muốn hủy yêu cầu cứu hộ này?")
    )
      return;
    setBusy(true);
    try {
      const x = await api(apiBase + "/requests/" + saved.id + "/cancel", {
        method: "POST",
        token: saved.token,
        data: { version: current.version },
      });
      setCurrent(x);
      setError("");
    } catch (e) {
      setError(e.message);
      await refresh();
    } finally {
      setBusy(false);
    }
  }
  function reset() {
    store(key, null);
    setSaved(null);
    setCurrent(null);
    setError("");
    locationAttempt.current = false;
    gps();
  }
  const fallback = cfg?.hotline || hotline;
  const isDemo = cfg?.demo ?? demo;
  const idx = STEPS.indexOf(current?.status);
  return (
    <div className="sr-root">
      <button
        ref={launcher}
        className="sr-launcher"
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
      >
        <Icon name="truck" size={35} />
        <span>
          CỨU HỘ
          <br />
          24/7
        </span>
        {saved && !terminal(current?.status) && <i className="sr-launch-dot" />}
      </button>
      <dialog
        ref={dialog}
        className={
          "sr-dialog " + (saved ? "sr-tracking-dialog" : "sr-request-dialog")
        }
        aria-labelledby={dialogId}
        onCancel={(e) => {
          e.preventDefault();
          setOpen(false);
        }}
        onClose={() => {
          setOpen(false);
          launcher.current?.focus();
        }}
      >
        {open && (
          <>
            <header className="sr-dialog-head">
              <Icon name="truck" size={30} />
              <h2 id={dialogId}>
                {saved ? "Yêu cầu cứu hộ của bạn" : "Yêu cầu cứu hộ ô tô"}
              </h2>
              <button
                type="button"
                aria-label="Đóng"
                className="sr-icon-btn"
                onClick={() => setOpen(false)}
              >
                <Icon name="close" />
              </button>
            </header>
            <div className="sr-dialog-body">
              {isDemo && (
                <div className="sr-demo-notice">
                  Demo · Chỉ nhập dữ liệu kiểm thử, không điều phối cứu hộ thật.
                </div>
              )}
              {error && (
                <p className="sr-alert" role="alert">
                  {error}
                </p>
              )}
              {saved ? (
                <>
                  {current ? (
                    <>
                      <div
                        className={
                          "sr-success " +
                          (current.status === "cancelled" ? "sr-cancelled" : "")
                        }
                      >
                        <span className="sr-circle">
                          <Icon
                            name={
                              current.status === "cancelled" ? "close" : "check"
                            }
                            size={24}
                          />
                        </span>
                        <div>
                          <b>
                            {current.status === "cancelled"
                              ? "Yêu cầu đã hủy"
                              : "Đã gửi yêu cầu thành công!"}
                          </b>
                          <p>
                            Mã yêu cầu: <strong>#{current.code}</strong>
                          </p>
                        </div>
                      </div>
                      <p>
                        {current.status === "pending"
                          ? "Yêu cầu đã được lưu. Vui lòng chờ nhân viên tiếp nhận."
                          : current.status === "cancelled"
                            ? "Yêu cầu đã đóng."
                            : "Theo dõi tiến độ xử lý của nhân viên bên dưới."}
                      </p>
                      {current.status !== "cancelled" && (
                        <ol className="sr-timeline">
                          {titleSteps.map((label, i) => {
                            const event = current.history?.find(
                              (h) => h.status === STEPS[i],
                            );
                            return (
                              <li
                                key={label}
                                className={
                                  i < idx ||
                                  (i === idx && (idx === 0 || idx === 4))
                                    ? "done"
                                    : i === idx
                                      ? "current"
                                      : ""
                                }
                              >
                                <span className="sr-step-dot">
                                  {i < idx ||
                                  (i === idx && (idx === 0 || idx === 4)) ? (
                                    <Icon name="check" size={15} />
                                  ) : null}
                                </span>
                                <div>
                                  <b>{label}</b>
                                  {event && (
                                    <small>{fmt(event.createdAt)}</small>
                                  )}
                                </div>
                              </li>
                            );
                          })}
                        </ol>
                      )}
                      <section className="sr-support">
                        <h3>
                          <Icon name="car" /> Thông tin hỗ trợ
                        </h3>
                        {current.teamName ? (
                          <p>
                            <Icon name="team" /> {current.teamName}
                          </p>
                        ) : (
                          <p>Đội cứu hộ: Chờ phân công</p>
                        )}
                        {(current.teamPhone || fallback) && (
                          <div className="sr-support-phone">
                            <span>
                              <Icon name="phone" />
                              <b>{current.teamPhone || fallback}</b>
                            </span>
                            <a
                              className="sr-blue sr-btn"
                              href={phoneLink(current.teamPhone || fallback)}
                            >
                              <Icon name="phone" size={16} /> Gọi ngay
                            </a>
                          </div>
                        )}
                        {current.etaMinutes && (
                          <p>
                            <Icon name="clock" /> Thời gian dự kiến:{" "}
                            {current.etaMinutes} phút (nhân viên cập nhật)
                          </p>
                        )}
                      </section>
                      {current.status === "pending" && (
                        <button
                          className="sr-btn sr-secondary sr-wide"
                          disabled={busy}
                          onClick={cancel}
                        >
                          <Icon name="close" /> Hủy yêu cầu
                        </button>
                      )}
                      {terminal(current.status) && (
                        <button
                          className="sr-btn sr-red sr-wide"
                          onClick={reset}
                        >
                          Tạo yêu cầu mới
                        </button>
                      )}
                      {!terminal(current.status) &&
                        current.status !== "pending" && (
                          <p className="sr-muted">
                            Liên hệ nhân viên để thay đổi hoặc hủy yêu cầu đã
                            tiếp nhận.
                          </p>
                        )}
                    </>
                  ) : (
                    <p role="status">
                      Đang tải yêu cầu…{" "}
                      <button className="sr-link" onClick={refresh}>
                        Tải lại
                      </button>
                    </p>
                  )}
                </>
              ) : (
                <form onSubmit={submit}>
                  <p className="sr-intro">
                    Xác định vị trí, thông tin sự cố để chúng tôi hỗ trợ nhanh
                    nhất.
                  </p>
                  <div className="sr-form-steps">
                    <b>
                      <span>1</span> Thông tin yêu cầu
                    </b>
                    <span className="sr-arrow">⟶</span>
                    <span>
                      <i>2</i> Gửi yêu cầu
                    </span>
                  </div>
                  <div className="sr-map-section">
                    <RescueMap
                      point={pos}
                      accuracy={pos?.accuracy}
                      onPoint={(p) => {
                        gpsGeneration.current++;
                        setLocating(false);
                        setPos(p);
                        setGeoError("");
                      }}
                      config={cfg}
                      height={152}
                    />
                    <button
                      type="button"
                      className="sr-locate"
                      onClick={gps}
                      disabled={locating}
                      aria-label="Lấy lại vị trí GPS"
                    >
                      <Icon name="target" size={24} />
                    </button>
                  </div>
                  <div className="sr-address">
                    <Icon name="pin" size={25} />
                    <div className="sr-address-content">
                      <div className="sr-address-title">
                        <b>
                          {pos?.accuracy != null
                            ? "Địa chỉ hiện tại (GPS)"
                            : "Vị trí cứu hộ"}
                        </b>
                        <button
                          type="button"
                          className="sr-link"
                          onClick={() =>
                            dialog.current
                              ?.querySelector("[name=address]")
                              ?.focus()
                          }
                        >
                          <Icon name="edit" size={15} /> Chỉnh sửa
                        </button>
                      </div>
                      <input
                        className="sr-address-input"
                        aria-label="Địa chỉ hoặc mốc nhận biết"
                        name="address"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        maxLength={300}
                        placeholder="Nhập tên đường, số nhà hoặc mốc gần bạn"
                      />
                      <small
                        role="status"
                        className={geoError ? "sr-geo-error" : ""}
                      >
                        {locating
                          ? "Đang xác định vị trí GPS…"
                          : geoError ||
                            (!pos
                              ? "Chạm bản đồ để chọn vị trí"
                              : `${pos.latitude.toFixed(5)}, ${pos.longitude.toFixed(5)}${pos.accuracy != null ? ` · Sai số khoảng ${Math.round(pos.accuracy)} m` : ""}`)}
                      </small>
                    </div>
                  </div>
                  <fieldset className="sr-issues">
                    <legend>Xe của bạn đang gặp vấn đề gì?</legend>
                    <div className="sr-issue-grid">
                      {Object.entries(ISSUES).map(([k, v]) => (
                        <button
                          type="button"
                          aria-pressed={issue === k}
                          key={k}
                          className={issue === k ? "selected" : ""}
                          onClick={() => setIssue(k)}
                        >
                          <Icon name={issueIcons[k]} size={26} />
                          <span>{v}</span>
                          {issue === k && (
                            <i>
                              <Icon name="check" size={13} />
                            </i>
                          )}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  <label className="sr-field">
                    Số điện thoại liên hệ <em>*</em>
                    <span className="sr-input-icon">
                      <Icon name="phone" />
                      <input
                        required
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        placeholder="Nhập số điện thoại"
                        maxLength={32}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                      />
                    </span>
                  </label>
                  <label className="sr-field">
                    Mô tả thêm <small>(tùy chọn)</small>
                    <textarea
                      rows={2}
                      maxLength={1000}
                      placeholder="Mô tả tình trạng xe và vị trí đang dừng…"
                      value={desc}
                      onChange={(e) => setDesc(e.target.value)}
                    />
                  </label>
                  <label className="sr-consent">
                    <input
                      type="checkbox"
                      required
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                    />
                    <span>
                      Tôi đồng ý chia sẻ vị trí và số điện thoại để xử lý cứu
                      hộ. Bản đồ do bên thứ ba cung cấp.
                    </span>
                  </label>
                  {cfg?.turnstileSiteKey && (
                    <Turnstile
                      key={captchaKey}
                      siteKey={cfg.turnstileSiteKey}
                      onToken={setTurnstile}
                    />
                  )}
                  <button
                    className="sr-btn sr-red sr-wide"
                    disabled={busy || !cfg}
                    type="submit"
                  >
                    <Icon name="send" size={23} />
                    {busy ? "ĐANG GỬI…" : "GỬI YÊU CẦU CỨU HỘ"}
                  </button>
                </form>
              )}
              {fallback && (
                <a className="sr-hotline" href={phoneLink(fallback)}>
                  <Icon name="phone" /> Gọi hotline: {fallback}
                </a>
              )}
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
