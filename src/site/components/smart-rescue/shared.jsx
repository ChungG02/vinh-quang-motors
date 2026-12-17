import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
export const ISSUES = {
  no_start: "Xe không khởi động được",
  flat_tire: "Thủng lốp, nổ lốp",
  breakdown: "Xe chết máy giữa đường",
  accident: "Xe gặp tai nạn",
  other: "Sự cố khác",
};
export const STATUS = {
  pending: "Mới",
  accepted: "Đã tiếp nhận",
  on_the_way: "Đang di chuyển",
  arrived: "Đã đến vị trí",
  completed: "Hoàn thành",
  cancelled: "Đã hủy",
};
export const STEPS = [
  "pending",
  "accepted",
  "on_the_way",
  "arrived",
  "completed",
];
export const fmt = (t) =>
  t
    ? new Date(t).toLocaleString("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
      })
    : "—";
export const phoneLink = (p) => "tel:" + String(p || "").replace(/[^+\d]/g, "");
export const directions = (r) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(r.latitude + "," + r.longitude)}&travelmode=driving`;
export async function api(path, { method = "GET", data, token } = {}) {
  const res = await fetch(path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      ...(data !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
  });
  let x;
  try {
    x = await res.json();
  } catch {
    throw Error("Không kết nối được hệ thống.");
  }
  if (!res.ok) {
    const e = Error(x.error || "Yêu cầu không thành công.");
    e.status = res.status;
    throw e;
  }
  return x;
}
const paths = {
  truck: (
    <>
      <path d="M3 5h12v12H3zM15 9h4l3 4v4h-7" />
      <circle cx="7" cy="18" r="2" />
      <circle cx="18" cy="18" r="2" />
      <path d="M6 8h6M9 5v6" />
    </>
  ),
  pin: (
    <>
      <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  phone: <path d="M5 3l4 2-1 4c2 3 4 5 7 7l4-1 2 4c-1 5-8 2-13-3S0 4 5 3Z" />,
  check: <path d="m5 12 4 4L19 6" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  engine: (
    <>
      <path d="M5 8h3V5h8v3h3v3h3v7h-3v2H9l-4-4H2v-6h3zM9 2h6" />
    </>
  ),
  tire: (
    <>
      <ellipse cx="12" cy="12" rx="8" ry="10" />
      <ellipse cx="12" cy="12" rx="4" ry="7" />
      <path d="m6 5 3 3M5 11l3 2M6 17l3 3" />
    </>
  ),
  car: (
    <>
      <path d="m4 11 3-6h10l3 6v7H4zm0 1h16M7 15h1m8 0h1M5 18v3m14-3v3" />
    </>
  ),
  accident: (
    <>
      <path d="m3 13 3-5h5l2 5v5H3zm11 0 2-5h4l2 5v5h-8zM12 2v3m-4-2 2 3m6-3-2 3" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3" />
      <path d="M12 1v3m0 16v3M1 12h3m16 0h3" />
    </>
  ),
  home: (
    <>
      <path d="m3 11 9-8 9 8v10h-6v-7H9v7H3z" />
    </>
  ),
  map: <path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16" />,
  team: (
    <>
      <circle cx="9" cy="7" r="3" />
      <circle cx="18" cy="8" r="2" />
      <path d="M2 21v-3a7 7 0 0 1 14 0v3zM17 14c4 0 5 3 5 6h-3" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 6v6l4 2" />
    </>
  ),
  chart: <path d="M3 3v18h18M7 17v-5m5 5V7m5 10V4" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2m0-14-2 2M7 17l-2 2" />
    </>
  ),
  bell: (
    <>
      <path d="M5 17h14l-2-4V8a5 5 0 0 0-10 0v5zM10 20h4" />
    </>
  ),
  send: <path d="m2 3 20 9-20 9 4-9zm4 9h16" />,
  edit: <path d="m4 16 12-12 4 4L8 20H4zm9-9 4 4" />,
  logout: <path d="M10 3H3v18h7m4-14 5 5-5 5m-7-5h12" />,
};
export function Icon({ name, size = 20, ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {paths[name] || paths.more}
    </svg>
  );
}
// Tile requests use only the map viewport, never phone numbers or request IDs.
export function RescueMap({
  point,
  onPoint,
  points = [],
  selected,
  onSelect,
  config,
  accuracy,
  height = 260,
}) {
  const ref = useRef(null),
    mapRef = useRef(null),
    layerRef = useRef(null),
    handler = useRef(onPoint),
    select = useRef(onSelect),
    last = useRef("");
  const [tileError, setTileError] = useState(false);
  handler.current = onPoint;
  select.current = onSelect;
  useEffect(() => {
    if (!ref.current) return;
    const map = L.map(ref.current, {
      scrollWheelZoom: false,
      zoomControl: false,
    }).setView([21.0285, 105.8542], 11);
    mapRef.current = map;
    L.control.zoom({ position: onPoint ? "topright" : "topleft" }).addTo(map);
    const layer = L.tileLayer(
      config?.tileUrl || "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        attribution:
          !config?.tileUrl || config.tileUrl.includes("tile.openstreetmap.org")
            ? '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>'
            : config?.attribution || "Map data provider",
        maxZoom: 19,
      },
    );
    layer.on("tileerror", () => setTileError(true));
    layer.on("tileload", () => setTileError(false));
    layer.addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    map.on("click", (e) =>
      handler.current?.({
        latitude: e.latlng.lat,
        longitude: e.latlng.lng,
        accuracy: null,
      }),
    );
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      last.current = "";
    };
  }, [config?.tileUrl, config?.attribution]);
  useEffect(() => {
    const m = mapRef.current,
      l = layerRef.current;
    if (!m || !l) return;
    l.clearLayers();
    const pin = (r, interactive = false) => {
      const color = interactive
        ? "blue"
        : r.status === "pending"
          ? "red"
          : r.status === "completed"
            ? "green"
            : "blue";
      const icon = interactive
        ? L.divIcon({
            className: "sr-gps-marker",
            html: '<span class="sr-gps-dot"></span>',
            iconSize: [24, 24],
            iconAnchor: [12, 12],
          })
        : L.divIcon({
            className: "sr-map-marker",
            html: `<span class="sr-map-pin ${color}"><span>●</span></span>`,
            iconSize: [32, 40],
            iconAnchor: [16, 36],
          });
      const mk = L.marker([r.latitude, r.longitude], {
        icon,
        draggable: interactive,
        keyboard: true,
        title: interactive ? "Vị trí của bạn" : r.code || "Yêu cầu cứu hộ",
      }).addTo(l);
      if (interactive) {
        mk.bindTooltip("Vị trí của bạn", {
          permanent: true,
          direction: "top",
          offset: [0, -15],
          className: "sr-location-tooltip",
        });
        mk.on("dragend", () => {
          const p = mk.getLatLng();
          handler.current?.({
            latitude: p.lat,
            longitude: p.lng,
            accuracy: null,
          });
        });
      } else mk.on("click", () => select.current?.(r.id));
      return mk;
    };
    if (point) {
      pin(point, !!handler.current);
      if (accuracy > 0)
        L.circle([point.latitude, point.longitude], {
          radius: Math.min(accuracy, 10000),
          color: "#2680eb",
          fillOpacity: 0.1,
          weight: 1,
        }).addTo(l);
      const key = point.latitude + "," + point.longitude;
      if (key !== last.current) {
        m.setView([point.latitude, point.longitude], Math.max(m.getZoom(), 15));
        last.current = key;
      }
    } else {
      points.forEach((p) => pin(p));
      const s = points.find((p) => p.id === selected);
      if (s && last.current !== s.id) {
        m.setView([s.latitude, s.longitude], Math.max(m.getZoom(), 13));
        last.current = s.id;
      } else if (!last.current && points.length) {
        m.fitBounds(
          L.latLngBounds(points.map((p) => [p.latitude, p.longitude])),
          { padding: [25, 25], maxZoom: 14 },
        );
        last.current = "initial";
      }
    }
  }, [
    point?.latitude,
    point?.longitude,
    accuracy,
    points,
    selected,
    config?.tileUrl,
    config?.attribution,
  ]);
  return (
    <div className={"sr-map-wrap" + (onPoint ? " sr-customer-map" : "")}>
      <div
        ref={ref}
        style={{ height }}
        className="sr-map"
        aria-label="Bản đồ vị trí cứu hộ"
      />
      {tileError && (
        <div className="sr-map-error">
          Bản đồ nền tạm thời không tải được. Vẫn có thể chọn vị trí hoặc sử
          dụng GPS.
        </div>
      )}
    </div>
  );
}
export function usePolling(fn, interval, active = true) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!active) return;
    let stop = false,
      timer;
    async function tick() {
      try {
        await ref.current();
      } finally {
        if (!stop)
          timer = setTimeout(tick, document.hidden ? interval * 4 : interval);
      }
    }
    timer = setTimeout(tick, interval);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [interval, active]);
}
